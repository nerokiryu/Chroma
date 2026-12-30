/*
 * Project model: defaults, validation, versioned (de)serialisation and
 * local persistence. The project intentionally stores the plaintext
 * messages; it is the organiser's editable source file.
 *
 * A project holds one to four images (cards). Title, reference, camouflage
 * seed, messages and the secret number of the back belong to an image.
 * Everything that describes the physical material (filter colours,
 * per-filter settings, density, contrast and corner cut) and the amount of
 * camouflage on the back is shared by all the images of the project.
 */
(function (global) {
  'use strict';

  const Chroma = global.Chroma;
  const C = Chroma.Config;

  const HEX_COLOR = /^#[0-9a-f]{6}$/i;
  const SECRET = /^[1-9]?$/;
  // Reference of the back: a letter, a hyphen and two digits, or nothing.
  const VERSO_REFERENCE = /^([A-Z]-[0-9]{2})?$/;

  function defaultFilterColors() {
    const colors = {};
    C.FILTERS.forEach((filter) => { colors[filter.id] = filter.color; });
    return colors;
  }

  function defaultVerso() {
    return { decoys: C.LIMITS.decoys.default, curves: C.LIMITS.curves.default, visibility: C.LIMITS.visibility.default };
  }

  function randomSeed() {
    return Chroma.Random.randomSeed(C.LIMITS.seed.min, C.LIMITS.seed.max);
  }

  function createDefault(seed) {
    return {
      app: C.APP_ID,
      version: C.PROJECT_VERSION,
      density: C.DEFAULT_DENSITY,
      contrast: C.LIMITS.contrast.default,
      intensity: Object.assign({}, C.DEFAULT_INTENSITY),
      camouflage: Object.assign({}, C.DEFAULT_CAMOUFLAGE),
      notch: C.NOTCH.default,
      filterColors: defaultFilterColors(),
      verso: defaultVerso(),
      images: [{
        title: C.DEMO.title,
        reference: C.DEMO.reference,
        seed: seed || randomSeed(),
        secret: '',
        versoColor: C.DEFAULT_VERSO_COLOR,
        versoReference: '',
        messages: C.DEMO.messages.map((demo) => ({
          text: demo.text,
          filter: demo.filter,
          color: Chroma.FilterModel.derive(C.FILTER_BY_ID[demo.filter].color).ink,
          position: demo.position,
        })),
      }],
    };
  }

  /*
   * One image together with the shared settings, in the flat shape the
   * renderers take (close to the shape of a whole project up to version 15). The result shares its parts with the project: it is
   * a read-only view.
   */
  function flatten(project, index) {
    const image = project.images[index];
    return {
      app: project.app,
      version: project.version,
      title: image.title,
      reference: image.reference,
      seed: image.seed,
      secret: image.secret,
      versoColor: image.versoColor,
      versoReference: image.versoReference,
      verso: project.verso,
      density: project.density,
      contrast: project.contrast,
      intensity: project.intensity,
      camouflage: project.camouflage,
      notch: project.notch,
      filterColors: project.filterColors,
      messages: image.messages,
    };
  }

  // "IND-001" → "IND-002": the next reference no image of the project uses.
  function nextReference(project, reference) {
    // At most 15 digits, so the number stays exact.
    const match = /^(.*?)(\d{1,15})$/.exec(reference);
    if (!match) return reference;
    const used = project.images.map((image) => image.reference);
    let number = Number(match[2]);
    for (let tries = 0; tries <= used.length; tries++) {
      number++;
      const next = match[1] + String(number).padStart(match[2].length, '0');
      if (textLength(next) > C.LIMITS.referenceMax) break;
      if (used.indexOf(next) === -1) return next;
    }
    return reference;
  }

  /*
   * What is typed as a reference of the back, as far as it goes towards
   * "A-01": a letter, then up to two digits. Anything else is dropped. With
   * `finished` (the field is left), a single digit is completed: "A-1"
   * becomes "A-01". The result is a valid reference once it has two digits.
   */
  function typedVersoReference(text, finished) {
    const letter = /[A-Za-z]/.exec(text);
    if (!letter) return '';
    let digits = text.slice(letter.index + 1).replace(/[^0-9]/g, '').slice(0, 2);
    if (finished && digits.length === 1) digits = '0' + digits;
    return letter[0].toUpperCase() + (digits ? '-' + digits : '');
  }

  function isVersoReference(text) {
    return typeof text === 'string' && VERSO_REFERENCE.test(text);
  }

  // "A-01" → "A-02": the next reference of the back no image of the project uses.
  function nextVersoReference(project, reference) {
    if (!reference) return '';
    const used = project.images.map((image) => image.versoReference);
    for (let number = Number(reference.slice(2)) + 1; number <= 99; number++) {
      const next = reference.slice(0, 2) + String(number).padStart(2, '0');
      if (used.indexOf(next) === -1) return next;
    }
    return reference;
  }

  /*
   * A new image for the project, modelled on `source`: same title, filters,
   * positions, encoding colours and colour of the back, the next references,
   * its own camouflage pattern, no text and no secret number yet.
   */
  function createImage(project, source) {
    const seeds = project.images.map((image) => image.seed);
    let seed = randomSeed();
    while (seeds.indexOf(seed) !== -1) seed = randomSeed();
    return {
      title: source.title,
      reference: nextReference(project, source.reference),
      seed,
      secret: '',
      versoColor: source.versoColor,
      versoReference: nextVersoReference(project, source.versoReference),
      messages: source.messages.map((message) => ({
        text: '',
        filter: message.filter,
        color: message.color,
        position: message.position,
      })),
    };
  }

  function clone(project) {
    return JSON.parse(JSON.stringify(project));
  }

  function isPlainObject(value) {
    return value !== null && typeof value === 'object' && !Array.isArray(value);
  }

  // Count user-perceived characters (code points), as the editor does.
  function textLength(text) {
    return Array.from(text).length;
  }

  /*
   * Upgrade older project files to the current shape. Version 1 files had
   * no positions, no notch and no separate green intensity. Version 2 files
   * had no editable filter colours. Up to version 14 a project had a fifth
   * filter (orange, then yellow; its id stayed `orange`) and a fifth
   * position in the centre of the sheet. Up to version 15 a project was a
   * single image, stored flat.
   */
  const REMOVED_FILTER = 'orange';
  const REMOVED_POSITION = 'centre';
  // The five positions of those versions, in the order version 1 files,
  // which stored no positions, assigned them to their messages.
  const FORMER_POSITIONS = Object.freeze(['haut-gauche', 'haut-droite', REMOVED_POSITION, 'bas-gauche', 'bas-droite']);
  // Defaults of project versions 2 and 3.
  const PREVIOUS_GREEN_INTENSITY = 85;
  const PREVIOUS_BLUE = '#0169f1';
  // Default green filter colour of project versions 3 to 6.
  const PREVIOUS_GREEN = '#01d0a5';
  // Defaults of project versions 8 and 9, where they differ from today's.
  const V9 = Object.freeze({
    intensity: Object.freeze({ bleu: 115 }),
    camouflage: Object.freeze({ vert: 60, bleu: 100 }),
    blueInk: '#f8cb00',
  });
  // Defaults of project version 10, where they differ from today's.
  const V10 = Object.freeze({
    contrast: 60,
    intensity: Object.freeze({ vert: 100, bleu: 110 }),
    camouflage: Object.freeze({ vert: 100, bleu: 150 }),
  });

  /*
   * A default filter colour changed: a project that still uses the previous
   * default follows it, together with the suggested ink of its messages.
   * A colour or an ink the organiser chose is kept.
   */
  function followDefaultColor(data, filterId, previous) {
    const colors = data.filterColors;
    if (!isPlainObject(colors) || colors[filterId] !== previous) return;
    const previousInk = Chroma.FilterModel.derive(previous).ink;
    colors[filterId] = C.FILTER_BY_ID[filterId].color;
    const ink = Chroma.FilterModel.derive(colors[filterId]).ink;
    if (!Array.isArray(data.messages)) return;
    data.messages.forEach((message) => {
      if (isPlainObject(message) && message.filter === filterId && message.color === previousInk) message.color = ink;
    });
  }

  /*
   * Version 15: four filters, four messages, four positions. One message
   * leaves: the one of the removed filter (the one in the centre if several
   * used it) or, when no message used it, the one in the centre. A message
   * left in the centre takes the position this frees; a message left on the
   * removed filter takes a filter no other message uses, with its suggested
   * ink. `notes` receives what changed, for the organiser.
   */
  function removeFifthFilter(data, notes) {
    ['filterColors', 'intensity', 'camouflage'].forEach((key) => {
      if (isPlainObject(data[key])) delete data[key][REMOVED_FILTER];
    });
    const messages = data.messages;
    if (!Array.isArray(messages) || messages.length !== FORMER_POSITIONS.length || !messages.every(isPlainObject)) return;
    const stranded = messages.filter((m) => m.filter === REMOVED_FILTER);
    const removed = stranded.find((m) => m.position === REMOVED_POSITION) || stranded[0] ||
      messages.find((m) => m.position === REMOVED_POSITION);
    if (!removed) return;

    notes.push('Le filtre jaune (auparavant orange) et l’emplacement central n’existent plus : ' +
      'un projet compte désormais quatre filtres, quatre messages et quatre emplacements.');
    const text = typeof removed.text === 'string' ? removed.text.trim() : '';
    const former = 'L’ancien message ' + (messages.indexOf(removed) + 1);
    notes.push(text ? former + ' a été retiré. Son texte : « ' + text + ' »' : former + ', qui était vide, a été retiré.');

    data.messages = messages.filter((m) => m !== removed);
    data.messages.forEach((message, index) => {
      const label = 'Le message ' + (index + 1);
      if (message.position === REMOVED_POSITION) {
        message.position = removed.position;
        const region = C.REGION_BY_ID[message.position];
        if (region) notes.push(label + ', qui était au centre, occupe maintenant l’emplacement « ' + region.label + ' ».');
      }
      if (message.filter === REMOVED_FILTER) {
        const free = C.FILTERS.find((f) => !data.messages.some((m) => m.filter === f.id)) || C.FILTERS[0];
        message.filter = free.id;
        message.color = Chroma.FilterModel.get(data, free.id).ink;
        notes.push(label + ', qui utilisait le filtre jaune, utilise maintenant le filtre ' + free.label.toLowerCase() + '.');
      }
    });
  }

  function migrate(raw, notes) {
    const data = clone(raw);
    if (data.version === 1) {
      if (data.notch === undefined) data.notch = C.NOTCH.default;
      if (data.greenIntensity === undefined) data.greenIntensity = PREVIOUS_GREEN_INTENSITY;
      if (data.density === undefined) data.density = C.DEFAULT_DENSITY;
      if (data.reference === undefined) data.reference = '';
      if (Array.isArray(data.messages)) {
        data.messages.forEach((message, index) => {
          if (!isPlainObject(message)) return;
          if (message.position === undefined && FORMER_POSITIONS[index]) {
            message.position = FORMER_POSITIONS[index];
          }
          if (message.color === undefined && C.FILTER_BY_ID[message.filter]) {
            message.color = Chroma.FilterModel.derive(C.FILTER_BY_ID[message.filter].color).ink;
          }
        });
      }
      data.version = 2;
    }
    if (data.version === 2) {
      if (data.filterColors === undefined) data.filterColors = defaultFilterColors();
      data.version = 3;
    }
    if (data.version === 3) {
      // One intensity per filter replaces the green-only setting. A green
      // value the organiser changed is kept; the old default follows the new one.
      if (data.intensity === undefined) {
        // Defaults of that time: the later steps move them along.
        data.intensity = Object.assign({}, C.DEFAULT_INTENSITY, V9.intensity);
        if (data.greenIntensity !== PREVIOUS_GREEN_INTENSITY) data.intensity.vert = data.greenIntensity;
      }
      delete data.greenIntensity;
      // The default blue filter colour changed: projects that still use the
      // previous default follow it, with the suggested ink of their messages.
      followDefaultColor(data, 'bleu', PREVIOUS_BLUE);
      data.version = 4;
    }
    if (data.version === 4) {
      if (data.camouflage === undefined) {
        data.camouflage = Object.assign({}, C.DEFAULT_CAMOUFLAGE, V9.camouflage);
      }
      data.version = 5;
    }
    // Versions 5, 7 and 11 to 13 only changed defaults of the fifth filter,
    // which version 15 removes; version 8 changed nothing by itself.
    if (data.version === 5) data.version = 6;
    if (data.version === 6) {
      // The default green filter changed from a turquoise to a true green.
      followDefaultColor(data, 'vert', PREVIOUS_GREEN);
      data.version = 7;
    }
    if (data.version === 7) data.version = 8;
    if (data.version === 8) data.version = 9;
    if (data.version === 9) {
      // The default layout changed: the green message moved to the upper
      // right and the one of the fifth filter took its place in the centre.
      // A project still on the previous layout for these two filters follows.
      const messages = Array.isArray(data.messages) ? data.messages.filter(isPlainObject) : [];
      const fifth = messages.filter((m) => m.filter === REMOVED_FILTER && m.position === 'haut-droite');
      const green = messages.filter((m) => m.filter === 'vert' && m.position === REMOVED_POSITION);
      if (fifth.length === 1 && green.length === 1) {
        fifth[0].position = REMOVED_POSITION;
        green[0].position = 'haut-droite';
      }
      // The messages are hidden better: sliders still at the previous
      // defaults follow the new ones, values the organiser chose are kept.
      ['intensity', 'camouflage'].forEach((key) => {
        if (!isPlainObject(data[key])) return;
        Object.keys(V9[key]).forEach((id) => {
          if (data[key][id] === V9[key][id]) data[key][id] = V10[key][id];
        });
      });
      // The suggested ink of the default blue filter changed.
      const blue = C.FILTER_BY_ID.bleu.color;
      if (isPlainObject(data.filterColors) && data.filterColors.bleu === blue) {
        const ink = Chroma.FilterModel.derive(blue).ink;
        messages.forEach((m) => {
          if (m.filter === 'bleu' && m.color === V9.blueInk) m.color = ink;
        });
      }
      data.version = 10;
    }
    if (data.version === 10) {
      // New default settings (lower global contrast, standard camouflage
      // everywhere, stronger green message): values still at the previous
      // defaults follow them, values the organiser chose are kept.
      if (data.contrast === V10.contrast) data.contrast = C.LIMITS.contrast.default;
      [['intensity', C.DEFAULT_INTENSITY], ['camouflage', C.DEFAULT_CAMOUFLAGE]].forEach(([key, defaults]) => {
        if (!isPlainObject(data[key])) return;
        Object.keys(V10[key]).forEach((id) => {
          if (data[key][id] === V10[key][id]) data[key][id] = defaults[id];
        });
      });
      data.version = 11;
    }
    if (data.version === 11) data.version = 12;
    if (data.version === 12) data.version = 13;
    if (data.version === 13) data.version = 14;
    if (data.version === 14) {
      removeFifthFilter(data, notes);
      data.version = 15;
    }
    if (data.version === 15) {
      // A project can hold several images: the single one moves into the list.
      data.images = [{ title: data.title, reference: data.reference, seed: data.seed, messages: data.messages }];
      ['title', 'reference', 'seed', 'messages'].forEach((key) => { delete data[key]; });
      data.version = 16;
    }
    if (data.version === 16) {
      // The back of a card can carry a secret number: none yet.
      if (Array.isArray(data.images)) {
        data.images.forEach((image) => {
          if (isPlainObject(image) && image.secret === undefined) image.secret = '';
        });
      }
      if (data.verso === undefined) data.verso = defaultVerso();
      data.version = 17;
    }
    if (data.version === 17) {
      // The digits of the back became part of the curves, with their own weight.
      if (isPlainObject(data.verso) && data.verso.visibility === undefined) {
        data.verso.visibility = C.LIMITS.visibility.default;
      }
      data.version = 18;
    }
    if (data.version === 18) {
      // The back now carries a single digit, drawn larger among rolling
      // curves: a longer number keeps its first digit, and the former
      // default weight follows the new one.
      if (Array.isArray(data.images)) {
        data.images.forEach((image, index) => {
          if (!isPlainObject(image) || typeof image.secret !== 'string' || !/^[0-9]{2}$/.test(image.secret)) return;
          notes.push((data.images.length > 1 ? 'Image ' + (index + 1) + ' : le' : 'Le') + ' nombre secret « ' + image.secret +
            ' » est réduit à son premier chiffre, « ' + image.secret[0] + ' » : le verso ne porte plus qu’un seul chiffre.');
          image.secret = image.secret[0];
        });
      }
      if (isPlainObject(data.verso) && data.verso.visibility === 25) data.verso.visibility = C.LIMITS.visibility.default;
      data.version = 19;
    }
    if (data.version === 19) {
      // The digit is now made of curves that cross, without any heavier
      // stroke, among more curves: the former defaults follow the new ones.
      // A 0 cannot be told from two curves that cross twice: it is dropped.
      if (Array.isArray(data.images)) {
        data.images.forEach((image, index) => {
          if (!isPlainObject(image) || image.secret !== '0') return;
          notes.push((data.images.length > 1 ? 'Image ' + (index + 1) + ' : le' : 'Le') +
            ' chiffre secret « 0 » a été retiré : le verso porte désormais un chiffre de 1 à 9.');
          image.secret = '';
        });
      }
      if (isPlainObject(data.verso)) {
        if (data.verso.visibility === 40) data.verso.visibility = C.LIMITS.visibility.default;
        if (data.verso.curves === 36) data.verso.curves = C.LIMITS.curves.default;
        // Larger digits: eight fake ones at most, one for each other digit.
        if (data.verso.decoys > C.LIMITS.decoys.max) data.verso.decoys = C.LIMITS.decoys.max;
      }
      data.version = 20;
    }
    if (data.version === 20) {
      // The back can be drawn in a colour and carry its own reference:
      // black and none, as before.
      if (Array.isArray(data.images)) {
        data.images.forEach((image) => {
          if (!isPlainObject(image)) return;
          if (image.versoColor === undefined) image.versoColor = C.DEFAULT_VERSO_COLOR;
          if (image.versoReference === undefined) image.versoReference = '';
        });
      }
      data.version = 21;
    }
    return data;
  }

  function checkNumber(value, range, label, errors, integer) {
    if (typeof value !== 'number' || !Number.isFinite(value) || (integer && !Number.isInteger(value))) {
      errors.push(label + ' : valeur numérique invalide.');
      return false;
    }
    if (value < range.min || value > range.max) {
      errors.push(label + ' : la valeur doit être comprise entre ' + range.min + ' et ' + range.max + '.');
      return false;
    }
    return true;
  }

  // Checks of one image; `prefix` names it when the project has several.
  function checkImage(image, prefix, errors) {
    if (!isPlainObject(image)) {
      errors.push(prefix + 'Données de l’image invalides.');
      return;
    }
    if (typeof image.title !== 'string' || textLength(image.title) > C.LIMITS.titleMax) {
      errors.push(prefix + 'Titre : texte invalide ou supérieur à ' + C.LIMITS.titleMax + ' caractères.');
    }
    if (typeof image.reference !== 'string' || textLength(image.reference) > C.LIMITS.referenceMax) {
      errors.push(prefix + 'Référence : texte invalide ou supérieur à ' + C.LIMITS.referenceMax + ' caractères.');
    }
    checkNumber(image.seed, C.LIMITS.seed, prefix + 'Graine', errors, true);
    if (typeof image.secret !== 'string' || !SECRET.test(image.secret)) {
      errors.push(prefix + 'Chiffre secret : un seul chiffre, de 1 à 9, ou rien.');
    }
    if (typeof image.versoColor !== 'string' || !C.VERSO_COLOR_BY_ID[image.versoColor]) {
      errors.push(prefix + 'Couleur du verso inconnue.');
    }
    if (!isVersoReference(image.versoReference)) {
      errors.push(prefix + 'Référence du verso : une lettre, un tiret et deux chiffres (par exemple A-01), ou rien.');
    }
    if (!Array.isArray(image.messages) || image.messages.length !== C.REGIONS.length) {
      errors.push(prefix + 'L’image doit contenir exactement ' + C.REGIONS.length + ' messages.');
      return;
    }
    const usedPositions = Object.create(null);
    image.messages.forEach((message, index) => {
      const label = prefix + 'Message ' + (index + 1);
      if (!isPlainObject(message)) {
        errors.push(label + ' : données invalides.');
        return;
      }
      if (typeof message.text !== 'string') {
        errors.push(label + ' : texte invalide.');
      } else if (textLength(message.text) > C.LIMITS.textMax) {
        errors.push(label + ' : le texte dépasse ' + C.LIMITS.textMax + ' caractères.');
      }
      if (!C.FILTER_BY_ID[message.filter]) {
        errors.push(label + ' : filtre inconnu.');
      }
      if (typeof message.color !== 'string' || !HEX_COLOR.test(message.color)) {
        errors.push(label + ' : couleur d’encodage invalide.');
      }
      if (!C.REGION_BY_ID[message.position]) {
        errors.push(label + ' : emplacement inconnu.');
      } else if (usedPositions[message.position]) {
        errors.push(label + ' : emplacement déjà utilisé par un autre message.');
      } else {
        usedPositions[message.position] = true;
      }
    });
  }

  /*
   * Strict validation. Returns { ok, project, errors, notes }. Nothing is
   * silently repaired or truncated: an invalid file is rejected with
   * explanations, and `notes` tells the organiser what the upgrade of an
   * older file removed or moved.
   */
  function validate(raw) {
    const errors = [];
    if (!isPlainObject(raw)) {
      return { ok: false, project: null, errors: ['Le fichier ne contient pas un projet Chroma.'] };
    }
    if (raw.app !== C.APP_ID) {
      return { ok: false, project: null, errors: ['Ce fichier n’est pas un projet Chroma — Atelier d’indices.'] };
    }
    if (!Number.isInteger(raw.version) || raw.version < 1) {
      return { ok: false, project: null, errors: ['Version de projet absente ou invalide.'] };
    }
    if (raw.version > C.PROJECT_VERSION) {
      return {
        ok: false,
        project: null,
        errors: ['Ce projet provient d’une version plus récente de Chroma (version ' + raw.version + ').'],
      };
    }

    const notes = [];
    const data = migrate(raw, notes);

    checkNumber(data.contrast, C.LIMITS.contrast, 'Contraste', errors, false);
    if (!isPlainObject(data.intensity)) {
      errors.push('Intensités des messages manquantes ou invalides.');
    } else {
      C.FILTERS.forEach((filter) => {
        checkNumber(data.intensity[filter.id], C.LIMITS.intensity, 'Intensité du filtre ' + filter.label.toLowerCase(), errors, false);
      });
    }
    if (!isPlainObject(data.camouflage)) {
      errors.push('Réglages de camouflage par filtre manquants ou invalides.');
    } else {
      C.FILTERS.forEach((filter) => {
        checkNumber(data.camouflage[filter.id], C.LIMITS.camouflage, 'Camouflage du filtre ' + filter.label.toLowerCase(), errors, false);
      });
    }
    checkNumber(data.notch, C.NOTCH, 'Encoche', errors, false);
    if (!isPlainObject(data.verso)) {
      errors.push('Réglages du verso manquants ou invalides.');
    } else {
      checkNumber(data.verso.decoys, C.LIMITS.decoys, 'Faux chiffres du verso', errors, true);
      checkNumber(data.verso.curves, C.LIMITS.curves, 'Courbes aléatoires du verso', errors, true);
      checkNumber(data.verso.visibility, C.LIMITS.visibility, 'Visibilité des chiffres du verso', errors, true);
    }
    if (!C.DENSITY_BY_ID[data.density]) {
      errors.push('Densité de camouflage inconnue.');
    }

    if (!isPlainObject(data.filterColors)) {
      errors.push('Couleurs des filtres absentes ou invalides.');
    } else {
      C.FILTERS.forEach((filter) => {
        const color = data.filterColors[filter.id];
        if (typeof color !== 'string' || !HEX_COLOR.test(color)) {
          errors.push('Filtre ' + filter.label.toLowerCase() + ' : couleur invalide.');
        }
      });
    }

    const maxImages = C.LIMITS.imagesMax;
    if (!Array.isArray(data.images) || data.images.length < 1 || data.images.length > maxImages) {
      errors.push('Le projet doit contenir de 1 à ' + maxImages + ' images.');
    } else {
      data.images.forEach((image, index) => {
        checkImage(image, data.images.length > 1 ? 'Image ' + (index + 1) + ' — ' : '', errors);
      });
    }

    if (errors.length) return { ok: false, project: null, errors };

    // Rebuild from known fields only, so stray properties are not kept.
    const project = {
      app: C.APP_ID,
      version: C.PROJECT_VERSION,
      density: data.density,
      contrast: data.contrast,
      intensity: {},
      camouflage: {},
      notch: data.notch,
      filterColors: {},
      verso: { decoys: data.verso.decoys, curves: data.verso.curves, visibility: data.verso.visibility },
      images: data.images.map((image) => ({
        title: image.title,
        reference: image.reference,
        seed: image.seed,
        secret: image.secret,
        versoColor: image.versoColor,
        versoReference: image.versoReference,
        messages: image.messages.map((message) => ({
          text: message.text,
          filter: message.filter,
          color: message.color.toLowerCase(),
          position: message.position,
        })),
      })),
    };
    C.FILTERS.forEach((filter) => {
      project.filterColors[filter.id] = data.filterColors[filter.id].toLowerCase();
      project.intensity[filter.id] = data.intensity[filter.id];
      project.camouflage[filter.id] = data.camouflage[filter.id];
    });
    return { ok: true, project, errors: [], notes };
  }

  // Parse and validate the text of a JSON project file.
  function parse(jsonText) {
    let raw;
    try {
      raw = JSON.parse(jsonText);
    } catch (err) {
      return { ok: false, project: null, errors: ['Le fichier n’est pas un JSON valide.'] };
    }
    return validate(raw);
  }

  function serialize(project) {
    return JSON.stringify(project, null, 2);
  }

  /*
   * Move a message of an image to a position. The message that occupied it
   * takes the old position, so the positions always stay a permutation.
   */
  function swapPosition(image, messageIndex, positionId) {
    const message = image.messages[messageIndex];
    if (!message || !C.REGION_BY_ID[positionId] || message.position === positionId) return false;
    const other = image.messages.find((m) => m.position === positionId);
    if (other) other.position = message.position;
    message.position = positionId;
    return true;
  }

  // The notch triangle must never reach a message region.
  function notchClearsRegions(notch) {
    const limit = C.PAGE.height - notch;
    return C.REGIONS.every((region) => {
      // Region corner closest to the cut is its bottom-left corner.
      const x = region.x;
      const y = region.y + region.h;
      return y - x < limit;
    });
  }

  /* ---- Local persistence (may be unavailable: private mode, quotas…) ---- */

  function load() {
    let text;
    try {
      text = global.localStorage.getItem(C.STORAGE_KEY);
    } catch (err) {
      return { status: 'unavailable', project: null };
    }
    if (text === null) return { status: 'empty', project: null };
    const result = parse(text);
    if (!result.ok) return { status: 'corrupt', project: null, errors: result.errors };
    return { status: 'ok', project: result.project, notes: result.notes };
  }

  function save(project) {
    try {
      global.localStorage.setItem(C.STORAGE_KEY, JSON.stringify(project));
      return true;
    } catch (err) {
      return false;
    }
  }

  // Which image the organiser was editing: restored on the next visit.
  const SELECTION_KEY = C.STORAGE_KEY + '.image';

  function loadSelection() {
    try {
      const index = Number(global.localStorage.getItem(SELECTION_KEY));
      return Number.isInteger(index) && index >= 0 ? index : 0;
    } catch (err) {
      return 0;
    }
  }

  function saveSelection(index) {
    try {
      global.localStorage.setItem(SELECTION_KEY, String(index));
    } catch (err) {
      // Not essential: the first image is shown next time.
    }
  }

  Chroma.Project = Object.freeze({
    createDefault,
    createImage,
    typedVersoReference,
    isVersoReference,
    flatten,
    clone,
    validate,
    parse,
    serialize,
    swapPosition,
    notchClearsRegions,
    textLength,
    load,
    save,
    loadSelection,
    saveSelection,
  });
})(window);
