/*
 * Hidden-message encoder.
 *
 * Principle (per pixel, RGB):
 *
 *  - The page is covered by a dense, continuous camouflage: coloured
 *    blotches, pseudo-text in the message font, fine strokes and grain.
 *  - Around each message the channel(s) its filter lets through are kept
 *    "quiet" (no camouflage), while the channels the filter blocks keep
 *    the full camouflage. The transition is an irregular, feathered blob
 *    rather than a rectangle, and similar colour domains are scattered
 *    over the rest of the page so that message areas do not stand out.
 *  - The message is printed as a light tint of its encoding colour, i.e.
 *    it only lowers the quiet channel(s). Through the filter the
 *    camouflage vanishes and the tint turns into dark letters.
 *  - Where possible the luminance removed by the tint is given back in the
 *    blocked channels, so that without a filter the letters are close to
 *    isoluminant and drown in the camouflage. This is NOT done for green
 *    (see filter-model.js): green letters rely on luminance camouflage
 *    instead, and red/blue statistics stay independent of the text.
 *  - A weakly selective filter lets a second channel through. That channel
 *    gets an exchange camouflage, balanced against the message channel to
 *    keep the same brightness through the filter while changing the hue
 *    without it (see `exchange` in filter-model.js).
 *  - Which channels are quiet, removed or lifted is not fixed: it is
 *    derived from the colour of each physical filter (filter-model.js).
 *  - Faint "ghost" pseudo-text is printed with the same tint, and neutral
 *    hairlines cross everything, so the real letters never form the only
 *    clean silhouette in their channel.
 *
 * Everything is flattened into one raster; no plaintext leaves this file.
 */
(function (global) {
  'use strict';

  const Chroma = global.Chroma;
  const C = Chroma.Config;
  const PAGE = C.PAGE;
  const { mulberry32, softNoise } = Chroma.Random;
  const Sheet = Chroma.Sheet;
  const FilterModel = Chroma.FilterModel;

  const LUMA_R = 0.2126;
  const LUMA_G = 0.7152;
  const LUMA_B = 0.0722;
  const INV255 = 1 / 255;

  // sRGB <-> linear-light lookup tables.
  const SRGB_TO_LIN = new Float32Array(256);
  for (let i = 0; i < 256; i++) {
    const v = i / 255;
    SRGB_TO_LIN[i] = v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  }
  const LIN_STEPS = 4096;
  const LIN_TO_SRGB = new Uint8Array(LIN_STEPS + 1);
  for (let i = 0; i <= LIN_STEPS; i++) {
    const v = i / LIN_STEPS;
    const s = v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055;
    LIN_TO_SRGB[i] = Math.round(Math.min(1, Math.max(0, s)) * 255);
  }

  /*
   * Camouflage palette. Every colour has at most one bright channel, so
   * that forcing one channel to "quiet" (bright) around a message never
   * yields white: tinted letters on white are the easiest to spot.
   */
  const PALETTE = [
    [255, 30, 20], [255, 110, 0], [232, 0, 92],
    [20, 235, 40], [150, 255, 0], [0, 222, 130],
    [30, 60, 255], [0, 150, 255], [130, 40, 255],
    [36, 26, 46],
  ];

  // Letter pool roughly following French letter frequencies.
  const LETTERS =
    'eeeeeeeeeeeeeaaaaaaaiiiiiiisssssssnnnnnnnrrrrrrrtttttttoooooolllllluuuuuu' +
    'ddddcccmmmpppéévvqqffbbgghhjàèxyzêçùkw';
  const CAPITALS = 'LCDEMARSTPIONBVUJG';

  // Tuning constants (mm unless noted).
  const FIELD_CELL = 0.5; // resolution of the low-frequency fields
  const BLOB_SOLID = 1.5; // margin around a region that is always fully quiet
  const BLOB_FEATHER = 5.5; // end of the feathered edge
  const BLOB_WARP = 8; // irregular extra reach of a blob
  const BLOB_BORDER = 0.8; // softness of the border between two neighbouring blobs
  const BLOB_WOBBLE = 3; // irregularity of that border
  const BLOB_SEAM = 0.8; // share of plain camouflage kept along that border
  const NOISE_HEADROOM = 0.24; // camouflage ceiling reduction where luminance is given back
  const LIFT_CAP = 0.3; // max linear-light luminance compensation per channel
  const CLOUD_AMP = 0.06; // slow variation of the quiet level (fraction of 255)
  const HAIR_STRENGTH = 0.35; // darkening of neutral hairlines
  const BG_QUIET = 0.85; // quietness of decorative colour domains
  const GRAIN_CELL = 0.17; // grain cell size
  const NOISE_MID = 160; // level a reduced camouflage converges to (0-255)
  const EXCHANGE_GROUND = 70;
  const EXCHANGE_LIGHT = 0.7; // share of the pseudo-text lines lighter than the ground // ground level of the exchange pattern (0-255)
  const BOOST_RANGE = 0.5; // intensity above 100 % at which the costly compensation is fully dropped
  const SLOTS = 4; // messages per sheet: the pixel loop of `compose` is written out for four
  function pick(rng, list) {
    return list[Math.floor(rng() * list.length)];
  }

  function cssColor(rgb) {
    return 'rgb(' + rgb[0] + ',' + rgb[1] + ',' + rgb[2] + ')';
  }

  // Meaningless but text-like string: decoys must not be readable words.
  function pseudoText(rng, length) {
    let out = '';
    while (out.length < length) {
      const wordLength = 1 + Math.floor(rng() * rng() * 9);
      for (let i = 0; i < wordLength; i++) {
        out += i === 0 && rng() < 0.16
          ? CAPITALS[Math.floor(rng() * CAPITALS.length)]
          : LETTERS[Math.floor(rng() * LETTERS.length)];
      }
      const r = rng();
      out += r < 0.06 ? '. ' : r < 0.12 ? ', ' : r < 0.16 ? '’' : ' ';
    }
    return out.slice(0, length);
  }

  function hexToLinear(hex) {
    return [
      SRGB_TO_LIN[parseInt(hex.slice(1, 3), 16)],
      SRGB_TO_LIN[parseInt(hex.slice(3, 5), 16)],
      SRGB_TO_LIN[parseInt(hex.slice(5, 7), 16)],
    ];
  }

  /*
   * Absorption of an encoding colour used as an ink: 1 = the channel is
   * fully removed at full strength, 0 = left untouched. The colour is taken
   * as it is: a paler tint absorbs less and gives a fainter message, and
   * white absorbs nothing.
   */
  function inkAbsorption(hex) {
    const lin = hexToLinear(hex);
    return [1 - lin[0], 1 - lin[1], 1 - lin[2]];
  }

  // How dark an ink looks through a filter, from 0 (invisible) to 1.
  function inkVisibility(hex, filter) {
    const t = filter.transmission;
    const a = inkAbsorption(hex);
    const wr = LUMA_R * t[0];
    const wg = LUMA_G * t[1];
    const wb = LUMA_B * t[2];
    return (wr * a[0] + wg * a[1] + wb * a[2]) / (wr + wg + wb);
  }

  // Linear-light strength of a message tint.
  function messageStrength(project, message) {
    const filter = FilterModel.get(project, message.filter);
    const d = (project.contrast / 100) * filter.gain * messageIntensity(project, message);
    return Math.min(0.92, Math.max(0, d));
  }

  // Per-filter intensity setting of a message (1 = 100 %).
  function messageIntensity(project, message) {
    return project.intensity[message.filter] / 100;
  }

  /* ------------------------------------------------------------------ */
  /* Seed-dependent layers (cached)                                      */
  /* ------------------------------------------------------------------ */

  // Full-colour camouflage: blotches, pseudo-text, big glyphs, strokes.
  function buildNoiseLayer(seed, level, W, H) {
    const k = W / PAGE.width;
    const canvas = Sheet.createCanvas(W, H);
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    const rng = mulberry32(seed * 2 + 11);

    ctx.fillStyle = cssColor(PALETTE[0]);
    ctx.fillRect(0, 0, W, H);

    // Blotches a few millimetres wide: no large uniform area anywhere.
    for (let i = 0; i < 1100; i++) {
      ctx.fillStyle = cssColor(pick(rng, PALETTE));
      ctx.beginPath();
      ctx.ellipse(
        rng() * W, rng() * H,
        (1.2 + rng() * 5) * k, (1.2 + rng() * 5) * k,
        rng() * Math.PI, 0, Math.PI * 2
      );
      ctx.fill();
    }

    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.lineCap = 'round';
    const total = level.decoyLines + level.bigGlyphs + level.strokes;
    const pLine = level.decoyLines / total;
    const pGlyph = pLine + level.bigGlyphs / total;

    for (let i = 0; i < total; i++) {
      const r = rng();
      const color = cssColor(pick(rng, PALETTE));
      if (r < pLine) {
        // Pseudo-text in the message font and size range, mostly horizontal
        // like the real messages.
        const size = (2.1 + rng() * 3.1) * k;
        const angle = rng() < 0.7 ? (rng() - 0.5) * 0.14 : (rng() - 0.5) * Math.PI;
        ctx.save();
        ctx.translate((-0.1 + rng() * 1.1) * W, rng() * H);
        ctx.rotate(angle);
        ctx.font = '400 ' + size.toFixed(2) + 'px ' + C.FONTS.message;
        ctx.fillStyle = color;
        ctx.fillText(pseudoText(rng, 6 + Math.floor(rng() * 16)), 0, 0);
        ctx.restore();
      } else if (r < pGlyph) {
        const size = (5 + rng() * 8) * k;
        ctx.save();
        ctx.translate(rng() * W, rng() * H);
        ctx.rotate((rng() - 0.5) * Math.PI);
        ctx.font = '400 ' + size.toFixed(2) + 'px ' + C.FONTS.message;
        ctx.fillStyle = color;
        ctx.fillText(pseudoText(rng, 1), 0, 0);
        ctx.restore();
      } else {
        // Fine intersecting strokes.
        const x = rng() * W;
        const y = rng() * H;
        const length = (6 + rng() * 40) * k;
        const angle = rng() * Math.PI * 2;
        const bend = (rng() - 0.5) * length * 0.8;
        ctx.strokeStyle = color;
        ctx.lineWidth = (0.14 + rng() * 0.36) * k;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.quadraticCurveTo(
          x + Math.cos(angle) * length * 0.5 - Math.sin(angle) * bend,
          y + Math.sin(angle) * length * 0.5 + Math.cos(angle) * bend,
          x + Math.cos(angle) * length,
          y + Math.sin(angle) * length
        );
        ctx.stroke();
      }
    }
    return ctx.getImageData(0, 0, W, H).data;
  }

  /*
   * Clutter printed in the message channel itself:
   *   green channel = ghost pseudo-text, blue channel = neutral hairlines.
   * Additive blending keeps the two channels independent.
   */
  function buildClutterLayer(seed, level, W, H) {
    const k = W / PAGE.width;
    const canvas = Sheet.createCanvas(W, H);
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    const rng = mulberry32(seed * 2 + 4242);

    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, W, H);
    ctx.globalCompositeOperation = 'lighter';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';

    for (let i = 0; i < level.ghostLines; i++) {
      const size = (2.3 + rng() * 2.6) * k;
      ctx.save();
      ctx.translate((-0.15 + rng() * 1.1) * W, rng() * H);
      ctx.rotate((rng() - 0.5) * 0.1);
      ctx.font = '400 ' + size.toFixed(2) + 'px ' + C.FONTS.message;
      // Ghost lines vary in strength: none of them matches the real text.
      ctx.fillStyle = 'rgb(0,' + Math.round(70 + rng() * 185) + ',0)';
      ctx.fillText(pseudoText(rng, 8 + Math.floor(rng() * 16)), 0, 0);
      ctx.restore();
    }

    ctx.strokeStyle = 'rgb(0,0,255)';
    ctx.lineCap = 'round';
    for (let i = 0; i < level.hairlines; i++) {
      const x = rng() * W;
      const y = rng() * H;
      const length = (25 + rng() * 90) * k;
      const angle = rng() * Math.PI * 2;
      const bend = (rng() - 0.5) * length * 0.6;
      ctx.lineWidth = (0.08 + rng() * 0.08) * k;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.quadraticCurveTo(
        x + Math.cos(angle) * length * 0.5 - Math.sin(angle) * bend,
        y + Math.sin(angle) * length * 0.5 + Math.cos(angle) * bend,
        x + Math.cos(angle) * length,
        y + Math.sin(angle) * length
      );
      ctx.stroke();
    }
    return ctx.getImageData(0, 0, W, H).data;
  }

  /*
   * Pattern of the exchange camouflage (red channel only): pseudo-text in
   * the size range of the messages, on a mid-level ground. Half of the
   * lines are lighter than the ground and half darker, so a real letter,
   * which only moves one way, shares its hue with one family and its
   * brightness with the other.
   */
  function buildExchangeLayer(seed, level, W, H) {
    const k = W / PAGE.width;
    const canvas = Sheet.createCanvas(W, H);
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    const rng = mulberry32(seed * 2 + 90001);
    const grey = (v) => 'rgb(' + Math.round(v) + ',0,0)';

    ctx.fillStyle = grey(EXCHANGE_GROUND);
    ctx.fillRect(0, 0, W, H);
    // Slow variation of the ground.
    for (let i = 0; i < 260; i++) {
      ctx.fillStyle = grey(EXCHANGE_GROUND + (rng() - 0.5) * 80);
      ctx.beginPath();
      ctx.ellipse(
        rng() * W, rng() * H,
        (2 + rng() * 6) * k, (1.5 + rng() * 4) * k,
        rng() * Math.PI, 0, Math.PI * 2
      );
      ctx.fill();
    }
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    for (let i = 0; i < level.exchangeLines; i++) {
      const size = (2.8 + rng() * 2.2) * k;
      const light = rng() < EXCHANGE_LIGHT;
      const value = light ? 255 - rng() * 60 : rng() * 30;
      ctx.save();
      ctx.translate((-0.15 + rng() * 1.1) * W, rng() * H);
      ctx.rotate(rng() < 0.85 ? (rng() - 0.5) * 0.1 : (rng() - 0.5) * 0.8);
      ctx.font = '400 ' + size.toFixed(2) + 'px ' + C.FONTS.message;
      ctx.fillStyle = grey(value);
      ctx.fillText(pseudoText(rng, 8 + Math.floor(rng() * 18)), 0, 0);
      ctx.restore();
    }
    return ctx.getImageData(0, 0, W, H).data;
  }

  let layerCache = null;

  // Only base-resolution layers are cached: a one-off 600 dpi export must
  // neither evict the preview layers nor keep its large buffers alive.
  function getSeedLayers(seed, level, W, H, cacheable) {
    const key = [seed, level.id, W, H].join('|');
    if (layerCache && layerCache.key === key) return layerCache;
    const layers = {
      key,
      noise: buildNoiseLayer(seed, level, W, H),
      clutter: buildClutterLayer(seed, level, W, H),
      exchange: buildExchangeLayer(seed, level, W, H),
    };
    if (cacheable) layerCache = layers;
    return layers;
  }

  // Whether the cached layers are those of this image: rendering it at
  // the base resolution then takes a fraction of a second instead of seconds.
  function hasLayers(project) {
    const level = C.DENSITY_BY_ID[project.density] || C.DENSITY_BY_ID[C.DEFAULT_DENSITY];
    const size = Sheet.pixelSize(C.BASE_DPI);
    return Boolean(layerCache) && layerCache.key === [project.seed, level.id, size.width, size.height].join('|');
  }

  /* ------------------------------------------------------------------ */
  /* Low-frequency fields                                                */
  /* ------------------------------------------------------------------ */

  function smoothstep(edge0, edge1, x) {
    const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
    return t * t * (3 - 2 * t);
  }

  // Distance from a point to a rectangle (0 inside).
  function rectDistance(x, y, r) {
    const dx = Math.max(r.x - x, 0, x - (r.x + r.w));
    const dy = Math.max(r.y - y, 0, y - (r.y + r.h));
    return Math.sqrt(dx * dx + dy * dy);
  }

  /*
   * Build, on a coarse grid, then upscale smoothly:
   *   weightsA: R,G,B = influence of messages 0,1,2
   *   weightsB: R     = influence of message 3 ; B = slow "cloud"
   *   domains:  R,G,B = quietness of decorative colour domains
   */
  function buildFields(items, seed, W, H) {
    const gw = Math.round(PAGE.width / FIELD_CELL);
    const gh = Math.round(PAGE.height / FIELD_CELL);
    const a = new ImageData(gw, gh);
    const b = new ImageData(gw, gh);
    const d = new ImageData(gw, gh);
    const m = new Float32Array(SLOTS);
    const dist = new Float32Array(SLOTS);

    for (let gy = 0; gy < gh; gy++) {
      const y = (gy + 0.5) * FIELD_CELL;
      for (let gx = 0; gx < gw; gx++) {
        const x = (gx + 0.5) * FIELD_CELL;
        const p = (gy * gw + gx) * 4;

        let sum = 0;
        let reached = 0;
        for (let i = 0; i < SLOTS; i++) {
          const item = items[i];
          let w = 0;
          if (item.active) {
            dist[i] = rectDistance(x, y, item.region);
            if (dist[i] < BLOB_FEATHER + BLOB_WARP) {
              const warp = BLOB_WARP * softNoise(x / 9, y / 9, seed + 101 * (i + 1));
              w = 1 - smoothstep(BLOB_SOLID, BLOB_FEATHER, dist[i] - warp);
            }
          }
          m[i] = w;
          sum += w;
          if (w > 0) reached++;
        }
        if (reached > 1) {
          // Neighbouring blobs do not mix: each point belongs to the blob
          // whose message is nearest, across a narrow, slightly wavy border
          // marked by a seam of plain camouflage. A blob never reaches
          // into the area of another message.
          let total = 0;
          for (let i = 0; i < SLOTS; i++) {
            if (m[i] > 0) {
              const wobble = BLOB_WOBBLE * (softNoise(x / 3, y / 3, seed + 977 * (i + 1)) - 0.5);
              m[i] *= Math.exp(-(dist[i] + wobble) / BLOB_BORDER);
              total += m[i];
            }
          }
          let first = 0;
          let second = 0;
          for (let i = 0; i < SLOTS; i++) {
            m[i] /= total;
            if (m[i] > first) {
              second = first;
              first = m[i];
            } else if (m[i] > second) {
              second = m[i];
            }
          }
          const cover = Math.min(1, sum) * (1 - BLOB_SEAM * 4 * first * second);
          for (let i = 0; i < SLOTS; i++) m[i] *= cover;
        }
        a.data[p] = m[0] * 255;
        a.data[p + 1] = m[1] * 255;
        a.data[p + 2] = m[2] * 255;
        a.data[p + 3] = 255;
        b.data[p] = m[3] * 255;
        b.data[p + 2] = softNoise(x / 7, y / 7, seed + 3331) * 255;
        b.data[p + 3] = 255;

        // Decorative domains: where one noise field clearly dominates,
        // that channel becomes quiet, exactly like around a message.
        const n0 = softNoise(x / 19, y / 19, seed + 501);
        const n1 = softNoise(x / 19, y / 19, seed + 502);
        const n2 = softNoise(x / 19, y / 19, seed + 503);
        d.data[p] = smoothstep(0.03, 0.14, n0 - Math.max(n1, n2)) * BG_QUIET * 255;
        d.data[p + 1] = smoothstep(0.03, 0.14, n1 - Math.max(n0, n2)) * BG_QUIET * 255;
        d.data[p + 2] = smoothstep(0.03, 0.14, n2 - Math.max(n0, n1)) * BG_QUIET * 255;
        d.data[p + 3] = 255;
      }
    }

    function upscale(imageData) {
      const small = Sheet.createCanvas(gw, gh);
      small.getContext('2d').putImageData(imageData, 0, 0);
      const big = Sheet.createCanvas(W, H);
      const ctx = big.getContext('2d', { willReadFrequently: true });
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(small, 0, 0, W, H);
      return ctx.getImageData(0, 0, W, H).data;
    }

    return { weightsA: upscale(a), weightsB: upscale(b), domains: upscale(d) };
  }

  // The fields only change with the seed and with which regions are used.
  let fieldCache = null;

  function getFields(items, seed, W, H, cacheable) {
    const key = [seed, W, H].concat(
      items.map((item) => (item.active ? item.region.id : '-'))
    ).join('|');
    if (fieldCache && fieldCache.key === key) return fieldCache.fields;
    const fields = buildFields(items, seed, W, H);
    if (cacheable) fieldCache = { key, fields };
    return fields;
  }

  // Text coverage of the messages (alpha channel only).
  function buildMask(layouts, W, H) {
    const k = W / PAGE.width;
    const canvas = Sheet.createCanvas(W, H);
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.fillStyle = '#fff';
    layouts.forEach((layout) => Chroma.Layout.drawLines(ctx, layout.fit, k));
    return ctx.getImageData(0, 0, W, H).data;
  }

  /* ------------------------------------------------------------------ */
  /* Composition                                                         */
  /* ------------------------------------------------------------------ */

  // Per-message constants used by the pixel loop.
  function messageConstants(project, layouts) {
    const quiet = new Float32Array(SLOTS * 3);
    const absorb = new Float32Array(SLOTS * 3);
    const lift = new Float32Array(SLOTS * 3);
    const headroom = new Float32Array(SLOTS * 3);
    const dim = new Float32Array(SLOTS * 3);
    const fade = new Float32Array(SLOTS); // camouflage removed under each message
    const exchanges = [];
    const items = layouts.map((layout, i) => {
      const filter = FilterModel.get(project, layout.message.filter);
      const a = inkAbsorption(layout.message.color);
      const d = messageStrength(project, layout.message);
      // Share of the camouflage kept under this message (organiser setting).
      // 1 = standard; above, the exchange pattern is reinforced.
      const kept = project.camouflage[layout.message.filter] / C.LIMITS.camouflage.standard;
      fade[i] = 1 - Math.min(1, kept);
      // Above 100 %, the intensity setting also gives up the part of the
      // luminance compensation that costs contrast through the filter.
      const boost = Math.min(1, Math.max(0, (messageIntensity(project, layout.message) - 1) / BOOST_RANGE));
      const balance = filter.balance * (1 - filter.liftCost * boost);
      // Channels the ink leaves alone can give luminance back. The split is the smallest colour change that restores the luminance
      // (weights proportional to each channel's luminance share), which
      // keeps the letters from looking washed-out or grey.
      const u = [0, 0, 0];
      let denom = 0;
      const luma = [LUMA_R, LUMA_G, LUMA_B];
      for (let c = 0; c < 3; c++) {
        u[c] = filter.lift[c] * (1 - a[c]);
        denom += luma[c] * luma[c] * u[c];
      }
      for (let c = 0; c < 3; c++) {
        quiet[i * 3 + c] = filter.quiet[c];
        absorb[i * 3 + c] = d * a[c];
        lift[i * 3 + c] = denom > 0.004 ? (balance * u[c] * luma[c]) / denom : 0;
        headroom[i * 3 + c] = NOISE_HEADROOM * Math.min(1, lift[i * 3 + c] / 0.05);
        dim[i * 3 + c] = 1 - filter.level[c];
      }
      if (filter.exchange && !layout.fit.empty) {
        // Camouflage of the carrier channel, cancelled in the anchor
        // channel so that it carries no luminance through the filter.
        const x = filter.exchange;
        const depth = kept <= 1
          ? x.depth * kept
          : x.depth + (x.maxDepth - x.depth) * Math.min(1, kept - 1);
        exchanges.push({ index: i, carrier: x.carrier, anchor: x.anchor, depth, ratio: x.ratio });
      }
      return { region: layout.region, active: !layout.fit.empty };
    });
    return { items, quiet, absorb, lift, headroom, dim, fade, exchanges };
  }

  function compose(out, layers, fields, mask, constants, level, seed, W, H) {
    const noise = layers.noise;
    const clutter = layers.clutter;
    const pattern = layers.exchange;
    const wa = fields.weightsA;
    const wb = fields.weightsB;
    const dom = fields.domains;
    const Q = constants.quiet;
    const A = constants.absorb;
    const L = constants.lift;
    const HD = constants.headroom;
    const DM = constants.dim;
    const FD = constants.fade;
    const ghostK = level.ghostStrength * INV255;
    const grainAmp = level.grain / 128;
    const hairK = HAIR_STRENGTH * INV255;
    const cloudK = CLOUD_AMP;
    const EX = constants.exchanges;
    const exCount = EX.length;
    const LC = new Float32Array(3); // linear-light working pixel
    const M = new Float32Array(SLOTS); // message weights of the pixel

    // Grain lives on a fixed millimetre lattice, so every export
    // resolution shows the same pattern.
    const mmPerPx = PAGE.width / W;
    const grainX = new Int32Array(W);
    for (let x = 0; x < W; x++) grainX[x] = Math.imul(Math.floor((x * mmPerPx) / GRAIN_CELL), 374761393);
    const seedMix = Math.imul(seed, 1442695041);

    let p = 0;
    for (let y = 0; y < H; y++) {
      const rowHash = (Math.imul(Math.floor((y * mmPerPx) / GRAIN_CELL), 668265263) + seedMix) | 0;
      for (let x = 0; x < W; x++, p += 4) {
        const m0 = wa[p] * INV255;
        const m1 = wa[p + 1] * INV255;
        const m2 = wa[p + 2] * INV255;
        const m3 = wb[p] * INV255;
        const sum = m0 + m1 + m2 + m3;
        const rest = sum >= 1 ? 0 : (1 - sum) * INV255;

        // Quietness and camouflage ceiling of each channel.
        let qr = rest * dom[p];
        let qg = rest * dom[p + 1];
        let qb = rest * dom[p + 2];
        let cr = 1;
        let cg = 1;
        let cb = 1;
        let br = 1;
        let bg = 1;
        let bb = 1;
        let amp = 1; // camouflage contrast kept at this pixel
        if (sum > 0) {
          amp -= m0 * FD[0] + m1 * FD[1] + m2 * FD[2] + m3 * FD[3];
          qr += m0 * Q[0] + m1 * Q[3] + m2 * Q[6] + m3 * Q[9];
          qg += m0 * Q[1] + m1 * Q[4] + m2 * Q[7] + m3 * Q[10];
          qb += m0 * Q[2] + m1 * Q[5] + m2 * Q[8] + m3 * Q[11];
          cr -= m0 * HD[0] + m1 * HD[3] + m2 * HD[6] + m3 * HD[9];
          cg -= m0 * HD[1] + m1 * HD[4] + m2 * HD[7] + m3 * HD[10];
          cb -= m0 * HD[2] + m1 * HD[5] + m2 * HD[8] + m3 * HD[11];
          br -= m0 * DM[0] + m1 * DM[3] + m2 * DM[6] + m3 * DM[9];
          bg -= m0 * DM[1] + m1 * DM[4] + m2 * DM[7] + m3 * DM[10];
          bb -= m0 * DM[2] + m1 * DM[5] + m2 * DM[8] + m3 * DM[11];
        }

        // Fine chromatic grain, only where the channel is not quiet.
        let h = (grainX[x] + rowHash) | 0;
        h = Math.imul(h ^ (h >>> 13), 1274126177);
        h ^= h >>> 16;
        const base = 255 - cloudK * wb[p + 2];
        // A reduced camouflage keeps its average colour and loses contrast.
        const camoR = NOISE_MID + (noise[p] - NOISE_MID) * amp;
        const camoG = NOISE_MID + (noise[p + 1] - NOISE_MID) * amp;
        const camoB = NOISE_MID + (noise[p + 2] - NOISE_MID) * amp;
        let vr = (camoR * cr + ((h & 255) - 128) * grainAmp) * (1 - qr) + base * br * qr;
        let vg = (camoG * cg + (((h >>> 8) & 255) - 128) * grainAmp) * (1 - qg) + base * bg * qg;
        let vb = (camoB * cb + (((h >>> 16) & 255) - 128) * grainAmp) * (1 - qb) + base * bb * qb;

        // Message tint (real text or weaker ghost text).
        let s = mask[p + 3] * INV255;
        const ghost = clutter[p + 1] * ghostK * amp;
        if (ghost > s) s = ghost;
        const inside = sum > 0.004;
        const tinted = inside && s > 0.004;
        const exchanged = inside && exCount > 0;
        const linear = tinted || exchanged;
        if (linear) {
          LC[0] = SRGB_TO_LIN[vr < 0 ? 0 : vr > 255 ? 255 : (vr + 0.5) | 0];
          LC[1] = SRGB_TO_LIN[vg < 0 ? 0 : vg > 255 ? 255 : (vg + 0.5) | 0];
          LC[2] = SRGB_TO_LIN[vb < 0 ? 0 : vb > 255 ? 255 : (vb + 0.5) | 0];
        }
        // Filter-isoluminant camouflage: a pseudo-text pattern is removed
        // from the anchor channel and given back in the carrier channel in
        // the proportion that keeps the filtered luminance constant. It
        // runs under the letters, so they have no outline of their own.
        if (exchanged) {
          M[0] = m0; M[1] = m1; M[2] = m2; M[3] = m3;
          for (let e = 0; e < exCount; e++) {
            const x = EX[e];
            const w = M[x.index];
            if (w < 0.004) continue;
            const drop = LC[x.anchor] * pattern[p] * INV255 * w * x.depth;
            LC[x.anchor] -= drop;
            LC[x.carrier] += drop * x.ratio;
          }
        }
        if (tinted) {
          const ar = (m0 * A[0] + m1 * A[3] + m2 * A[6] + m3 * A[9]) * s;
          const ag = (m0 * A[1] + m1 * A[4] + m2 * A[7] + m3 * A[10]) * s;
          const ab = (m0 * A[2] + m1 * A[5] + m2 * A[8] + m3 * A[11]) * s;
          const lr = LC[0];
          const lg = LC[1];
          const lb = LC[2];
          const nr = lr * (1 - ar);
          const ng = lg * (1 - ag);
          const nb = lb * (1 - ab);
          // Give the lost luminance back (see filter-model.js `balance`).
          const lost = LUMA_R * (lr - nr) + LUMA_G * (lg - ng) + LUMA_B * (lb - nb);
          let ur = lost * (m0 * L[0] + m1 * L[3] + m2 * L[6] + m3 * L[9]);
          let ug = lost * (m0 * L[1] + m1 * L[4] + m2 * L[7] + m3 * L[10]);
          let ub = lost * (m0 * L[2] + m1 * L[5] + m2 * L[8] + m3 * L[11]);
          if (ur > LIFT_CAP) ur = LIFT_CAP;
          if (ug > LIFT_CAP) ug = LIFT_CAP;
          if (ub > LIFT_CAP) ub = LIFT_CAP;
          LC[0] = nr + ur;
          LC[1] = ng + ug;
          LC[2] = nb + ub;
        }
        if (linear) {
          vr = LIN_TO_SRGB[LC[0] >= 1 ? LIN_STEPS : (LC[0] * LIN_STEPS + 0.5) | 0];
          vg = LIN_TO_SRGB[LC[1] >= 1 ? LIN_STEPS : (LC[1] * LIN_STEPS + 0.5) | 0];
          vb = LIN_TO_SRGB[LC[2] >= 1 ? LIN_STEPS : (LC[2] * LIN_STEPS + 0.5) | 0];
        }

        // Neutral hairlines darken every channel alike.
        const hair = clutter[p + 2];
        if (hair) {
          const keep = 1 - hair * hairK * amp;
          vr *= keep;
          vg *= keep;
          vb *= keep;
        }

        out[p] = vr;
        out[p + 1] = vg;
        out[p + 2] = vb;
        out[p + 3] = 255;
      }
    }
  }

  // Visible, neutral header and reference (they are not secrets).
  function drawHeadings(ctx, title, footer, k) {
    ctx.save();
    ctx.lineJoin = 'round';
    ctx.textBaseline = 'alphabetic';
    if (title) {
      let size = 5.8;
      ctx.font = '700 ' + size * k + 'px ' + C.FONTS.title;
      const width = ctx.measureText(title).width / k;
      if (width > 91) size = Math.max(2.6, (size * 91) / width);
      ctx.font = '700 ' + (size * k).toFixed(2) + 'px ' + C.FONTS.title;
      ctx.textAlign = 'center';
      ctx.strokeStyle = 'rgba(255,255,255,0.94)';
      ctx.lineWidth = 1.2 * k;
      ctx.strokeText(title, (PAGE.width / 2) * k, 13 * k);
      ctx.fillStyle = '#1b1e2b';
      ctx.fillText(title, (PAGE.width / 2) * k, 13 * k);
    }
    if (footer) {
      let size = 2.3;
      ctx.font = '700 ' + size * k + 'px ' + C.FONTS.message;
      const width = ctx.measureText(footer).width / k;
      if (width > 78) size = (size * 78) / width;
      ctx.font = '700 ' + (size * k).toFixed(2) + 'px ' + C.FONTS.message;
      ctx.textAlign = 'right';
      ctx.strokeStyle = 'rgba(255,255,255,0.94)';
      ctx.lineWidth = 0.9 * k;
      ctx.strokeText(footer, 99 * k, 145.4 * k);
      ctx.fillStyle = '#1b1e2b';
      ctx.fillText(footer, 99 * k, 145.4 * k);
    }
    ctx.restore();
  }

  /*
   * Render the encoded sheet of one image (see Project.flatten).
   *   options.dpi          output resolution (default 300)
   *   options.calibration  use sample phrases instead of the real messages
   *   options.debug        also return the text mask (tests only)
   */
  function render(project, options) {
    const opts = options || {};
    const dpi = opts.dpi || C.BASE_DPI;
    const size = Sheet.pixelSize(dpi);
    const W = size.width;
    const H = size.height;
    const k = W / PAGE.width;
    const level = C.DENSITY_BY_ID[project.density] || C.DENSITY_BY_ID[C.DEFAULT_DENSITY];
    const notch = Sheet.clampNotch(project.notch);

    const layouts = Chroma.Layout.layoutProject(project, Boolean(opts.calibration));
    const constants = messageConstants(project, layouts);
    const cacheable = dpi === C.BASE_DPI;
    const layers = getSeedLayers(project.seed, level, W, H, cacheable);
    const fields = getFields(constants.items, project.seed, W, H, cacheable);
    const mask = buildMask(layouts, W, H);

    const canvas = Sheet.createCanvas(W, H);
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    const image = ctx.createImageData(W, H);
    compose(image.data, layers, fields, mask, constants, level, project.seed, W, H);
    ctx.putImageData(image, 0, 0);

    if (opts.calibration) {
      const footer = 'Contraste ' + Math.round(project.contrast) + ' % · intensités ' +
        C.FILTERS.map((f) => f.label.slice(0, f.id === 'violet' ? 2 : 1) + ' ' + Math.round(project.intensity[f.id])).join(', ') +
        ' · camouflage ' + C.FILTERS.map((f) => Math.round(project.camouflage[f.id])).join('/') +
        ' · ' + level.label.toLowerCase() +
        ' · graine ' + project.seed;
      drawHeadings(ctx, 'Test filtres', footer, k);
    } else {
      drawHeadings(ctx, project.title.trim(), project.reference.trim(), k);
    }
    Sheet.finishSheet(ctx, notch, k);

    const result = { canvas, layouts, width: W, height: H, dpi };
    if (opts.debug) {
      result.mask = mask;
      result.fields = fields;
    }
    return result;
  }

  Chroma.Encoder = Object.freeze({ render, hasLayers, inkAbsorption, inkVisibility, messageStrength });
})(window);
