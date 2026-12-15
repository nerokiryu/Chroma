/*
 * Text layout: wraps a message inside its region and picks the largest
 * font size that fits. Text is never truncated; long words are split and
 * the caller is told when the result becomes too small to print well.
 */
(function (global) {
  'use strict';

  const Chroma = global.Chroma;
  const C = Chroma.Config;

  const MEASURE_PX = 100;
  let measureCtx = null;
  const widthCache = new Map();

  function getMeasureContext() {
    if (!measureCtx) {
      measureCtx = document.createElement('canvas').getContext('2d');
      measureCtx.font = '400 ' + MEASURE_PX + 'px ' + C.FONTS.message;
    }
    return measureCtx;
  }

  // Width of a string in em units for the message font.
  function emWidth(text) {
    let width = widthCache.get(text);
    if (width === undefined) {
      width = getMeasureContext().measureText(text).width / MEASURE_PX;
      if (widthCache.size > 5000) widthCache.clear();
      widthCache.set(text, width);
    }
    return width;
  }

  // Split a word that is wider than a line into pieces that fit.
  function splitLongWord(word, maxEm) {
    const pieces = [];
    let current = '';
    Array.from(word).forEach((char) => {
      if (current && emWidth(current + char) > maxEm) {
        pieces.push(current);
        current = char;
      } else {
        current += char;
      }
    });
    if (current) pieces.push(current);
    return pieces;
  }

  // Greedy word wrap for a line width expressed in em.
  function wrap(paragraphs, maxEm) {
    const lines = [];
    paragraphs.forEach((paragraph) => {
      const words = paragraph.split(/\s+/).filter(Boolean);
      if (!words.length) {
        lines.push('');
        return;
      }
      let current = '';
      words.forEach((word) => {
        const candidate = current ? current + ' ' + word : word;
        if (emWidth(candidate) <= maxEm) {
          current = candidate;
          return;
        }
        if (current) lines.push(current);
        if (emWidth(word) <= maxEm) {
          current = word;
        } else {
          const pieces = splitLongWord(word, maxEm);
          current = pieces.pop();
          pieces.forEach((piece) => lines.push(piece));
        }
      });
      if (current) lines.push(current);
    });
    return lines;
  }

  function tryFit(paragraphs, boxW, boxH) {
    const T = C.TEXT;
    const steps = Math.round((T.maxSize - T.minSize) / T.step);
    for (let i = 0; i <= steps; i++) {
      const size = T.maxSize - i * T.step;
      const lines = wrap(paragraphs, boxW / size);
      const widest = lines.reduce((max, line) => Math.max(max, emWidth(line)), 0);
      if (lines.length * size * T.lineHeight <= boxH && widest * size <= boxW) {
        return { size: Math.round(size * 100) / 100, lines };
      }
    }
    return null;
  }

  /*
   * Fit a message into a region.
   * Returns { empty, fontSize, lineHeight, lines:[{text,x,y}], tooSmall,
   *           breaksMerged, overflow } with coordinates in mm.
   */
  function fitMessage(text, region) {
    const T = C.TEXT;
    const boxW = region.w - 2 * T.padding;
    const boxH = region.h - 2 * T.padding;
    const trimmed = text.replace(/\r\n?/g, '\n').trim();
    const result = {
      empty: !trimmed,
      fontSize: T.maxSize,
      lineHeight: T.maxSize * T.lineHeight,
      lines: [],
      tooSmall: false,
      breaksMerged: false,
      overflow: false,
    };
    if (!trimmed) return result;

    let fit = tryFit(trimmed.split('\n'), boxW, boxH);
    if (!fit && trimmed.indexOf('\n') !== -1) {
      // Too many manual line breaks: keep every word, merge the breaks.
      fit = tryFit([trimmed.replace(/\n+/g, ' ')], boxW, boxH);
      result.breaksMerged = Boolean(fit);
    }
    if (!fit) {
      // Cannot happen within the 160-character limit, but never drop text.
      fit = { size: T.minSize, lines: wrap([trimmed.replace(/\n+/g, ' ')], boxW / T.minSize) };
      result.overflow = true;
    }

    const lineHeight = fit.size * T.lineHeight;
    const blockH = fit.lines.length * lineHeight;
    const top = region.y + (region.h - blockH) / 2;
    const centerX = region.x + region.w / 2;
    result.fontSize = fit.size;
    result.lineHeight = lineHeight;
    result.tooSmall = fit.size < T.comfortableSize;
    result.lines = fit.lines.map((line, index) => ({
      text: line,
      x: centerX,
      // Baseline placed so the line box is visually centred.
      y: top + index * lineHeight + lineHeight * 0.5 + fit.size * 0.35,
      width: emWidth(line) * fit.size,
    }));
    return result;
  }

  /*
   * Layout for the messages of a project.
   * With `calibration`, the real texts are replaced by sample phrases.
   */
  function layoutProject(project, calibration) {
    return project.messages.map((message, index) => {
      const region = C.REGION_BY_ID[message.position];
      const text = calibration ? C.calibrationPhrase(message.filter) : message.text;
      return { index, message, region, text, fit: fitMessage(text, region) };
    });
  }

  // Draw laid-out lines with the current fill style. `k` is px per mm.
  function drawLines(ctx, fit, k) {
    if (fit.empty) return;
    ctx.font = '400 ' + (fit.fontSize * k).toFixed(3) + 'px ' + C.FONTS.message;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    fit.lines.forEach((line) => {
      if (line.text) ctx.fillText(line.text, line.x * k, line.y * k);
    });
  }

  Chroma.Layout = Object.freeze({ fitMessage, layoutProject, drawLines, emWidth });
})(window);
