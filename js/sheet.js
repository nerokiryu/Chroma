/*
 * Sheet geometry shared by every rendered document (player image,
 * calibration sheet, organiser solution): the A6 outline with its 45°
 * bottom-left cut, the clipping that really removes the corner, and the
 * dashed cutting guide.
 */
(function (global) {
  'use strict';

  const Chroma = global.Chroma;
  const C = Chroma.Config;
  const PAGE = C.PAGE;

  function clampNotch(value) {
    const n = Number(value);
    if (!Number.isFinite(n)) return C.NOTCH.default;
    return Math.min(C.NOTCH.max, Math.max(C.NOTCH.min, n));
  }

  // Retained outline: (0,0) (105,0) (105,148) (n,148) (0,148−n).
  function outlinePoints(notch) {
    const n = clampNotch(notch);
    return [
      [0, 0],
      [PAGE.width, 0],
      [PAGE.width, PAGE.height],
      [n, PAGE.height],
      [0, PAGE.height - n],
    ];
  }

  function fmt(value) {
    return String(Math.round(value * 1000) / 1000);
  }

  // SVG path data of the retained outline, in mm.
  function outlinePathData(notch) {
    return 'M' + outlinePoints(notch).map((p) => fmt(p[0]) + ' ' + fmt(p[1])).join('L') + 'Z';
  }

  // The cut itself: from (0, 148−n) to (n, 148).
  function cutSegment(notch) {
    const n = clampNotch(notch);
    return { x1: 0, y1: PAGE.height - n, x2: n, y2: PAGE.height };
  }

  // Pixel size of the sheet at a given resolution.
  function pixelSize(dpi) {
    return {
      width: Math.round((PAGE.width / 25.4) * dpi),
      height: Math.round((PAGE.height / 25.4) * dpi),
    };
  }

  function createCanvas(width, height) {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    return canvas;
  }

  function traceOutline(ctx, notch, k) {
    const points = outlinePoints(notch);
    ctx.beginPath();
    points.forEach((p, i) => {
      if (i === 0) ctx.moveTo(p[0] * k, p[1] * k);
      else ctx.lineTo(p[0] * k, p[1] * k);
    });
    ctx.closePath();
  }

  /*
   * Finish a sheet: draw the dashed cutting guide on the diagonal, then
   * erase everything outside the outline so the corner is truly
   * transparent. `k` is px per mm.
   */
  function finishSheet(ctx, notch, k) {
    const cut = cutSegment(notch);
    ctx.save();
    ctx.lineCap = 'butt';
    // Light underlay keeps the guide visible on the dense camouflage.
    ctx.strokeStyle = 'rgba(255,255,255,0.95)';
    ctx.lineWidth = 1.3 * k;
    ctx.beginPath();
    ctx.moveTo(cut.x1 * k, cut.y1 * k);
    ctx.lineTo(cut.x2 * k, cut.y2 * k);
    ctx.stroke();
    // The stroke is centred on the cut, so half of it survives clipping.
    ctx.strokeStyle = '#15171f';
    ctx.lineWidth = 0.5 * k;
    ctx.setLineDash([1.4 * k, 0.9 * k]);
    ctx.beginPath();
    ctx.moveTo(cut.x1 * k, cut.y1 * k);
    ctx.lineTo(cut.x2 * k, cut.y2 * k);
    ctx.stroke();
    ctx.restore();

    ctx.save();
    ctx.globalCompositeOperation = 'destination-in';
    ctx.fillStyle = '#000';
    traceOutline(ctx, notch, k);
    ctx.fill();
    ctx.restore();
  }

  Chroma.Sheet = Object.freeze({
    clampNotch,
    outlinePoints,
    outlinePathData,
    cutSegment,
    pixelSize,
    createCanvas,
    traceOutline,
    finishSheet,
  });
})(window);
