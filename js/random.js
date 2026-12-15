/*
 * Seeded pseudo-random helpers. Everything that shapes the camouflage goes
 * through these so a project seed always reproduces the same image.
 */
(function (global) {
  'use strict';

  const Chroma = (global.Chroma = global.Chroma || {});

  // Small, fast 32-bit PRNG returning floats in [0, 1).
  function mulberry32(seed) {
    let a = seed >>> 0;
    return function next() {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // Integer lattice hash returning a float in [0, 1).
  function hash2(ix, iy, seed) {
    let h = (Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed, 1442695041)) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  }

  // Smooth 2D value noise in [0, 1].
  function valueNoise(x, y, seed) {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    let fx = x - ix;
    let fy = y - iy;
    fx = fx * fx * (3 - 2 * fx);
    fy = fy * fy * (3 - 2 * fy);
    const a = hash2(ix, iy, seed);
    const b = hash2(ix + 1, iy, seed);
    const c = hash2(ix, iy + 1, seed);
    const d = hash2(ix + 1, iy + 1, seed);
    return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
  }

  // Two-octave value noise, still in [0, 1].
  function softNoise(x, y, seed) {
    return (valueNoise(x, y, seed) * 2 + valueNoise(x * 2.1 + 17.3, y * 2.1 - 9.7, seed + 7919)) / 3;
  }

  // Fresh seed for "new camouflage"; falls back to Math.random.
  function randomSeed(min, max) {
    let r;
    try {
      const buf = new Uint32Array(1);
      global.crypto.getRandomValues(buf);
      r = buf[0] / 4294967296;
    } catch (err) {
      r = Math.random();
    }
    return min + Math.floor(r * (max - min + 1));
  }

  Chroma.Random = Object.freeze({ mulberry32, hash2, valueNoise, softNoise, randomSeed });
})(window);
