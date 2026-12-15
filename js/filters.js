/*
 * On-screen filter simulation.
 *
 * The simulation multiplies the linear-light RGB values of the ACTUAL
 * encoded pixels by an idealised transmission vector. It never looks at
 * the messages, the layout or any plaintext layer. A real transparent
 * filter, printer and paper will behave differently.
 *
 * The optional "digital enhancement" is a separate, clearly labelled
 * screen-only contrast stretch applied after the optical simulation.
 */
(function (global) {
  'use strict';

  const Chroma = global.Chroma;

  const lutCache = Object.create(null);

  function srgbToLinear(v) {
    return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  }

  function linearToSrgb(v) {
    return v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055;
  }

  // One 256-entry table per channel: sRGB in -> filtered sRGB out.
  function getLuts(transmission) {
    const key = transmission.join(',');
    if (!lutCache[key]) {
      lutCache[key] = transmission.map((factor) => {
        const lut = new Uint8Array(256);
        for (let i = 0; i < 256; i++) {
          lut[i] = Math.round(linearToSrgb(srgbToLinear(i / 255) * factor) * 255);
        }
        return lut;
      });
    }
    return lutCache[key];
  }

  // Optical simulation: per-channel attenuation of the source pixels.
  function simulate(src, dst, transmission) {
    const luts = getLuts(transmission);
    const lr = luts[0];
    const lg = luts[1];
    const lb = luts[2];
    for (let p = 0, n = src.length; p < n; p += 4) {
      dst[p] = lr[src[p]];
      dst[p + 1] = lg[src[p + 1]];
      dst[p + 2] = lb[src[p + 2]];
      dst[p + 3] = src[p + 3];
    }
  }

  /*
   * Screen-only enhancement: convert the (already filtered) pixels to
   * grey and stretch the 1st–99th percentile range. Not optics.
   */
  function enhance(data) {
    const lin = new Float32Array(256);
    for (let i = 0; i < 256; i++) lin[i] = srgbToLinear(i / 255);
    const n = data.length;
    const grey = new Uint8Array(n >> 2);
    const histogram = new Uint32Array(256);
    let count = 0;
    for (let p = 0, i = 0; p < n; p += 4, i++) {
      const y = 0.2126 * lin[data[p]] + 0.7152 * lin[data[p + 1]] + 0.0722 * lin[data[p + 2]];
      const g = Math.round(linearToSrgb(y) * 255);
      grey[i] = g;
      if (data[p + 3] > 0) {
        histogram[g]++;
        count++;
      }
    }
    let low = 0;
    let high = 255;
    let acc = 0;
    for (let v = 0; v < 256; v++) {
      acc += histogram[v];
      if (acc >= count * 0.01) { low = v; break; }
    }
    acc = 0;
    for (let v = 255; v >= 0; v--) {
      acc += histogram[v];
      if (acc >= count * 0.01) { high = v; break; }
    }
    const span = Math.max(1, high - low);
    for (let p = 0, i = 0; p < n; p += 4, i++) {
      const v = ((grey[i] - low) * 255) / span;
      data[p] = v;
      data[p + 1] = v;
      data[p + 2] = v;
    }
  }

  Chroma.Filters = Object.freeze({ simulate, enhance });
})(window);
