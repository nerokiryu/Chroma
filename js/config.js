/*
 * Chroma — Atelier d'indices
 * Shared constants: sheet geometry, message regions, filter models,
 * camouflage density levels and demo content.
 */
(function (global) {
  'use strict';

  const Chroma = (global.Chroma = global.Chroma || {});

  // A6 portrait sheet, in millimetres.
  const PAGE = Object.freeze({ width: 105, height: 148 });

  // Bottom-left diagonal cut (45°): the size is measured along each edge.
  const NOTCH = Object.freeze({ min: 3, max: 15, default: 10 });

  // Fixed, non-overlapping message regions (mm from the upper-left corner).
  const REGIONS = Object.freeze([
    Object.freeze({ id: 'haut-gauche', label: 'Haut gauche', x: 7, y: 22, w: 42, h: 28 }),
    Object.freeze({ id: 'haut-droite', label: 'Haut droite', x: 56, y: 30, w: 42, h: 28 }),
    Object.freeze({ id: 'bas-gauche', label: 'Bas gauche', x: 7, y: 104, w: 42, h: 28 }),
    Object.freeze({ id: 'bas-droite', label: 'Bas droite', x: 56, y: 112, w: 42, h: 28 }),
  ]);

  /*
   * Opening in the back of the reader (its thumb slot), through which the
   * secret number printed on the back of the card is read: centre, width and
   * height in mm, from the upper-left corner of the FRONT of the card. It is
   * a vertical slot with round ends. Keep it in step with thumb_w, thumb_y0
   * and thumb_y1 in lecteur-3d/lecteur.scad.
   */
  const READER_HOLE = Object.freeze({ x: 52.5, y: 81, w: 24, h: 42 });

  /*
   * A filter of the reader is larger than its message region by this much on
   * each side (mm). Keep it in step with window_margin + filter_ledge -
   * filter_slack in lecteur-3d/lecteur.scad.
   */
  const READER_FILTER_MARGIN = 2;

  /*
   * Cutting with a Cricut machine, from a cut file (see Exporters).
   *   matMargin    strip along the edges of a mat that Design Space does not
   *                cut: 0.25 in. An A4 sheet is longer than what is left of
   *                a 12 × 12 in mat, so the sheet lies with its top on the
   *                top line of the mat grid and the cuts start this far
   *                below it.
   *   slit         width of the closed shape that stands for a cutting
   *                line: the blade runs along both of its long sides
   *   filterGap    space between two filters on their sheet
   *   filterColumns, filters   filters per row, and how many per file
   */
  const CUTTER = Object.freeze({
    matMargin: 6.35,
    slit: 0.2,
    filterGap: 3,
    filterColumns: 4,
    filters: Object.freeze({ min: 1, max: 24, default: 4 }),
  });

  // Linear-light RGB of a "#rrggbb" colour.
  function linearRgb(hex) {
    return [1, 3, 5].map((i) => {
      const v = parseInt(hex.slice(i, i + 2), 16) / 255;
      return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
    });
  }

  // Text colour (white or dark) with the better contrast on a swatch.
  function readableOn(hex) {
    const lin = linearRgb(hex);
    const lum = 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
    return 1.05 / (lum + 0.05) >= (lum + 0.05) / 0.063 ? '#ffffff' : '#1b1e2b';
  }

  /*
   * The four physical filters. `color` is the default apparent colour of
   * the filter; the organiser can change it in the project, and the whole
   * encoding is derived from it (see filter-model.js). Vert, bleu and violet
   * default to the colours of the real "Couleurs & Caste" filters; the vert
   * one is a true green gel (not a turquoise).
   *
   * There is one message and one region per filter. A fifth filter (orange,
   * then yellow, id `orange`) and its centre region existed up to project
   * version 14; project.js converts those files.
   */
  const FILTERS = Object.freeze([
    Object.freeze({ id: 'rouge', label: 'Rouge', color: '#ff1c10' }),
    Object.freeze({ id: 'vert', label: 'Vert', color: '#00a651' }),
    Object.freeze({ id: 'bleu', label: 'Bleu', color: '#345074' }),
    Object.freeze({ id: 'violet', label: 'Violet', color: '#7f14d2' }),
  ]);

  /*
   * Camouflage density levels. Counts are for the whole A6 page.
   *  decoyLines     lines of pseudo-text in the camouflage channels
   *  bigGlyphs      large single letters
   *  strokes        coloured fine strokes
   *  hairlines      neutral dark hairlines crossing every channel
   *  ghostLines     faint pseudo-text printed with the message ink itself
   *  ghostStrength  ghost strength relative to the real message
   *  exchangeLines  lines of pseudo-text in the exchange camouflage
   *  grain          amplitude of the fine chromatic grain (sRGB units)
   */
  const DENSITY_LEVELS = Object.freeze([
    Object.freeze({ id: 'leger', label: 'Léger', decoyLines: 520, bigGlyphs: 60, strokes: 220, hairlines: 16, ghostLines: 0, ghostStrength: 0, exchangeLines: 190, grain: 12 }),
    Object.freeze({ id: 'moyen', label: 'Moyen', decoyLines: 950, bigGlyphs: 90, strokes: 420, hairlines: 32, ghostLines: 110, ghostStrength: 0.25, exchangeLines: 310, grain: 20 }),
    Object.freeze({ id: 'dense', label: 'Dense', decoyLines: 1450, bigGlyphs: 120, strokes: 650, hairlines: 50, ghostLines: 170, ghostStrength: 0.4, exchangeLines: 430, grain: 28 }),
    Object.freeze({ id: 'maximal', label: 'Maximal', decoyLines: 2000, bigGlyphs: 150, strokes: 900, hairlines: 70, ghostLines: 230, ghostStrength: 0.55, exchangeLines: 560, grain: 36 }),
  ]);

  const LIMITS = Object.freeze({
    textMax: 160,
    titleMax: 60,
    referenceMax: 24,
    // Images (cards) per project: one A4 sheet holds four A6 cards.
    imagesMax: 4,
    // The secret number on the back of a card is a single digit, 1 to 9: a
    // 0 would be two curves that cross twice, which happens by chance.
    secretMax: 1,
    // Back of the cards: fake digits (with eight, every digit from 1 to 9
    // is on the page once), random curves across the page, and
    // how much heavier than the others a curve is drawn where it forms a
    // digit (%). At 0, the default, the digit is only curves that cross.
    decoys: Object.freeze({ min: 0, max: 8, default: 8 }),
    curves: Object.freeze({ min: 0, max: 120, default: 60 }),
    visibility: Object.freeze({ min: 0, max: 100, default: 0 }),
    contrast: Object.freeze({ min: 20, max: 100, default: 40 }),
    intensity: Object.freeze({ min: 40, max: 150 }),
    // Above `standard`, a weakly selective filter gets a reinforced camouflage.
    camouflage: Object.freeze({ min: 0, standard: 100, max: 200 }),
    seed: Object.freeze({ min: 1, max: 999999 }),
  });

  // Text layout inside a region (mm).
  const TEXT = Object.freeze({
    padding: 1.5,
    maxSize: 4.6,
    minSize: 1.6,
    step: 0.1,
    lineHeight: 1.22,
    // Hidden text needs larger letters than plain print: warn below ~9 pt.
    comfortableSize: 3.2,
  });

  // System font stacks only: no external runtime assets.
  const FONTS = Object.freeze({
    message: '"Helvetica Neue", Helvetica, Arial, "Liberation Sans", "DejaVu Sans", sans-serif',
    title: 'Georgia, "Times New Roman", "Liberation Serif", "DejaVu Serif", serif',
  });

  const DEMO = Object.freeze({
    title: 'Les secrets du Conseil',
    reference: 'IND-001',
    messages: Object.freeze([
      Object.freeze({ text: 'Le registre a été déplacé dans le bureau du Maire.', filter: 'rouge', position: 'haut-gauche' }),
      Object.freeze({ text: 'Le coffre ne contient pas que des pièces.', filter: 'vert', position: 'haut-droite' }),
      Object.freeze({ text: 'Rendez-vous près de la bibliothèque à minuit.', filter: 'bleu', position: 'bas-gauche' }),
      Object.freeze({ text: 'L’un des gardiens connaît le véritable coupable.', filter: 'violet', position: 'bas-droite' }),
    ]),
  });

  // Calibration phrases: never the real secrets. Each filter gets its own
  // code so cross-talk between filters can be noticed on a real print.
  const CALIBRATION_CODES = Object.freeze({
    rouge: '4827', vert: '6042', bleu: '3716', violet: '5098',
  });

  function byId(list) {
    const map = Object.create(null);
    list.forEach((item) => { map[item.id] = item; });
    return Object.freeze(map);
  }

  const FILTER_BY_ID = byId(FILTERS);

  /*
   * Colour of the curves and of the reference on the back of a card: black,
   * or an ink named after one of the filters of the front. These are fixed
   * inks, dark enough for a 0.3 mm line to stay readable on white paper,
   * not the measured colours of the filters (a real filter can be pale or
   * greyish).
   */
  const VERSO_COLORS = Object.freeze([
    Object.freeze({ id: 'noir', label: 'Noir', color: '#15171f' }),
    Object.freeze({ id: 'rouge', label: 'Rouge', color: '#c8102e' }),
    Object.freeze({ id: 'vert', label: 'Vert', color: '#0b7a3b' }),
    Object.freeze({ id: 'bleu', label: 'Bleu', color: '#1747c4' }),
    Object.freeze({ id: 'violet', label: 'Violet', color: '#6a1fb5' }),
  ]);

  // Default message intensity per filter (%). Raised for vert: its message
  // cannot be luminance-balanced, so it is the one that suffers most from
  // the low default contrast.
  const DEFAULT_INTENSITY = Object.freeze({ rouge: 100, vert: 130, bleu: 100, violet: 100 });

  // Default share (%) of the camouflage kept under a message, per filter.
  const DEFAULT_CAMOUFLAGE = Object.freeze({ rouge: 100, vert: 100, bleu: 100, violet: 100 });

  function calibrationPhrase(filterId) {
    const filter = FILTER_BY_ID[filterId];
    return 'Essai ' + filter.label.toUpperCase() +
      ' : portez ce vieux whisky au juge blond qui fume. Code ' +
      CALIBRATION_CODES[filterId];
  }

  Chroma.Config = Object.freeze({
    APP_ID: 'chroma-atelier-indices',
    PROJECT_VERSION: 21,
    STORAGE_KEY: 'chroma.atelier.projet',
    PAGE,
    NOTCH,
    READER_HOLE,
    READER_FILTER_MARGIN,
    CUTTER,
    REGIONS,
    REGION_BY_ID: byId(REGIONS),
    FILTERS,
    DEFAULT_INTENSITY,
    DEFAULT_CAMOUFLAGE,
    FILTER_BY_ID,
    VERSO_COLORS,
    VERSO_COLOR_BY_ID: byId(VERSO_COLORS),
    DEFAULT_VERSO_COLOR: 'noir',
    DENSITY_LEVELS,
    DENSITY_BY_ID: byId(DENSITY_LEVELS),
    DEFAULT_DENSITY: 'maximal',
    LIMITS,
    TEXT,
    FONTS,
    DEMO,
    CALIBRATION_CODES,
    calibrationPhrase,
    readableOn,
    linearRgb,
    BASE_DPI: 300,
  });
})(window);
