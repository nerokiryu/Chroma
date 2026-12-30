/*
 * Back of the card ("verso"): a secret digit read through the opening in
 * the back of the reader.
 *
 * An opening cannot decode anything: it only frames a part of the page. The
 * secrecy therefore comes from what surrounds the digit:
 *
 *  - The page is covered with long curves, all drawn with the same pen.
 *  - The digit is not drawn as such: it is the figure that one to three of
 *    those curves make where they cross each other or bend, exactly behind
 *    the opening, with a margin for printing misalignment. Each of them
 *    then carries on across the page like any other curve.
 *  - Fake digits, made the same way, are scattered over the rest of the
 *    page. None of them can show in the opening, even with that misalignment.
 *  - Digits are large, at a size and a tilt that change every time, so that
 *    their curves bend no more tightly than the others.
 *  - Many of the other curves roll on their way: loops, bowls, hooks and
 *    S-bends that are not digits. Like the fake digits, these curls cannot
 *    show in the opening.
 *  - What makes the digit readable in the opening: no other curve runs
 *    along one of its straight stretches, only a few cross it, and sharp
 *    corners and tight loops are things the other curves there do not have.
 *  - Optionally (visibility setting), the pen presses harder where a curve
 *    forms a digit or a curl.
 *  - There is no 0: two bowed curves that cross twice make one by chance.
 *
 * The whole back is drawn with one ink, black or a colour (per card), and
 * carries a short reference: its own ("A-01") or, failing that, the
 * reference of the front.
 *
 * Coordinates are millimetres from the upper-left corner of the BACK of the
 * card, as seen when looking at it: the cut corner is at the bottom right.
 */
(function (global) {
  'use strict';

  const Chroma = global.Chroma;
  const C = Chroma.Config;
  const PAGE = C.PAGE;
  const Sheet = Chroma.Sheet;
  const { mulberry32 } = Chroma.Random;

  // Cell of a digit at size 1 (mm).
  const DIGIT_W = 6.3;
  const DIGIT_H = 13;
  // Digits are drawn large, so that their strokes bend no more tightly than
  // the curves around them, and never twice the same: size relative to the
  // cell, width relative to that size, rotation in degrees.
  const SIZE = [1.7, 2.15];
  const ASPECT = [0.9, 1.1];
  const TILT = 8;
  const LINE = 0.3; // pen width of the curves
  // Pen width of the digits, relative to the curves, at 0 % and at 100 % of
  // the visibility setting.
  const WEIGHT = [1, 2.5];
  const TAPER = 1.6; // length over which a digit stroke thins into its curve (mm)
  const TAIL_STRAIGHT = [10, 22]; // how far a curve leaves a stroke before bending (mm)
  const TAIL_TURN = [15, 65]; // how much it then turns (degrees)
  const TAIL_SWAY = 40; // and how much it sways before leaving the page (degrees)
  const TAIL_PAST = 6; // how far past the edge of the page it ends (mm)
  // At size 1, the curve that carries a stretch of a digit on must be out of
  // the digit within this distance (mm).
  const TAIL_EXIT = 7;
  const TAIL_BEND = 30; // least bend of that curve where it leaves the digit (degrees)
  const TAIL_TRIES = 400; // attempts to carry on a stretch of a digit
  const CURL_SHARE = 0.45; // share of the random curves that roll on their way
  const CURL_SIZE = [0.8, 1.8]; // size of a curl, relative to the cell of a digit
  const CURL_GAP = 2.5; // free space between a curl and a digit (mm)
  const CURL_EDGE = 1.5; // and between a curl and the edge of the page
  const JITTER = 0.3; // random shift of each point of a stroke
  const OVERSHOOT = [0.4, 1]; // how far a stroke runs past its ends
  const BOW = 0.1; // sideways bulge of a "straight" stroke, as a share of its length
  const SWEEP = 0.22; // the same for the random curves
  const CURVE_MIN = 60; // shortest random curve (mm)
  const SAMPLES = 24; // points used to follow a curve
  // The real digit stays this far inside the opening; fake digits and curls
  // stay this far outside it: printing both sides of a sheet is never exact.
  const TOLERANCE = 2.5;
  const KEEP_OUT = 3;
  const NUMBER_GAP = 5; // free space between two digits
  const NUMBER_GAP_MIN = 2.5; // the same on a crowded page
  const PAGE_MARGIN = 5;
  // Where the reference is printed: kept free of digits.
  const LABEL = Object.freeze({ x: 4, y: 141.5, w: 42, h: 6.5 });
  const MAX_CROSSINGS = 5; // curves of other origins allowed across one digit
  // Such a curve never runs within this angle of a straight stretch of the
  // digit it crosses: it could be taken for that stretch (degrees).
  const ALIKE = 25;

  /*
   * Each digit is made of one to three long curves, given here where they
   * form the digit, in a cell 1 wide and 2 high (y downwards). Four values
   * are a nearly straight stretch [x1, y1, x2, y2]; eight are a cubic curve
   * [x1, y1, cx1, cy1, cx2, cy2, x2, y2]. Wherever a stretch ends, its curve
   * carries on across the page. Where two stretches share an end, one curve
   * bends there (the corner of a 7, the foot of a 2, the middle of a 3);
   * elsewhere the figure comes from curves that cross (the bar and the stem
   * of a 4, the two S-bends of an 8, the bowl of a 6). A 1 has a flag and a 7
   * a slanted stem, so that neither can be mistaken for the other. There is
   * no 0: two bowed curves that cross twice make one by chance.
   */
  const DIGITS = Object.freeze({
    // One curve: up the flag, a sharp bend, down the stem.
    1: [[0.08, 0.7, 0.62, 0], [0.62, 0, 0.62, 2.05]],
    // One curve: over the top, down to the left, then a sharp bend along the foot.
    2: [[0.05, 0.55, 0.05, -0.2, 1, -0.2, 0.95, 0.6], [0.95, 0.6, 0.85, 1.1, 0.3, 1.5, 0, 2], [0, 2, 1.05, 2]],
    // One curve that bends back in the middle.
    3: [[0.05, 0.15, 0.9, -0.25, 1.3, 0.85, 0.4, 1], [0.4, 1, 1.35, 1.1, 1, 2.3, 0, 1.85]],
    // Two curves: one runs down the slope and bends along the bar; the stem
    // crosses the bar and meets the top of the slope.
    4: [[0.74, -0.08, 0, 1.35], [0, 1.35, 1.1, 1.35], [0.72, -0.05, 0.72, 2.08]],
    // One curve: along the top, down, then round the bowl.
    5: [[1, 0, 0.15, 0], [0.15, 0, 0.1, 0.9], [0.1, 0.9, 0.9, 0.5, 1.4, 1.9, 0.05, 1.9]],
    // One curve that rolls: down the left, round the bowl and across itself.
    6: [[0.9, 0.02, 0.2, 0.2, -0.1, 1, 0.02, 1.5], [0.02, 1.5, 0.05, 2.2, 1, 2.2, 1, 1.5], [1, 1.5, 1, 0.8, 0.35, 0.8, -0.08, 1.3]],
    // One curve: along the bar, a sharp bend, down the slanted stem.
    7: [[0, 0.02, 1, 0.02], [1, 0.02, 0.7, 0.7, 0.45, 1.3, 0.35, 2.05]],
    // Two S-shaped curves that cross at the top, in the middle and at the bottom.
    8: [[0.6, -0.07, -1, 0.45, 2, 1.55, 0.4, 2.07], [0.4, -0.07, 2, 0.45, -1, 1.55, 0.6, 2.07]],
    // A 6 turned upside down.
    9: [[0.1, 1.98, 0.8, 1.8, 1.1, 1, 0.98, 0.5], [0.98, 0.5, 0.95, -0.2, 0, -0.2, 0, 0.5], [0, 0.5, 0, 1.2, 0.65, 1.2, 1.08, 0.7]],
  });

  // Bends of handwritten digits, from which the curls are made.
  const BENDS = Object.freeze({
    0: [[0.5, 0, 1.15, 0, 1.15, 2, 0.5, 2], [0.5, 2, -0.15, 2, -0.15, 0, 0.5, 0]],
    2: [[0.05, 0.5, 0.1, -0.2, 1, -0.2, 0.95, 0.6], [0.95, 0.6, 0.85, 1.1, 0.3, 1.5, 0, 2]],
    3: [[0.05, 0.15, 0.9, -0.25, 1.3, 0.85, 0.35, 1], [0.35, 1, 1.35, 1.1, 1, 2.3, 0, 1.85]],
    5: [[0.1, 0.9, 0.9, 0.5, 1.4, 1.9, 0.05, 1.9]],
    6: [[0.9, 0.05, 0.2, 0.2, -0.1, 1, 0.02, 1.5], [0.02, 1.5, 0.05, 2.2, 1, 2.2, 1, 1.5], [1, 1.5, 1, 0.85, 0.1, 0.85, 0.02, 1.5]],
    7: [[1, 0, 0.7, 0.7, 0.45, 1.3, 0.35, 2]],
    8: [[0.5, 0, 1.05, 0, 1.05, 1, 0.5, 1], [0.5, 1, -0.05, 1, -0.05, 0, 0.5, 0],
        [0.5, 1, 1.15, 1, 1.15, 2, 0.5, 2], [0.5, 2, -0.15, 2, -0.15, 1, 0.5, 1]],
    9: [[0.98, 0.5, 0.95, -0.2, 0, -0.2, 0, 0.5], [0, 0.5, 0, 1.15, 0.9, 1.15, 0.98, 0.5], [0.98, 0.5, 1.1, 1, 0.8, 1.8, 0.1, 1.95]],
  });

  /*
   * Rolling curves ("curls"): what a random curve may do on its way. Single
   * bends of handwritten digits, and closed loops, bowls and S-bends made of
   * two or more of them. Stretched, mirrored and turned any way
   * round, they are not digits, but they are made of the same bends. `free`
   * lists the stroke ends [stroke, end] that a long curve carries on: those
   * that meet no other stroke or, for a closed shape, the two ends that meet
   * where its first stroke starts.
   */
  const CURLS = (function () {
    const groups = [];
    Object.keys(BENDS).forEach((digit) => {
      BENDS[digit].forEach((shape) => { groups.push([shape]); });
    });
    const loop = BENDS[0];
    const bowl = BENDS[6].slice(1);
    const lobe = BENDS[8].slice(0, 2);
    groups.push(loop, loop, loop, loop, loop, loop, bowl, bowl, bowl, lobe, lobe, lobe,
                BENDS[3], BENDS[3], BENDS[2], BENDS[2], BENDS[8]);
    return Object.freeze(groups.map((shapes) => {
      const ends = [];
      shapes.forEach((shape, index) => {
        ends.push([index, 0, shape[0], shape[1]], [index, 1, shape[shape.length - 2], shape[shape.length - 1]]);
      });
      const meets = (a, b) => a !== b && a[2] === b[2] && a[3] === b[3];
      const loose = ends.filter((a) => !ends.some((b) => meets(a, b)));
      const free = loose.length ? loose : ends.filter((a) => a === ends[0] || meets(a, ends[0]));
      return Object.freeze({ shapes, free: free.map((end) => [end[0], end[1]]) });
    }));
  })();

  // Cubic curve close to the segment (x1, y1)–(x2, y2), bulging sideways by
  // `bow` times its length at one third and `bow2` times at two thirds.
  function bowed(x1, y1, x2, y2, bow, bow2) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    return [x1, y1, x1 + dx / 3 - dy * bow, y1 + dy / 3 + dx * bow,
            x1 + 2 * dx / 3 - dy * bow2, y1 + 2 * dy / 3 + dx * bow2, x2, y2];
  }

  // Points along a cubic curve [x1, y1, cx1, cy1, cx2, cy2, x2, y2].
  function sample(curve, count) {
    const n = count || SAMPLES;
    const points = [];
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const u = 1 - t;
      const a = u * u * u;
      const b = 3 * u * u * t;
      const c = 3 * u * t * t;
      const d = t * t * t;
      points.push([a * curve[0] + b * curve[2] + c * curve[4] + d * curve[6],
                   a * curve[1] + b * curve[3] + c * curve[5] + d * curve[7]]);
    }
    return points;
  }

  // The opening of the reader, on the back of the card.
  function hole() {
    const h = C.READER_HOLE;
    return { x: PAGE.width - h.x, y: h.y, w: h.w, h: h.h };
  }

  // SVG path of the opening (a vertical slot with round ends), in mm.
  function holePathData() {
    const h = hole();
    const r = h.w / 2;
    const half = h.h / 2 - r;
    return 'M' + (h.x - r) + ' ' + (h.y - half) +
      'A' + r + ' ' + r + ' 0 0 1 ' + (h.x + r) + ' ' + (h.y - half) +
      'L' + (h.x + r) + ' ' + (h.y + half) +
      'A' + r + ' ' + r + ' 0 0 1 ' + (h.x - r) + ' ' + (h.y + half) + 'Z';
  }

  // Distance from a rectangle to the axis of the opening (0 if they touch).
  function distanceToHoleAxis(rect, h) {
    const half = h.h / 2 - h.w / 2;
    const dx = Math.max(rect.x - h.x, 0, h.x - (rect.x + rect.w));
    const dy = Math.max(rect.y - (h.y + half), 0, (h.y - half) - (rect.y + rect.h));
    return Math.sqrt(dx * dx + dy * dy);
  }

  function grow(r, pad) {
    return { x: r.x - pad, y: r.y - pad, w: r.w + 2 * pad, h: r.h + 2 * pad };
  }

  function inRect(point, r, pad) {
    return point[0] > r.x - pad && point[0] < r.x + r.w + pad && point[1] > r.y - pad && point[1] < r.y + r.h + pad;
  }

  // Does a sampled curve pass through the rectangle?
  function crosses(points, rect) {
    return points.some((point, i) => (
      i > 0 && segmentCrossesRect(points[i - 1][0], points[i - 1][1], point[0], point[1], rect)
    ));
  }

  // Does a sampled curve cross the digit along one of its straight stretches?
  function runsAlong(points, number) {
    if (!number.straights.length) return false;
    let first = -1;
    let last = -1;
    for (let i = 1; i < points.length; i++) {
      if (!segmentCrossesRect(points[i - 1][0], points[i - 1][1], points[i][0], points[i][1], number.rect)) continue;
      if (first === -1) first = i - 1;
      last = i;
    }
    if (first === -1) return false;
    const angle = Math.atan2(points[last][1] - points[first][1], points[last][0] - points[first][0]);
    return number.straights.some((straight) => {
      const apart = Math.abs(angle - straight) % Math.PI;
      return Math.min(apart, Math.PI - apart) < ALIKE * Math.PI / 180;
    });
  }

  // Pen width of the digits for a visibility setting (mm).
  function numberPen(visibility) {
    return LINE * (WEIGHT[0] + (WEIGHT[1] - WEIGHT[0]) * visibility / 100);
  }

  function rectsTouch(a, b) {
    return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
  }

  // Does the segment (x1, y1)–(x2, y2) cross the rectangle? (Liang–Barsky)
  function segmentCrossesRect(x1, y1, x2, y2, r) {
    let t0 = 0;
    let t1 = 1;
    const dx = x2 - x1;
    const dy = y2 - y1;
    const edges = [[-dx, x1 - r.x], [dx, r.x + r.w - x1], [-dy, y1 - r.y], [dy, r.y + r.h - y1]];
    for (let i = 0; i < 4; i++) {
      const p = edges[i][0];
      const q = edges[i][1];
      if (p === 0) {
        if (q < 0) return false;
      } else {
        const t = q / p;
        if (p < 0) {
          if (t > t1) return false;
          if (t > t0) t0 = t;
        } else {
          if (t < t0) return false;
          if (t < t1) t1 = t;
        }
      }
    }
    return true;
  }

  /*
   * Everything drawn on the back of one image, in mm: the real digit (if
   * any), the fake ones, the curves that carry their strokes on, the curls
   * and the random curves. Deterministic for a seed.
   */
  function compose(project) {
    const rng = mulberry32(project.seed * 2 + 7771);
    const between = (a, b) => a + (b - a) * rng();
    const degrees = Math.PI / 180;
    const rotate = (v, angle) => [v[0] * Math.cos(angle) - v[1] * Math.sin(angle), v[0] * Math.sin(angle) + v[1] * Math.cos(angle)];
    const h = hole();
    const notch = Sheet.clampNotch(project.notch);
    const secret = project.secret || '';
    const numbers = [];

    // One end of a stretch, with the direction in which the pen leaves it.
    // An end shared with another stretch is a bend of the same curve. Any
    // other end is carried on by a long curve (see below); should none be
    // found, the pen runs a little past the end.
    function endOf(ax, ay, bx, by, joined) {
      const length = Math.hypot(bx - ax, by - ay) || 1;
      const reach = joined ? 0 : between(OVERSHOOT[0], OVERSHOOT[1]);
      const out = [(bx - ax) / length, (by - ay) / length];
      return { point: [bx, by], out, stop: [bx + out[0] * reach, by + out[1] * reach], joined, tail: false };
    }

    // Stretches of a set of shapes, drawn around the origin with a shaky
    // hand: the unit cell is `sx` wide and 2 × `sy` high, turned by `angle`.
    // Stretches that share an end in the cell still meet once drawn.
    function draw(shapes, sx, sy, angle) {
      const shared = Object.create(null);
      const keyOf = (unit, i) => unit[i] + ' ' + unit[i + 1];
      shapes.forEach((shape) => {
        [0, shape.length - 2].forEach((i) => { shared[keyOf(shape, i)] = (shared[keyOf(shape, i)] || 0) + 1; });
      });
      const shifts = Object.create(null);
      return shapes.map((shape) => {
        const bow = between(-BOW, BOW);
        const unit = shape.length === 4 ? bowed(shape[0], shape[1], shape[2], shape[3], bow, bow) : shape;
        const curve = [];
        const joined = [];
        for (let i = 0; i < 8; i += 2) {
          let shift = [between(-JITTER, JITTER), between(-JITTER, JITTER)];
          if (i === 0 || i === 6) {
            const key = keyOf(unit, i);
            joined.push(shared[key] > 1);
            shift = shifts[key] || (shifts[key] = shift);
          }
          const point = rotate([(unit[i] - 0.5) * sx + shift[0], (unit[i + 1] - 1) * sy + shift[1]], angle);
          curve.push(point[0], point[1]);
        }
        return { curve, ends: [endOf(curve[2], curve[3], curve[0], curve[1], joined[0]), endOf(curve[4], curve[5], curve[6], curve[7], joined[1])] };
      });
    }

    // Every point of a set of strokes that matters for its extent.
    const reachOf = (strokes) => strokes.reduce((all, stroke) => all.concat(sample(stroke.curve, 2 * SAMPLES), stroke.ends.map((end) => end.stop)), []);

    function boundsOf(strokes) {
      const points = reachOf(strokes);
      const xs = points.map((point) => point[0]);
      const ys = points.map((point) => point[1]);
      const x = Math.min.apply(null, xs);
      const y = Math.min.apply(null, ys);
      return { x, y, w: Math.max.apply(null, xs) - x, h: Math.max.apply(null, ys) - y };
    }

    function move(strokes, dx, dy) {
      strokes.forEach((stroke) => {
        for (let i = 0; i < 8; i += 2) {
          stroke.curve[i] += dx;
          stroke.curve[i + 1] += dy;
        }
        stroke.ends.forEach((end) => {
          end.point = [end.point[0] + dx, end.point[1] + dy];
          end.stop = [end.stop[0] + dx, end.stop[1] + dy];
        });
      });
    }

    // A digit drawn around the origin, at most `largest` times the cell.
    function trace(value, largest) {
      const scale = between(SIZE[0], largest);
      const width = DIGIT_W * scale * between(ASPECT[0], ASPECT[1]);
      const strokes = draw(DIGITS[value], width, DIGIT_H / 2 * scale, between(-TILT, TILT) * degrees);
      return { strokes, scale, box: boundsOf(strokes) };
    }

    function add(value, traced, dx, dy, real) {
      move(traced.strokes, dx, dy);
      const box = traced.box;
      numbers.push({
        value, real, scale: traced.scale, strokes: traced.strokes, crossings: 0,
        rect: { x: box.x + dx, y: box.y + dy, w: box.w, h: box.h },
        // Directions of its straight stretches.
        straights: traced.strokes.filter((stroke, index) => DIGITS[value][index].length === 4)
          .map((stroke) => Math.atan2(stroke.curve[7] - stroke.curve[1], stroke.curve[6] - stroke.curve[0])),
      });
    }

    // The real digit is drawn first, so its tracing does not depend on how
    // many fake digits and curves follow. Anywhere in the opening, as long
    // as every stroke stays inside it with the printing tolerance; a digit
    // too large for that is drawn again, smaller.
    if (secret) {
      const reach = h.w / 2 - TOLERANCE;
      const fits = (strokes, dx, dy) => reachOf(strokes).every((point) => (
        distanceToHoleAxis({ x: point[0] + dx, y: point[1] + dy, w: 0, h: 0 }, h) <= reach
      ));
      for (let attempt = 0; !numbers.length; attempt++) {
        const traced = trace(secret, Math.max(SIZE[0], SIZE[1] - attempt * 0.1));
        const box = traced.box;
        const cx = h.x - (box.x + box.w / 2);
        const cy = h.y - (box.y + box.h / 2);
        const slackX = Math.max(0, reach - box.w / 2);
        const slackY = Math.max(0, h.h / 2 - TOLERANCE - box.h / 2);
        for (let tries = 0; tries < 30 && !numbers.length; tries++) {
          // The last try is the middle of the opening.
          const dx = cx + (tries < 29 ? between(-slackX, slackX) : 0);
          const dy = cy + (tries < 29 ? between(-slackY, slackY) : 0);
          if (fits(traced.strokes, dx, dy)) add(secret, traced, dx, dy, true);
        }
      }
    }

    // Fake digits, 1 to 9: never the secret one, and all different while
    // there are values left.
    const used = Object.create(null);
    const wanted = Math.round(project.verso.decoys);
    for (let n = 0; n < wanted; n++) {
      let value = secret;
      const any = () => String(1 + Math.floor(rng() * 9));
      for (let tries = 0; tries < 60 && (used[value] || value === secret || !value); tries++) value = any();
      while (value === secret || !value) value = any();
      // On a crowded page, a digit that finds no room is drawn again,
      // smaller, then closer to its neighbours.
      for (let attempt = 0, placed = false; attempt < 8 && !placed; attempt++) {
        const traced = trace(value, Math.max(SIZE[0], SIZE[1] - attempt * 0.15));
        const box = traced.box;
        const gap = attempt < 4 ? NUMBER_GAP : NUMBER_GAP_MIN;
        for (let tries = 0; tries < 1500 && !placed; tries++) {
          const dx = between(PAGE_MARGIN - box.x, PAGE.width - PAGE_MARGIN - box.x - box.w);
          const dy = between(PAGE_MARGIN - box.y, PAGE.height - PAGE_MARGIN - box.y - box.h);
          const rect = { x: box.x + dx, y: box.y + dy, w: box.w, h: box.h };
          const padded = grow(rect, gap / 2);
          // Clear of the opening, of the cut corner, of the reference and of
          // the other digits.
          if (distanceToHoleAxis(grow(rect, 0.3), h) < h.w / 2 + KEEP_OUT) continue;
          if ((PAGE.width - (padded.x + padded.w)) + (PAGE.height - (padded.y + padded.h)) < notch + 1) continue;
          if (rectsTouch(padded, LABEL)) continue;
          if (numbers.some((other) => rectsTouch(padded, grow(other.rect, gap / 2)))) continue;
          used[value] = true;
          add(value, traced, dx, dy, false);
          placed = true;
        }
      }
    }

    /*
     * A long curve that carries a stroke on from one of its ends, in the same
     * direction, then sweeps away across the page. For the stroke of a digit,
     * `own` is the digit: the curve bends towards `normal`, the way out, is
     * out within `exit` mm and never comes back through the digit. It counts
     * as a crossing for the other digits.
     */
    const tails = [];
    function carryOn(end, owner, own, normal, exit, attempts) {
      for (let tries = 0; tries < attempts; tries++) {
        let turn = (rng() < 0.5 ? -1 : 1) * between(TAIL_TURN[0], TAIL_TURN[1]) * degrees;
        let straight = between(TAIL_STRAIGHT[0], TAIL_STRAIGHT[1]);
        if (normal) {
          // Head for somewhere within 60° of the way out, and bend at once
          // by a fair angle: the bend shows where the stretch ends.
          const target = rotate(normal, between(-60, 60) * degrees);
          turn = Math.atan2(end.out[0] * target[1] - end.out[1] * target[0], end.out[0] * target[0] + end.out[1] * target[1]);
          if (Math.abs(turn) < TAIL_BEND * degrees) continue;
          straight = between(2, 5);
        }
        const far = rotate(end.out, turn);
        const arrive = rotate(end.out, turn + between(-TAIL_SWAY, TAIL_SWAY) * degrees);
        // Just past the edge of the page, so that the whole bend shows.
        const reach = Math.min(
          far[0] > 0 ? (PAGE.width - end.point[0]) / far[0] : far[0] < 0 ? -end.point[0] / far[0] : Infinity,
          far[1] > 0 ? (PAGE.height - end.point[1]) / far[1] : far[1] < 0 ? -end.point[1] / far[1] : Infinity
        ) + TAIL_PAST;
        const back = reach * between(0.25, 0.5);
        const fx = end.point[0] + far[0] * reach;
        const fy = end.point[1] + far[1] * reach;
        const curve = [end.point[0], end.point[1], end.point[0] + end.out[0] * straight, end.point[1] + end.out[1] * straight,
                       fx - arrive[0] * back, fy - arrive[1] * back, fx, fy];
        const points = sample(curve, 96);
        if (own) {
          const left = points.findIndex((point) => !inRect(point, own, 0.3));
          if (left === -1 || Math.hypot(points[left][0] - end.point[0], points[left][1] - end.point[1]) > exit) continue;
          if (crosses(points.slice(left), grow(own, 0.3))) continue;
        }
        // First look for a way that leaves room for the curves to come.
        const limit = tries < attempts / 2 ? MAX_CROSSINGS - 2 : MAX_CROSSINGS;
        const crossed = numbers.filter((other) => other.rect !== own && crosses(points, other.rect));
        if (crossed.some((other) => other.crossings >= limit || runsAlong(points, other))) continue;
        crossed.forEach((other) => { other.crossings++; });
        tails.push({ curve, number: owner });
        end.tail = true;
        end.stop = end.point;
        return true;
      }
      return false;
    }

    /*
     * The curves of the digits: every stretch that does not bend into
     * another is carried on from its end, away from the digit.
     */
    numbers.forEach((number, index) => {
      const r = number.rect;
      const leads = [];
      number.strokes.forEach((stroke) => {
        stroke.ends.forEach((end) => {
          if (end.joined) return;
          const normal = [
            [end.point[0] - r.x, [-1, 0]], [r.x + r.w - end.point[0], [1, 0]],
            [end.point[1] - r.y, [0, -1]], [r.y + r.h - end.point[1], [0, 1]],
          ].sort((a, b) => a[0] - b[0])[0][1];
          leads.push({ end, normal, order: rng() });
        });
      });
      leads.sort((a, b) => a.order - b.order).forEach((lead) => {
        carryOn(lead.end, index, r, lead.normal, TAIL_EXIT * number.scale, TAIL_TRIES);
      });
    });

    /*
     * Random curves, from edge to edge. Many of them roll on their way: a
     * loop, a bowl, a hook or an S-bend made of the bends of the digits and
     * pressed as hard, so that such a shape on the page is not always a
     * digit. Curls keep clear of the digits and cannot show in the opening.
     * A digit is crossed by a few curves at most.
     */
    const curves = [];
    const curls = [];
    const total = Math.round(project.verso.curves);
    const curly = Math.round(total * CURL_SHARE);
    for (let tries = 0; curls.length < curly && tries < curly * 40; tries++) {
      const group = CURLS[Math.floor(rng() * CURLS.length)];
      const sx = DIGIT_W * between(CURL_SIZE[0], CURL_SIZE[1]) * (rng() < 0.5 ? -1 : 1);
      const sy = DIGIT_H / 2 * between(CURL_SIZE[0], CURL_SIZE[1]);
      const strokes = draw(group.shapes, sx, sy, between(0, 2 * Math.PI));
      const box = boundsOf(strokes);
      if (box.w > PAGE.width - 2 * CURL_EDGE || box.h > PAGE.height - 2 * CURL_EDGE) continue;
      const dx = between(CURL_EDGE - box.x, PAGE.width - CURL_EDGE - box.x - box.w);
      const dy = between(CURL_EDGE - box.y, PAGE.height - CURL_EDGE - box.y - box.h);
      box.x += dx;
      box.y += dy;
      const padded = grow(box, CURL_GAP);
      if (distanceToHoleAxis(grow(box, 0.3), h) < h.w / 2 + KEEP_OUT) continue;
      if ((PAGE.width - (box.x + box.w)) + (PAGE.height - (box.y + box.h)) < notch + 1) continue;
      if (rectsTouch(padded, LABEL)) continue;
      if (numbers.some((number) => rectsTouch(padded, number.rect))) continue;
      if (curls.some((other) => rectsTouch(box, other.box))) continue;
      move(strokes, dx, dy);
      // A curl that no curve can reach would be a loose shape: leave it out.
      const carried = group.free.filter((free) => carryOn(strokes[free[0]].ends[free[1]], -1, null, null, 0, 10)).length;
      if (carried) curls.push({ box, strokes });
    }

    const pad = 4;
    for (let tries = 0; curves.length < total - curls.length && tries < total * 40; tries++) {
      // A chord of the page through a random point, then bent.
      const x = between(0, PAGE.width);
      const y = between(0, PAGE.height);
      const angle = between(0, Math.PI);
      const ux = Math.cos(angle);
      const uy = Math.sin(angle);
      let t0 = -1e9;
      let t1 = 1e9;
      [[ux, x, PAGE.width], [uy, y, PAGE.height]].forEach((axis) => {
        if (Math.abs(axis[0]) < 1e-6) return;
        const a = (-pad - axis[1]) / axis[0];
        const b = (axis[2] + pad - axis[1]) / axis[0];
        t0 = Math.max(t0, Math.min(a, b));
        t1 = Math.min(t1, Math.max(a, b));
      });
      if (t1 - t0 < CURVE_MIN) continue;
      const curve = bowed(x + ux * t0, y + uy * t0, x + ux * t1, y + uy * t1, between(-SWEEP, SWEEP), between(-SWEEP, SWEEP));
      const points = sample(curve);
      const crossed = numbers.filter((number) => crosses(points, number.rect));
      if (crossed.some((number) => number.crossings >= MAX_CROSSINGS || runsAlong(points, number))) continue;
      crossed.forEach((number) => { number.crossings++; });
      curves.push(curve);
    }

    return { hole: h, numbers, curls, curves, tails, pen: { curve: LINE, number: numberPen(project.verso.visibility) } };
  }

  /*
   * Render the back of one image (see Project.flatten).
   *   options.dpi    output resolution (default 300)
   *   options.debug  also return what was drawn (tests only)
   */
  function render(project, options) {
    const opts = options || {};
    const dpi = opts.dpi || C.BASE_DPI;
    const pixels = Sheet.pixelSize(dpi);
    const W = pixels.width;
    const H = pixels.height;
    const k = W / PAGE.width;
    const notch = Sheet.clampNotch(project.notch);
    const content = compose(project);
    // One ink for the whole back: the curves and the reference.
    const ink = (C.VERSO_COLOR_BY_ID[project.versoColor] || C.VERSO_COLOR_BY_ID[C.DEFAULT_VERSO_COLOR]).color;

    const canvas = Sheet.createCanvas(W, H);
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = ink;
    ctx.lineCap = 'round';

    ctx.lineJoin = 'round';
    const trace = (c) => ctx.bezierCurveTo(c[2] * k, c[3] * k, c[4] * k, c[5] * k, c[6] * k, c[7] * k);

    // The curves: the random ones and those that carry the digits on.
    ctx.lineWidth = content.pen.curve * k;
    ctx.beginPath();
    content.curves.concat(content.tails.map((tail) => tail.curve)).forEach((curve) => {
      ctx.moveTo(curve[0] * k, curve[1] * k);
      trace(curve);
    });
    ctx.stroke();

    // The digits: the same pen pressed harder, easing into the curve at the
    // ends that a curve carries on.
    const extra = content.pen.number - content.pen.curve;
    content.numbers.concat(content.curls).forEach((number) => {
      number.strokes.forEach((stroke) => {
        const points = [stroke.ends[0].stop].concat(sample(stroke.curve), [stroke.ends[1].stop]);
        const along = [0];
        for (let i = 1; i < points.length; i++) {
          along.push(along[i - 1] + Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]));
        }
        const total = along[along.length - 1];
        const weight = (distance) => {
          let press = 1;
          if (stroke.ends[0].tail) press = Math.min(press, distance / TAPER);
          if (stroke.ends[1].tail) press = Math.min(press, (total - distance) / TAPER);
          return content.pen.curve + extra * Math.max(0, press);
        };
        for (let i = 1; i < points.length; i++) {
          ctx.lineWidth = weight((along[i - 1] + along[i]) / 2) * k;
          ctx.beginPath();
          ctx.moveTo(points[i - 1][0] * k, points[i - 1][1] * k);
          ctx.lineTo(points[i][0] * k, points[i][1] * k);
          ctx.stroke();
        }
      });
    });

    // Neutral reference: the one of the back or, without one, that of the
    // front, to match each back with its front.
    const reference = (project.versoReference || project.reference).trim();
    if (reference) {
      let size = 2.3;
      ctx.font = '700 ' + size * k + 'px ' + C.FONTS.message;
      const width = ctx.measureText(reference).width / k;
      if (width > 78) size = (size * 78) / width;
      ctx.font = '700 ' + (size * k).toFixed(2) + 'px ' + C.FONTS.message;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.6 * k;
      ctx.strokeText(reference, 6 * k, 145.4 * k);
      ctx.fillStyle = ink;
      ctx.fillText(reference, 6 * k, 145.4 * k);
    }

    Sheet.finishSheet(ctx, notch, k, true);

    const result = { canvas, width: W, height: H, dpi };
    if (opts.debug) result.content = content;
    return result;
  }

  Chroma.Verso = Object.freeze({ render, hole, holePathData, sample, DIGITS });
})(window);
