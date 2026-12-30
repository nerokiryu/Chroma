/*
 * Exports: PNG with physical-resolution metadata, SVG wrapper around the
 * flattened raster, JSON download, the dedicated print layouts and the cut
 * files for a cutting machine.
 *
 * Exports always start from a freshly rendered sheet canvas. The preview
 * canvas (which may carry a simulated filter) and the editing guides
 * (a DOM overlay) are never used here.
 */
(function (global) {
  'use strict';

  const Chroma = global.Chroma;
  const C = Chroma.Config;
  const PAGE = C.PAGE;
  const Sheet = Chroma.Sheet;

  /* ---- PNG pHYs chunk ------------------------------------------------ */

  let crcTable = null;

  function crc32(bytes) {
    if (!crcTable) {
      crcTable = new Uint32Array(256);
      for (let n = 0; n < 256; n++) {
        let c = n;
        for (let i = 0; i < 8; i++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
        crcTable[n] = c >>> 0;
      }
    }
    let crc = 0xffffffff;
    for (let i = 0; i < bytes.length; i++) crc = crcTable[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
    return (crc ^ 0xffffffff) >>> 0;
  }

  // Insert a pHYs chunk (pixels per metre) right after IHDR.
  function withPhysicalResolution(pngBytes, dpi) {
    const ihdrEnd = 8 + 4 + 4 + 13 + 4; // signature + IHDR chunk
    const ppm = Math.round(dpi / 0.0254);
    const chunk = new Uint8Array(4 + 4 + 9 + 4);
    const view = new DataView(chunk.buffer);
    view.setUint32(0, 9);
    chunk.set([0x70, 0x48, 0x59, 0x73], 4); // "pHYs"
    view.setUint32(8, ppm);
    view.setUint32(12, ppm);
    chunk[16] = 1; // unit: metre
    view.setUint32(17, crc32(chunk.subarray(4, 17)));
    const out = new Uint8Array(pngBytes.length + chunk.length);
    out.set(pngBytes.subarray(0, ihdrEnd), 0);
    out.set(chunk, ihdrEnd);
    out.set(pngBytes.subarray(ihdrEnd), ihdrEnd + chunk.length);
    return out;
  }

  function canvasToBlob(canvas) {
    return new Promise((resolve, reject) => {
      canvas.toBlob((blob) => {
        if (blob) resolve(blob);
        else reject(new Error('Encodage PNG impossible.'));
      }, 'image/png');
    });
  }

  // PNG bytes of a sheet canvas, tagged with its print resolution.
  function canvasToPngBytes(canvas, dpi) {
    return canvasToBlob(canvas)
      .then((blob) => blob.arrayBuffer())
      .then((buffer) => withPhysicalResolution(new Uint8Array(buffer), dpi));
  }

  function bytesToBase64(bytes) {
    let binary = '';
    const step = 0x8000;
    for (let i = 0; i < bytes.length; i += step) {
      binary += String.fromCharCode.apply(null, bytes.subarray(i, i + step));
    }
    return global.btoa(binary);
  }

  /* ---- SVG ----------------------------------------------------------- */

  function escapeXml(text) {
    return text.replace(/[<>&"']/g, (ch) => (
      { '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' }[ch]
    ));
  }

  /*
   * SVG with physical A6 size. The artwork is ONE flattened raster: the
   * file holds no text element, so nothing can be selected or searched.
   * The raster already has the transparent corner and the cutting guide;
   * the clip path repeats the outline for renderers that ignore alpha.
   * `mirrored` is for the back of the card.
   */
  function buildSvg(pngBytes, notch, description, mirrored) {
    const outline = Sheet.outlinePathData(notch, mirrored);
    return [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink"' +
        ' width="' + PAGE.width + 'mm" height="' + PAGE.height + 'mm"' +
        ' viewBox="0 0 ' + PAGE.width + ' ' + PAGE.height + '">',
      '  <desc>' + escapeXml(description) + '</desc>',
      '  <defs>',
      '    <clipPath id="feuille"><path d="' + outline + '"/></clipPath>',
      '  </defs>',
      '  <image clip-path="url(#feuille)" x="0" y="0" width="' + PAGE.width + '" height="' + PAGE.height + '"' +
        ' preserveAspectRatio="none" xlink:href="data:image/png;base64,' + bytesToBase64(pngBytes) + '"/>',
      '</svg>',
      '',
    ].join('\n');
  }

  /* ---- Downloads ------------------------------------------------------ */

  function download(blob, filename) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }

  // Safe, readable file name stem from the reference or title of an image.
  function fileStem(project) {
    const source = (project.reference.trim() || project.title.trim() || 'indice')
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    const slug = source.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
    return 'chroma-' + (slug || 'indice');
  }

  /* ---- Print ---------------------------------------------------------- */

  const PRINT_LAYOUTS = Object.freeze({
    'a4x4': Object.freeze({ page: '210mm 297mm', label: 'Feuille A4 — 4 images joueurs (2 × 2)' }),
    'a4x1': Object.freeze({ page: '210mm 297mm', label: 'Feuille A4 — 1 exemplaire avec repères de coupe' }),
    'a6': Object.freeze({ page: '105mm 148mm', label: 'Page A6 — 1 exemplaire pleine page' }),
  });

  function cropMarksSvg(x, y) {
    const w = PAGE.width;
    const h = PAGE.height;
    const gap = 2;
    const len = 6;
    const lines = [];
    [[x, y, -1, -1], [x + w, y, 1, -1], [x, y + h, -1, 1], [x + w, y + h, 1, 1]].forEach((corner) => {
      const cx = corner[0];
      const cy = corner[1];
      const sx = corner[2];
      const sy = corner[3];
      lines.push('<line x1="' + (cx + sx * gap) + '" y1="' + cy + '" x2="' + (cx + sx * (gap + len)) + '" y2="' + cy + '"/>');
      lines.push('<line x1="' + cx + '" y1="' + (cy + sy * gap) + '" x2="' + cx + '" y2="' + (cy + sy * (gap + len)) + '"/>');
    });
    return '<svg class="print-marks" xmlns="http://www.w3.org/2000/svg" width="210mm" height="297mm"' +
      ' viewBox="0 0 210 297" stroke="#000" stroke-width="0.2" fill="none">' + lines.join('') + '</svg>';
  }

  // Top of the upper row of the 2 × 2 sheet: four A6 cards tile an A4 page
  // exactly, with 0.5 mm to spare at the top and at the bottom.
  const SHEET_TOP = (297 - 2 * PAGE.height) / 2;

  // Upper-left corners of the four cards of the 2 × 2 sheet, in reading
  // order. On a back page the columns are swapped.
  function sheetSpots(back) {
    const columns = back ? [PAGE.width, 0] : [0, PAGE.width];
    return [[columns[0], SHEET_TOP], [columns[1], SHEET_TOP],
            [columns[0], SHEET_TOP + PAGE.height], [columns[1], SHEET_TOP + PAGE.height]];
  }

  /*
   * Dashed cutting lines between the four cards of the 2 × 2 sheet, across
   * the whole page. They lie on the shared edges of the cards, so they are
   * kept thinner than the corner guide: a light underlay to stay visible on
   * the camouflage, and dark dashes.
   */
  function cutLinesSvg() {
    const x = PAGE.width;
    const y = SHEET_TOP + PAGE.height;
    const lines = '<line x1="' + x + '" y1="0" x2="' + x + '" y2="297"/>' +
      '<line x1="0" y1="' + y + '" x2="210" y2="' + y + '"/>';
    return '<svg class="print-marks print-cuts" xmlns="http://www.w3.org/2000/svg" width="210mm" height="297mm"' +
      ' viewBox="0 0 210 297" fill="none">' +
      '<g stroke="#fff" stroke-opacity="0.95" stroke-width="0.6">' + lines + '</g>' +
      '<g stroke="#15171f" stroke-width="0.25" stroke-dasharray="1.4 0.9">' + lines + '</g></svg>';
  }

  /*
   * Fill the print container and set the matching @page size.
   * `pages` holds one entry per physical page: { urls, back }, where `urls`
   * point to the flattened sheet PNGs, one per spot of the layout (four for
   * the 2 × 2 sheet, in reading order). A `back` page is laid out so that
   * each back falls behind its front when the sheet is turned over on its
   * long edge: mirrored on the 2 × 2 sheet, at the same place otherwise.
   * Resolves once every image is decoded and ready to print.
   */
  function preparePrint(root, pageStyle, layoutId, pages) {
    const layout = PRINT_LAYOUTS[layoutId];
    const sheet = layoutId === 'a4x4';
    pageStyle.textContent = '@page { size: ' + layout.page + '; margin: 0; }';
    root.textContent = '';

    const images = [];
    pages.forEach((content) => {
      const page = document.createElement('div');
      page.className = 'print-page print-' + (sheet ? 'a4x4' : layoutId);
      let spots;
      if (sheet) {
        spots = sheetSpots(content.back);
      } else if (layoutId === 'a4x1') {
        // Centred: the back falls behind the front when the sheet is turned
        // over. Printed with its front, a back has no marks: the card is cut
        // from the front.
        spots = [[(210 - PAGE.width) / 2, (297 - PAGE.height) / 2]];
        if (!content.back || pages.length === 1) page.insertAdjacentHTML('beforeend', cropMarksSvg(spots[0][0], spots[0][1]));
      } else {
        spots = [[0, 0]];
      }
      spots.forEach((spot, index) => {
        const img = document.createElement('img');
        img.alt = '';
        img.style.left = spot[0] + 'mm';
        img.style.top = spot[1] + 'mm';
        img.src = content.urls[index];
        page.appendChild(img);
        images.push(img);
      });
      // Over the images: the lines run along their edges. The cards are cut
      // from the front, so a back page has none.
      if (sheet && !content.back) page.insertAdjacentHTML('beforeend', cutLinesSvg());
      root.appendChild(page);
    });

    return Promise.all(images.map((img) => (
      img.decode ? img.decode().catch(() => undefined) : Promise.resolve()
    )));
  }

  /* ---- Cut files for a cutting machine -------------------------------- */

  /*
   * Cuts of the printed 2 × 2 sheet, front side up, in mm from the
   * upper-left corner of the A4 sheet: the two lines between the cards and
   * the corner of each card. Each shape is a closed polygon [[x, y], …].
   *
   * Cutting programs only cut closed shapes reliably, so a line is a slit:
   * a closed shape as wide as Config.CUTTER.slit, which the blade follows
   * down one side and back up the other.
   *
   * The machine cannot cut the first millimetres below the top of the sheet
   * (see Config.CUTTER.matMargin): the line between the columns starts
   * there, and its beginning is finished by hand. Every other cut is
   * complete. On the lower row the corner cut runs on to the edge of the
   * paper, 0.5 mm below the cards.
   */
  function sheetCutShapes(notch) {
    const half = C.CUTTER.slit / 2;
    const middle = PAGE.width;
    const across = SHEET_TOP + PAGE.height;
    const shapes = [
      [[middle - half, C.CUTTER.matMargin], [middle + half, C.CUTTER.matMargin], [middle + half, 297], [middle - half, 297]],
      [[0, across - half], [210, across - half], [210, across + half], [0, across + half]],
    ];
    const corner = Sheet.cutSegment(notch, false);
    sheetSpots(false).forEach((spot, index) => {
      // Down to the middle line on the upper row, to the edge of the paper
      // on the lower one. The slit is widened upwards and downwards, so
      // that it never passes the left edge of the sheet.
      const below = index < 2 ? 0 : 297 - half - (spot[1] + PAGE.height);
      const x1 = spot[0] + corner.x1;
      const y1 = spot[1] + corner.y1;
      const x2 = spot[0] + corner.x2 + below;
      const y2 = spot[1] + corner.y2 + below;
      shapes.push([[x1, y1 - half], [x2, y2 - half], [x2, y2 + half], [x1, y1 + half]]);
    });
    return shapes;
  }

  /*
   * `count` filters for the reader, as rectangles in rows: one per message
   * region in turn, each larger than its region by the margin that its
   * pocket in the reader allows.
   */
  function filterCutShapes(count) {
    const grow = 2 * C.READER_FILTER_MARGIN;
    const sizes = C.REGIONS.map((region) => [region.w + grow, region.h + grow]);
    const pitchX = Math.max.apply(null, sizes.map((size) => size[0])) + C.CUTTER.filterGap;
    const pitchY = Math.max.apply(null, sizes.map((size) => size[1])) + C.CUTTER.filterGap;
    const shapes = [];
    for (let i = 0; i < count; i++) {
      const size = sizes[i % sizes.length];
      const x = (i % C.CUTTER.filterColumns) * pitchX;
      const y = Math.floor(i / C.CUTTER.filterColumns) * pitchY;
      shapes.push([[x, y], [x + size[0], y], [x + size[0], y + size[1]], [x, y + size[1]]]);
    }
    return shapes;
  }

  /*
   * Cut file: one filled path made of closed shapes and nothing else, moved
   * to its bounding box, which is what a cutting program places on the mat.
   * Returns { svg, width, height } with the size in mm.
   *
   * The size is written twice: width and height in mm, and a viewBox in
   * points (1/72 in), the unit Cricut Design Space has given to bare
   * numbers. Both readings give the same physical size. A program that
   * counts 96 units to the inch would import it at 75 %: the size is
   * always to be checked after the import.
   */
  function buildCutSvg(shapes, description) {
    const xs = [];
    const ys = [];
    shapes.forEach((shape) => shape.forEach((point) => { xs.push(point[0]); ys.push(point[1]); }));
    const left = Math.min.apply(null, xs);
    const top = Math.min.apply(null, ys);
    const width = Math.max.apply(null, xs) - left;
    const height = Math.max.apply(null, ys) - top;
    const pt = (mm) => String(Math.round(mm * 72 / 25.4 * 1000) / 1000);
    const mm = (value) => String(Math.round(value * 1000) / 1000);
    const d = shapes.map((shape) => (
      shape.map((point, index) => (index ? 'L' : 'M') + pt(point[0] - left) + ' ' + pt(point[1] - top)).join('') + 'Z'
    )).join('');
    const svg = [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<svg xmlns="http://www.w3.org/2000/svg" width="' + mm(width) + 'mm" height="' + mm(height) + 'mm"' +
        ' viewBox="0 0 ' + pt(width) + ' ' + pt(height) + '">',
      '  <desc>' + escapeXml(description) + '</desc>',
      '  <path fill="#000000" d="' + d + '"/>',
      '</svg>',
      '',
    ].join('\n');
    return { svg, width, height };
  }

  Chroma.Exporters = Object.freeze({
    canvasToPngBytes,
    buildSvg,
    sheetCutShapes,
    filterCutShapes,
    buildCutSvg,
    download,
    fileStem,
    PRINT_LAYOUTS,
    preparePrint,
  });
})(window);
