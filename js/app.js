/*
 * Application glue: editor form, preview, autosave, import/export, print.
 *
 * A project holds up to four images, shown as tabs. The form edits the
 * image of the selected tab and the settings shared by all of them.
 *
 * Rendering is split in two stages so the interface stays responsive:
 *   1. the sheet artwork (encoded image, calibration sheet or organiser
 *      solution) is rendered once per change and cached, per image and mode;
 *   2. the preview filter is applied to a copy of those cached pixels, so
 *      switching filters never recomputes the artwork.
 * Editing guides are a DOM overlay and exports always use the unfiltered
 * sheet pixels: neither guides nor simulated filters can reach an export.
 */
(function (global) {
  'use strict';

  const Chroma = global.Chroma;
  const C = Chroma.Config;
  const Project = Chroma.Project;
  const Encoder = Chroma.Encoder;
  const FilterModel = Chroma.FilterModel;
  const Exporters = Chroma.Exporters;

  const MODES = Object.freeze({
    encoded: {
      label: 'Image codée',
      slug: 'image-codee',
      note: 'Image destinée aux joueurs : les quatre messages sont cachés dans une seule image continue.',
    },
    solution: {
      label: 'Corrigé MJ',
      slug: 'corrige-mj',
      note: 'Réservé à l’organisation — les messages sont en clair. Ne distribuez pas ce document aux joueurs.',
    },
    calibration: {
      label: 'Test filtres',
      slug: 'test-filtres',
      note: 'Feuille d’essai : même codage, mêmes réglages et mêmes emplacements, avec des phrases témoins à la place de vos secrets.',
    },
    verso: {
      label: 'Verso',
      slug: 'verso',
      note: 'Dos de la carte : le chiffre secret est formé par des courbes qui se croisent, parmi de faux chiffres et des boucles tracés de la même façon. Seule la fenêtre au dos du lecteur l’isole.',
    },
  });

  // Modes drawn in plain ink: no filter simulation, and quick to render.
  const isPlain = (mode) => mode === 'solution' || mode === 'verso';
  // Print layouts that put four cards on one A4 sheet.
  const isSheet = (layout) => layout === 'a4x4';
  // What the players get: the coded image and its back. Only they have two sides.
  const isPlayers = (mode) => mode === 'encoded' || mode === 'verso';

  const $ = (id) => document.getElementById(id);

  let project = null;
  let storageOk = true;
  // `image` is the index of the image (tab) being edited and previewed.
  const ui = { mode: 'encoded', filter: 'none', guides: false, enhance: false, printLayout: 'a4x4', printDuplex: true, image: 0 };

  // Rendered sheets, one slot per image and mode: { key, pixels }, where the
  // key is the content the sheet was rendered from. Beyond SHEET_SLOTS the
  // least recently used slot is dropped: the tabs of a project stay quick to
  // switch and to print without every mode of every image kept in memory.
  const SHEET_SLOTS = 6;
  const sheetCache = new Map();
  let displayed = null; // sheet shown in the preview
  let displayBuffer = null;
  let renderTimer = 0;
  let saveTimer = 0;
  const editors = [];
  const filterEditors = Object.create(null);
  // Elements showing a filter colour, refreshed when the organiser edits it.
  const swatchDots = [];

  /* ------------------------------------------------------------------ */
  /* Small UI helpers                                                    */
  /* ------------------------------------------------------------------ */

  let toastTimer = 0;

  function toast(message) {
    const el = $('toast');
    el.textContent = message;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.hidden = true; }, 4200);
  }

  /*
   * Modal dialog. `options.items` shows a list (e.g. validation errors);
   * `options.confirmLabel` = null hides the confirm button.
   * Resolves to true when confirmed.
   */
  function openDialog(options) {
    const dialog = $('dialog');
    $('dialog-title').textContent = options.title;
    const body = $('dialog-body');
    body.textContent = '';
    if (options.text) {
      const p = document.createElement('p');
      p.textContent = options.text;
      body.appendChild(p);
    }
    if (options.items && options.items.length) {
      const list = document.createElement('ul');
      options.items.forEach((item) => {
        const li = document.createElement('li');
        li.textContent = item;
        list.appendChild(li);
      });
      body.appendChild(list);
    }
    const ok = $('dialog-ok');
    const cancel = $('dialog-cancel');
    ok.hidden = options.confirmLabel === null;
    ok.textContent = options.confirmLabel || 'Confirmer';
    cancel.textContent = options.cancelLabel || 'Annuler';

    if (typeof dialog.showModal !== 'function') {
      // Very old browsers: fall back to native prompts.
      const message = [options.title, options.text || ''].concat(options.items || []).join('\n');
      if (options.confirmLabel === null) {
        global.alert(message);
        return Promise.resolve(false);
      }
      return Promise.resolve(global.confirm(message));
    }
    return new Promise((resolve) => {
      dialog.returnValue = 'cancel';
      dialog.addEventListener('close', function onClose() {
        dialog.removeEventListener('close', onClose);
        resolve(dialog.returnValue === 'ok');
      });
      dialog.showModal();
      (ok.hidden ? cancel : ok).focus();
    });
  }

  function formatNumber(value) {
    return String(Math.round(value * 10) / 10).replace('.', ',');
  }

  /* ------------------------------------------------------------------ */
  /* Persistence                                                         */
  /* ------------------------------------------------------------------ */

  function updateStorageStatus() {
    const el = $('storage-status');
    el.classList.toggle('is-error', !storageOk);
    el.textContent = storageOk
      ? 'Projet enregistré automatiquement dans ce navigateur.'
      : 'Enregistrement local indisponible : exportez votre projet en JSON pour le conserver.';
  }

  function saveNow() {
    clearTimeout(saveTimer);
    const ok = Project.save(project);
    if (ok !== storageOk) {
      storageOk = ok;
      updateStorageStatus();
    }
  }

  function scheduleSave() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(saveNow, 350);
  }

  /* ------------------------------------------------------------------ */
  /* Rendering                                                           */
  /* ------------------------------------------------------------------ */

  // The image being edited.
  function currentImage() {
    return project.images[ui.image];
  }

  // An image (the edited one by default) with the shared settings, as the
  // renderers take it.
  function flat(index) {
    return Project.flatten(project, index === undefined ? ui.image : index);
  }

  function renderSheet(mode, dpi, index) {
    if (mode === 'solution') return Chroma.Solution.render(flat(index), { dpi });
    if (mode === 'verso') return Chroma.Verso.render(flat(index), { dpi });
    return Encoder.render(flat(index), { dpi, calibration: mode === 'calibration' });
  }

  function sheetSlot(mode, index) {
    return (index === undefined ? ui.image : index) + '|' + mode;
  }

  // The cached sheet of an image, if it is still up to date.
  function cachedSheet(mode, index) {
    const entry = sheetCache.get(sheetSlot(mode, index));
    return entry && entry.key === JSON.stringify(flat(index)) ? entry : null;
  }

  // Base-resolution sheet of an image for a mode, rendered when needed.
  function getSheet(mode, index) {
    const slot = sheetSlot(mode, index);
    let entry = cachedSheet(mode, index);
    if (!entry) {
      const result = renderSheet(mode, C.BASE_DPI, index);
      entry = {
        key: JSON.stringify(flat(index)),
        pixels: result.canvas.getContext('2d').getImageData(0, 0, result.width, result.height),
      };
    }
    // Most recently used last.
    sheetCache.delete(slot);
    sheetCache.set(slot, entry);
    while (sheetCache.size > SHEET_SLOTS) sheetCache.delete(sheetCache.keys().next().value);
    return entry;
  }

  function showBusy(text) {
    const el = $('busy');
    el.textContent = text;
    el.hidden = false;
  }

  // Stage 2: copy the cached pixels to the screen, with the preview filter.
  function drawDisplay() {
    const entry = displayed;
    if (!entry) return;
    const canvas = $('preview-canvas');
    const src = entry.pixels;
    if (canvas.width !== src.width || canvas.height !== src.height) {
      canvas.width = src.width;
      canvas.height = src.height;
    }
    const ctx = canvas.getContext('2d');
    const filtered = !isPlain(ui.mode) && ui.filter !== 'none';
    if (!filtered) {
      ctx.putImageData(src, 0, 0);
      return;
    }
    if (!displayBuffer || displayBuffer.width !== src.width || displayBuffer.height !== src.height) {
      displayBuffer = new ImageData(src.width, src.height);
    }
    Chroma.Filters.simulate(src.data, displayBuffer.data, FilterModel.get(project, ui.filter).transmission);
    if (ui.enhance) Chroma.Filters.enhance(displayBuffer.data);
    ctx.putImageData(displayBuffer, 0, 0);
  }

  function renderNow() {
    renderTimer = 0;
    try {
      displayed = getSheet(ui.mode);
      drawDisplay();
    } catch (err) {
      console.error(err);
      toast('Le rendu de l’image a échoué. Rechargez la page ou réduisez la résolution.');
    }
    $('busy').hidden = true;
  }

  /*
   * Re-render after `delay` ms. When the seed-dependent camouflage layers
   * must be rebuilt (a second or two), show a busy note first.
   */
  function scheduleRender(delay) {
    clearTimeout(renderTimer);
    renderTimer = setTimeout(() => {
      const heavy = !isPlain(ui.mode) && !cachedSheet(ui.mode) && !Encoder.hasLayers(flat());
      if (heavy) {
        showBusy('Calcul du camouflage…');
        // Let the browser paint the busy note before the heavy work.
        requestAnimationFrame(() => setTimeout(renderNow, 0));
      } else {
        renderNow();
      }
    }, delay);
  }

  // Editing guides, preview only: the message locations, or on the back of
  // the card what the opening of the reader leaves visible.
  function updateGuides() {
    const svg = $('guides');
    const verso = ui.mode === 'verso';
    $('guides-label').textContent = verso
      ? 'Afficher la fenêtre du lecteur — aperçu uniquement'
      : 'Afficher les emplacements — aperçu uniquement';
    // SVG elements have no `hidden` property: toggle the attribute.
    svg.toggleAttribute('hidden', !ui.guides);
    if (!ui.guides) return;
    if (verso) {
      const opening = Chroma.Verso.holePathData();
      svg.innerHTML = '<path class="hole-shade" fill-rule="evenodd" d="' +
        Chroma.Sheet.outlinePathData(project.notch, true) + opening + '"/>' +
        '<path class="hole-edge" d="' + opening + '"/>';
      return;
    }
    const parts = currentImage().messages.map((message, index) => {
      const r = C.REGION_BY_ID[message.position];
      return '<rect x="' + r.x + '" y="' + r.y + '" width="' + r.w + '" height="' + r.h + '" rx="1"/>' +
        '<circle cx="' + (r.x + 3) + '" cy="' + (r.y + 3) + '" r="2.3"/>' +
        '<text x="' + (r.x + 3) + '" y="' + (r.y + 4.1) + '">' + (index + 1) + '</text>';
    });
    svg.innerHTML = parts.join('');
  }

  /* ------------------------------------------------------------------ */
  /* Notes and warnings                                                  */
  /* ------------------------------------------------------------------ */

  function updateMessageNotes() {
    const layouts = Chroma.Layout.layoutProject(flat(), false);
    layouts.forEach((layout, index) => {
      const editor = editors[index];
      const message = layout.message;
      const filter = C.FILTER_BY_ID[message.filter];
      const model = FilterModel.get(project, message.filter);
      const notes = [];
      if (layout.fit.empty) {
        notes.push({ level: 'info', text: 'Message vide : rien ne sera caché à cet emplacement.' });
      }
      if (layout.fit.overflow) {
        notes.push({ level: 'warn', text: 'Le texte ne tient pas dans son emplacement : raccourcissez-le.' });
      } else if (layout.fit.tooSmall) {
        notes.push({
          level: 'warn',
          text: 'Texte long : corps réduit à ' + formatNumber(layout.fit.fontSize) + ' mm (≈ ' +
            formatNumber(layout.fit.fontSize * 2.835) + ' pt). Il sera difficile à lire une fois imprimé ; raccourcissez le message.',
        });
      }
      if (layout.fit.breaksMerged) {
        notes.push({ level: 'info', text: 'Trop de retours à la ligne : ils sont remplacés par des espaces pour que tout le texte tienne.' });
      }
      // Compared with the suggested ink, which is the best this filter allows.
      if (Encoder.inkVisibility(message.color, model) < 0.6 * Encoder.inkVisibility(model.ink, model)) {
        notes.push({
          level: 'warn',
          text: 'Cette couleur restera peu visible à travers le filtre ' + filter.label.toLowerCase() +
            '. Utilisez « Couleur conseillée ».',
        });
      }
      const twin = currentImage().messages.findIndex((other, i) => i !== index && other.filter === message.filter);
      if (twin !== -1) {
        notes.push({ level: 'info', text: 'Même filtre que le message ' + (twin + 1) + ' : les deux apparaîtront ensemble.' });
      }
      editor.notes.textContent = '';
      notes.forEach((note) => {
        const li = document.createElement('li');
        li.className = 'note-' + note.level;
        li.textContent = note.text;
        editor.notes.appendChild(li);
      });
    });
  }

  function updateGlobalWarnings() {
    const list = $('warnings');
    list.textContent = '';
    const items = [];
    if (!Project.notchClearsRegions(project.notch)) {
      items.push('La coupe du coin touche un emplacement de message : réduisez sa taille.');
    }
    if (!storageOk) {
      items.push('Enregistrement local indisponible : pensez à exporter le projet en JSON.');
    }
    if (project.images.length > 1) {
      project.images.forEach((image, index) => {
        if (image.messages.every((message) => !message.text.trim())) {
          items.push('Image ' + (index + 1) + ' : aucun message saisi. Elle serait imprimée sans indice caché.');
        }
      });
    }
    items.forEach((text) => {
      const li = document.createElement('li');
      li.textContent = text;
      list.appendChild(li);
    });
  }

  /* ------------------------------------------------------------------ */
  /* Mode, filter and print controls                                     */
  /* ------------------------------------------------------------------ */

  function effectivePrintLayout() {
    // The 4-up sheets are for what the players get: images and their backs.
    if (isSheet(ui.printLayout) && !isPlayers(ui.mode)) return 'a4x1';
    return ui.printLayout;
  }

  // Front and back together: two pages.
  function printsBothSides() {
    return ui.printDuplex && isPlayers(ui.mode);
  }

  function updateModeUi() {
    const mode = MODES[ui.mode];
    document.querySelectorAll('.tab').forEach((tab) => {
      const selected = tab.dataset.mode === ui.mode;
      tab.setAttribute('aria-selected', String(selected));
      tab.tabIndex = selected ? 0 : -1;
    });
    $('stage').setAttribute('aria-labelledby', 'tab-' + ui.mode);

    const note = $('mode-note');
    note.textContent = ui.mode === 'verso' && !currentImage().secret
      ? 'Dos de la carte : aucun chiffre secret n’est saisi pour cette image. Le verso ne porte que de faux chiffres et des courbes aléatoires.'
      : mode.note;
    note.classList.toggle('is-organizer', ui.mode === 'solution');

    // The filter simulation only makes sense on encoded pixels.
    const filtersOff = isPlain(ui.mode);
    $('filter-group').classList.toggle('is-disabled', filtersOff);
    document.querySelectorAll('input[name="sim-filter"]').forEach((radio) => {
      radio.disabled = filtersOff;
    });
    const enhance = $('toggle-enhance');
    enhance.disabled = filtersOff || ui.filter === 'none';
    enhance.checked = ui.enhance && !enhance.disabled;

    const simNote = $('sim-note');
    if (filtersOff) {
      simNote.textContent = ui.mode === 'verso'
        ? 'Le verso se lit sans filtre. Les exports et l’impression ne contiennent jamais le repère de la fenêtre du lecteur.'
        : 'Le corrigé s’affiche sans simulation de filtre.';
    } else if (ui.filter === 'none') {
      simNote.textContent = 'Aperçu sans filtre. Les exports et l’impression ne contiennent jamais ni filtre simulé ni repères d’emplacement.';
    } else {
      simNote.textContent = 'Simulation d’un filtre ' + C.FILTER_BY_ID[ui.filter].label.toLowerCase() +
        ' idéal, approché d’après sa couleur et appliqué aux pixels réels de l’image codée. Un filtre, une imprimante et un papier réels donneront un autre résultat : faites un test imprimé.' +
        (ui.enhance ? ' Renfort numérique actif : ce traitement d’écran ne fait pas partie de la simulation optique.' : '');
    }

    const codes = $('calibration-codes');
    codes.hidden = ui.mode !== 'calibration';

    const count = project.images.length;
    $('export-target').textContent = mode.label + (count > 1 ? ' — image ' + (ui.image + 1) : '') +
      (ui.mode === 'solution' ? ' (organisation — texte en clair)' : ' (image aplatie)');

    const select = $('print-layout');
    const layout = effectivePrintLayout();
    const players = isPlayers(ui.mode);
    Array.from(select.options).forEach((option) => {
      option.disabled = isSheet(option.value) && !players;
    });
    select.value = layout;
    const both = printsBothSides();
    $('print-duplex').disabled = !players;
    $('print-duplex').checked = both;
    // The 2 × 2 sheet takes one image per tab and repeats them until it is full.
    const sheetContent = [
      '4 exemplaires de l’image codée',
      'les images codées 1 et 2, en 2 exemplaires chacune,',
      'les images codées 1, 2 et 3, puis une seconde fois l’image 1 pour remplir la feuille,',
      'les 4 images codées du projet, une par onglet,',
    ][count - 1];
    const one = '1 exemplaire « ' + mode.label + ' »' + (count > 1 ? ' de l’image ' + (ui.image + 1) : '');
    const card = 'l’image codée' + (count > 1 ? ' de l’image ' + (ui.image + 1) : '') + ' puis son verso';
    const turn = ' Dans la boîte d’impression, choisissez « Recto verso » avec retournement sur le bord long, à 100 %.';
    const summary = both ? {
      a4x4: 'Impression recto verso, 2 pages : ' + sheetContent + ' puis leurs versos, disposés en miroir.' + turn + ' À couper le long des deux lignes pointillées du recto.',
      a4x1: 'Impression recto verso, 2 pages : ' + card + ', centrés sur une feuille A4, avec repères de coupe au recto.' + turn,
      a6: 'Impression recto verso, 2 pages A6 (105 × 148 mm) : ' + card + '.' + turn,
    }[layout] : {
      a4x4: ui.mode === 'verso'
        ? 'Impression : les versos des mêmes images, disposés en miroir pour venir au dos de la planche des images codées. Remettez la feuille dans l’imprimante en la retournant sur son bord long, à 100 %.'
        : 'Impression : ' + sheetContent + ' sur une feuille A4, à 100 %. À couper le long des deux lignes pointillées.',
      a4x1: 'Impression : ' + one + ' centré sur une feuille A4, à 100 %, avec repères de coupe.',
      a6: 'Impression : ' + one + ' sur une page A6 (105 × 148 mm), à 100 %.',
    }[layout];
    $('print-summary').textContent = summary +
      (players ? '' : ' Les planches de 4 et le recto verso sont réservés aux images codées et à leurs versos.');
  }

  function setMode(mode) {
    if (!MODES[mode] || mode === ui.mode) return;
    ui.mode = mode;
    updateModeUi();
    updateGuides();
    scheduleRender(0);
  }

  /* ------------------------------------------------------------------ */
  /* Form <-> project                                                    */
  /* ------------------------------------------------------------------ */

  // Called after any project change made through the form.
  function projectChanged(renderDelay) {
    scheduleSave();
    updateMessageNotes();
    updateGlobalWarnings();
    updateGuides();
    scheduleRender(renderDelay);
  }

  function updateCounter(index) {
    const editor = editors[index];
    const length = Project.textLength(currentImage().messages[index].text);
    editor.counter.textContent = length + ' / ' + C.LIMITS.textMax;
    editor.counter.classList.toggle('is-full', length >= C.LIMITS.textMax);
  }

  function syncEditor(index) {
    const editor = editors[index];
    const message = currentImage().messages[index];
    const swatch = FilterModel.colorOf(project, message.filter);
    if (editor.text.value !== message.text) editor.text.value = message.text;
    editor.filter.value = message.filter;
    editor.position.value = message.position;
    editor.color.value = message.color;
    editor.badge.style.background = swatch;
    editor.badge.style.color = C.readableOn(swatch);
    editor.reset.disabled = message.color === FilterModel.get(project, message.filter).ink;
    updateCounter(index);
  }

  // Push the edited image and the shared settings into the form (startup,
  // import, new project, change of tab).
  function syncForm() {
    const image = currentImage();
    $('doc-title').value = image.title;
    $('doc-reference').value = image.reference;
    $('contrast').value = project.contrast;
    $('notch').value = project.notch;
    $('seed').value = image.seed;
    $('secret').value = image.secret;
    $('verso-color').value = image.versoColor;
    $('verso-reference').value = image.versoReference;
    updateVersoReferenceNote();
    $('verso-decoys').value = project.verso.decoys;
    $('verso-curves').value = project.verso.curves;
    $('verso-visibility').value = project.verso.visibility;
    document.querySelectorAll('input[name="density"]').forEach((radio) => {
      radio.checked = radio.value === project.density;
    });
    updateOutputs();
    editors.forEach((editor, index) => syncEditor(index));
    syncFilterColors();
    updateImageTabs();
  }

  function selectivityNote(model) {
    const percent = (v) => Math.round(v * 100) + ' %';
    const t = model.transmission;
    const ink = 'Laisse passer : rouge ' + percent(t[0]) + ', vert ' + percent(t[1]) + ', bleu ' + percent(t[2]) +
      '. Teinte conseillée : ' + FilterModel.inkName(model.ink) + '. ';
    switch (model.selectivity) {
      case 'nulle':
        return { warn: true, text: ink + 'Couleur presque neutre : ce filtre ne peut pas séparer un message de son camouflage.' };
      case 'faible':
        return { warn: true, text: ink + 'Filtre peu sélectif : message moins contrasté et moins bien caché. Réservez-lui l’indice le moins sensible.' };
      case 'moyenne':
        return { warn: false, text: ink + 'Sélectivité moyenne : un reste de camouflage accompagne le message.' };
      default:
        return { warn: false, text: ink + 'Bonne sélectivité.' };
    }
  }

  // Upper end of the camouflage slider: only a filter that can use a
  // reinforced camouflage goes beyond the standard amount.
  function camouflageMax(model) {
    const x = model.exchange;
    return x && x.maxDepth - x.depth > 0.02 ? C.LIMITS.camouflage.max : C.LIMITS.camouflage.standard;
  }

  // Keep each camouflage setting inside the range its filter can use.
  function clampCamouflage() {
    C.FILTERS.forEach((filter) => {
      const max = camouflageMax(FilterModel.get(project, filter.id));
      if (project.camouflage[filter.id] > max) project.camouflage[filter.id] = max;
    });
  }

  // Refresh everything that shows a filter colour or depends on it.
  function syncFilterColors() {
    let custom = false;
    clampCamouflage();
    C.FILTERS.forEach((filter) => {
      if (project.intensity[filter.id] !== C.DEFAULT_INTENSITY[filter.id]) custom = true;
      if (project.camouflage[filter.id] !== C.DEFAULT_CAMOUFLAGE[filter.id]) custom = true;
      const color = FilterModel.colorOf(project, filter.id);
      const model = FilterModel.get(project, filter.id);
      const editor = filterEditors[filter.id];
      if (color !== filter.color) custom = true;
      if (!editor) return;
      editor.picker.value = color;
      editor.sliders.camouflage.input.max = camouflageMax(model);
      ['intensity', 'camouflage'].forEach((key) => {
        editor.sliders[key].input.value = project[key][filter.id];
        editor.sliders[key].out.textContent = Math.round(project[key][filter.id]) + ' %';
      });
      if (document.activeElement !== editor.hex) editor.hex.value = color.toUpperCase();
      const note = selectivityNote(model);
      editor.note.textContent = note.text;
      editor.note.classList.toggle('is-warn', note.warn);
    });
    swatchDots.forEach((entry) => {
      entry.el.style.background = FilterModel.colorOf(project, entry.id);
    });
    const reset = $('btn-filter-reset');
    if (reset) reset.disabled = !custom;
    updateHelpTable();
  }

  // "Le principe" table of the help page, for the current filter colours.
  function updateHelpTable() {
    const body = $('help-filters');
    if (!body) return;
    const labels = { bonne: 'Bonne', moyenne: 'Moyenne', faible: 'Faible', nulle: 'Nulle' };
    body.textContent = '';
    C.FILTERS.forEach((filter) => {
      const model = FilterModel.get(project, filter.id);
      const row = document.createElement('tr');
      const name = document.createElement('td');
      const dot = document.createElement('i');
      dot.className = 'dot';
      dot.style.background = model.color;
      name.append(dot, document.createTextNode(filter.label));
      const hex = document.createElement('td');
      hex.textContent = model.color.toUpperCase();
      const ink = document.createElement('td');
      const inkName = FilterModel.inkName(model.ink);
      ink.textContent = inkName.charAt(0).toUpperCase() + inkName.slice(1);
      const selectivity = document.createElement('td');
      selectivity.textContent = labels[model.selectivity];
      row.append(name, hex, ink, selectivity);
      body.appendChild(row);
    });
  }

  // Change the colour of a physical filter; in every image, messages still
  // using the suggested ink follow the new suggestion.
  function setFilterColor(filterId, color, renderDelay) {
    const next = String(color).toLowerCase();
    if (FilterModel.colorOf(project, filterId) === next) return;
    const previousInk = FilterModel.get(project, filterId).ink;
    project.filterColors[filterId] = next;
    const ink = FilterModel.get(project, filterId).ink;
    project.images.forEach((image) => {
      image.messages.forEach((message) => {
        if (message.filter === filterId && message.color === previousInk) message.color = ink;
      });
    });
    editors.forEach((_, index) => syncEditor(index));
    syncFilterColors();
    projectChanged(renderDelay);
    // The simulated filter itself changed: redraw even before the artwork.
    if (ui.filter === filterId) drawDisplay();
  }

  // Says so when the reference typed for the back is not whole yet: it is
  // then not printed.
  function updateVersoReferenceNote() {
    const typed = $('verso-reference').value;
    const note = $('verso-reference-note');
    const partial = typed !== '' && !Project.isVersoReference(typed);
    note.hidden = !partial;
    note.textContent = partial
      ? 'Référence du verso incomplète : une lettre puis deux chiffres, par exemple A-01. Elle n’est pas imprimée tant qu’elle est incomplète.'
      : '';
  }

  function updateOutputs() {
    $('contrast-out').textContent = Math.round(project.contrast) + ' %';
    $('notch-out').textContent = formatNumber(project.notch) + ' mm';
    $('verso-decoys-out').textContent = String(project.verso.decoys);
    $('verso-curves-out').textContent = String(project.verso.curves);
    $('verso-visibility-out').textContent = Math.round(project.verso.visibility) + ' %';
    updateCutInfo();
  }

  function replaceProject(next, message) {
    project = next;
    sheetCache.clear();
    ui.image = 0;
    Project.saveSelection(0);
    syncForm();
    saveNow();
    updateMessageNotes();
    updateGlobalWarnings();
    updateGuides();
    updateModeUi();
    scheduleRender(0);
    if (message) toast(message);
  }

  /* ------------------------------------------------------------------ */
  /* Images of the project (tabs)                                        */
  /* ------------------------------------------------------------------ */

  function imageLabel(index) {
    const reference = project.images[index].reference.trim();
    return 'Image ' + (index + 1) + (reference ? ' · ' + reference : '');
  }

  // Tab bar, and the labels telling which panels belong to the edited
  // image and which to all of them (shown once there are several images).
  function updateImageTabs() {
    const host = $('image-tabs');
    const count = project.images.length;
    while (host.children.length > count) host.lastElementChild.remove();
    while (host.children.length < count) {
      const tab = document.createElement('button');
      tab.type = 'button';
      tab.className = 'image-tab';
      tab.id = 'image-tab-' + host.children.length;
      tab.setAttribute('role', 'tab');
      tab.setAttribute('aria-controls', 'workspace');
      host.appendChild(tab);
    }
    Array.from(host.children).forEach((tab, index) => {
      const selected = index === ui.image;
      tab.textContent = imageLabel(index);
      tab.setAttribute('aria-selected', String(selected));
      tab.tabIndex = selected ? 0 : -1;
    });
    $('workspace').setAttribute('aria-labelledby', 'image-tab-' + ui.image);
    $('btn-image-add').disabled = count >= C.LIMITS.imagesMax;
    $('btn-image-remove').disabled = count <= 1;
    document.querySelectorAll('.scope').forEach((el) => {
      el.hidden = count <= 1;
      if (el.dataset.scope === 'image') el.textContent = 'Image ' + (ui.image + 1);
    });
  }

  // Edit and preview another image of the project.
  function showImage(index) {
    ui.image = index;
    Project.saveSelection(index);
    syncForm();
    updateMessageNotes();
    updateGlobalWarnings();
    updateGuides();
    updateModeUi();
    scheduleRender(0);
  }

  function selectImage(index) {
    if (index !== ui.image && project.images[index]) showImage(index);
  }

  function addImage() {
    if (project.images.length >= C.LIMITS.imagesMax) return;
    const model = ui.image + 1;
    project.images.push(Project.createImage(project, currentImage()));
    scheduleSave();
    showImage(project.images.length - 1);
    toast('Image ' + project.images.length + ' ajoutée. Elle reprend le titre, les filtres, les emplacements, les couleurs d’encodage et la couleur du verso de l’image ' +
      model + ' ; saisissez ses messages.');
  }

  function removeImage() {
    if (project.images.length <= 1) return;
    const index = ui.image;
    openDialog({
      title: 'Supprimer l’image ' + (index + 1) + ' ?',
      text: 'Ses messages seront perdus. Les autres images et les réglages communs ne changent pas.',
      confirmLabel: 'Supprimer',
    }).then((confirmed) => {
      if (!confirmed || project.images.length <= 1) return;
      project.images.splice(index, 1);
      // Cached sheets are numbered like the images: follow the renumbering.
      const kept = Array.from(sheetCache.entries()).filter((pair) => parseInt(pair[0], 10) !== index);
      sheetCache.clear();
      kept.forEach((pair) => {
        const number = parseInt(pair[0], 10);
        sheetCache.set((number > index ? number - 1 : number) + pair[0].slice(pair[0].indexOf('|')), pair[1]);
      });
      scheduleSave();
      showImage(Math.min(index, project.images.length - 1));
      toast('Image supprimée.' + (index < project.images.length ? ' Les images suivantes ont été renumérotées.' : ''));
    });
  }

  /* ------------------------------------------------------------------ */
  /* Building the form                                                   */
  /* ------------------------------------------------------------------ */

  function buildMessageEditors() {
    const host = $('messages');
    const template = $('message-template');
    for (let index = 0; index < C.REGIONS.length; index++) {
      const node = template.content.firstElementChild.cloneNode(true);
      const id = 'message-' + (index + 1);
      const editor = {
        badge: node.querySelector('.badge'),
        counter: node.querySelector('.counter'),
        text: node.querySelector('textarea'),
        filter: node.querySelector('[data-role="filter"]'),
        position: node.querySelector('[data-role="position"]'),
        color: node.querySelector('[data-role="color"]'),
        reset: node.querySelector('[data-role="color-reset"]'),
        notes: node.querySelector('.message-notes'),
      };
      editor.badge.textContent = String(index + 1);
      node.querySelector('h3').textContent = 'Message ' + (index + 1);

      // Explicit label/control associations.
      const textLabel = node.querySelector('label.visually-hidden');
      textLabel.textContent = 'Texte du message ' + (index + 1);
      textLabel.htmlFor = id + '-text';
      editor.text.id = id + '-text';
      editor.text.maxLength = C.LIMITS.textMax;
      editor.text.setAttribute('aria-describedby', id + '-counter');
      editor.counter.id = id + '-counter';
      [['filter', editor.filter], ['position', editor.position], ['color', editor.color]].forEach((pair) => {
        pair[1].id = id + '-' + pair[0];
        pair[1].closest('.field').querySelector('label').htmlFor = pair[1].id;
      });
      editor.reset.setAttribute('aria-label', 'Couleur conseillée pour le message ' + (index + 1));

      C.FILTERS.forEach((filter) => editor.filter.add(new Option(filter.label, filter.id)));
      C.REGIONS.forEach((region) => editor.position.add(new Option(region.label, region.id)));

      editor.text.addEventListener('input', () => {
        currentImage().messages[index].text = editor.text.value;
        updateCounter(index);
        projectChanged(220);
      });
      editor.filter.addEventListener('change', () => {
        const message = currentImage().messages[index];
        const previousInk = FilterModel.get(project, message.filter).ink;
        message.filter = editor.filter.value;
        // Follow the suggested ink unless the organiser customised it.
        if (message.color === previousInk) message.color = FilterModel.get(project, message.filter).ink;
        syncEditor(index);
        projectChanged(0);
      });
      editor.position.addEventListener('change', () => {
        Project.swapPosition(currentImage(), index, editor.position.value);
        editors.forEach((_, i) => syncEditor(i));
        projectChanged(0);
      });
      // Some embedded browsers only report the final choice ("change").
      const applyColor = () => {
        const color = editor.color.value.toLowerCase();
        const message = currentImage().messages[index];
        if (message.color === color) return;
        message.color = color;
        syncEditor(index);
        projectChanged(120);
      };
      editor.color.addEventListener('input', applyColor);
      editor.color.addEventListener('change', applyColor);
      editor.reset.addEventListener('click', () => {
        const message = currentImage().messages[index];
        message.color = FilterModel.get(project, message.filter).ink;
        syncEditor(index);
        projectChanged(0);
      });

      editors.push(editor);
      host.appendChild(node);
    }
  }

  function buildDensityControls() {
    const group = $('density-group');
    C.DENSITY_LEVELS.forEach((level) => {
      const label = document.createElement('label');
      label.className = 'seg';
      const radio = document.createElement('input');
      radio.type = 'radio';
      radio.name = 'density';
      radio.value = level.id;
      radio.addEventListener('change', () => {
        if (!radio.checked) return;
        project.density = level.id;
        projectChanged(0);
      });
      const span = document.createElement('span');
      span.textContent = level.label;
      label.append(radio, span);
      group.appendChild(label);
    });
  }

  function buildFilterControls() {
    const group = $('filter-group');
    const choices = [{ id: 'none', label: 'Sans filtre' }].concat(C.FILTERS);
    choices.forEach((choice) => {
      const label = document.createElement('label');
      label.className = 'chip';
      const radio = document.createElement('input');
      radio.type = 'radio';
      radio.name = 'sim-filter';
      radio.value = choice.id;
      radio.checked = choice.id === ui.filter;
      radio.addEventListener('change', () => {
        if (!radio.checked) return;
        ui.filter = choice.id;
        updateModeUi();
        drawDisplay(); // stage 2 only: the artwork is not recomputed
      });
      const span = document.createElement('span');
      if (choice.id !== 'none') {
        const dot = document.createElement('i');
        swatchDots.push({ id: choice.id, el: dot });
        span.appendChild(dot);
      }
      span.appendChild(document.createTextNode(choice.label));
      label.append(radio, span);
      group.appendChild(label);
    });

    const codes = $('calibration-codes');
    const intro = document.createElement('p');
    intro.textContent = 'Codes des phrases témoins — à comparer avec ce que vous lisez sur la feuille imprimée :';
    const list = document.createElement('ul');
    C.FILTERS.forEach((filter) => {
      const li = document.createElement('li');
      const dot = document.createElement('i');
      swatchDots.push({ id: filter.id, el: dot });
      li.append(dot, document.createTextNode(filter.label + ' : ' + C.CALIBRATION_CODES[filter.id]));
      list.appendChild(li);
    });
    codes.append(intro, list);

    const select = $('print-layout');
    Object.keys(Exporters.PRINT_LAYOUTS).forEach((id) => {
      select.add(new Option(Exporters.PRINT_LAYOUTS[id].label, id));
    });

    const versoColor = $('verso-color');
    C.VERSO_COLORS.forEach((ink) => { versoColor.add(new Option(ink.label, ink.id)); });
  }

  // One row per physical filter: colour picker, hex field and advice.
  function buildFilterColorEditors() {
    const host = $('filter-colors');
    C.FILTERS.forEach((filter) => {
      const id = 'filter-color-' + filter.id;
      const row = document.createElement('div');
      row.className = 'filter-color';

      const label = document.createElement('label');
      label.htmlFor = id;
      label.textContent = filter.label;

      const picker = document.createElement('input');
      picker.type = 'color';
      picker.id = id;

      const hex = document.createElement('input');
      hex.type = 'text';
      hex.className = 'hex-input';
      hex.maxLength = 7;
      hex.spellcheck = false;
      hex.autocomplete = 'off';
      hex.setAttribute('aria-label', 'Code hexadécimal du filtre ' + filter.label.toLowerCase());
      hex.setAttribute('aria-describedby', id + '-note');

      const note = document.createElement('p');
      note.className = 'filter-note';
      note.id = id + '-note';

      const parseHex = () => /^#?([0-9a-f]{6})$/i.exec(hex.value.trim());
      picker.addEventListener('input', () => setFilterColor(filter.id, picker.value, 150));
      picker.addEventListener('change', () => setFilterColor(filter.id, picker.value, 0));
      // A complete code is applied while typing, without waiting for Enter.
      hex.addEventListener('input', () => {
        const match = parseHex();
        if (match) setFilterColor(filter.id, '#' + match[1], 150);
      });
      hex.addEventListener('change', () => {
        const match = parseHex();
        if (match) {
          setFilterColor(filter.id, '#' + match[1], 0);
        } else {
          toast('Couleur invalide : saisissez un code hexadécimal à six chiffres, par exemple #7F14D2.');
        }
        hex.value = FilterModel.colorOf(project, filter.id).toUpperCase();
      });

      // Per-filter sliders: message intensity and camouflage kept under it.
      const sliders = {};
      const fields = [
        ['intensity', 'Intensité du message '],
        ['camouflage', 'Camouflage sous le message '],
      ].map((spec) => {
        const key = spec[0];
        const field = document.createElement('div');
        field.className = 'filter-slider';
        const sliderLabel = document.createElement('label');
        sliderLabel.htmlFor = key + '-' + filter.id;
        sliderLabel.textContent = spec[1];
        const out = document.createElement('output');
        out.htmlFor = key + '-' + filter.id;
        sliderLabel.appendChild(out);
        const input = document.createElement('input');
        input.type = 'range';
        input.id = key + '-' + filter.id;
        input.min = C.LIMITS[key].min;
        input.max = C.LIMITS[key].max;
        input.step = 1;
        input.addEventListener('input', () => {
          project[key][filter.id] = Number(input.value);
          syncFilterColors();
          projectChanged(90);
        });
        field.append(sliderLabel, input);
        sliders[key] = { input, out };
        return field;
      });

      row.append(label, picker, hex, note, fields[0], fields[1]);
      host.appendChild(row);
      filterEditors[filter.id] = { picker, hex, note, sliders };
    });

    $('btn-filter-reset').addEventListener('click', () => {
      C.FILTERS.forEach((filter) => {
        project.intensity[filter.id] = C.DEFAULT_INTENSITY[filter.id];
        project.camouflage[filter.id] = C.DEFAULT_CAMOUFLAGE[filter.id];
        setFilterColor(filter.id, filter.color, 0);
      });
      syncFilterColors();
      projectChanged(0);
    });
  }

  /* ------------------------------------------------------------------ */
  /* Exports                                                             */
  /* ------------------------------------------------------------------ */

  // Unfiltered sheet of an image as a canvas: never the preview canvas.
  function canvasForExport(mode, dpi, index) {
    // The back is quick to draw: it does not take a slot of the cache.
    if (dpi !== C.BASE_DPI || mode === 'verso') return renderSheet(mode, dpi, index).canvas;
    const pixels = getSheet(mode, index).pixels;
    const canvas = Chroma.Sheet.createCanvas(pixels.width, pixels.height);
    canvas.getContext('2d').putImageData(pixels, 0, 0);
    return canvas;
  }

  // File name stem of an image, numbered when the project has several.
  function imageStem(index) {
    return Exporters.fileStem(flat(index)) + (project.images.length > 1 ? '-image-' + (index + 1) : '');
  }

  function withBusyButton(button, task) {
    button.disabled = true;
    return new Promise((resolve) => setTimeout(resolve, 30))
      .then(task)
      .catch((err) => {
        console.error(err);
        toast('L’export a échoué. Essayez une résolution plus faible.');
      })
      .then(() => { button.disabled = false; });
  }

  function exportPng() {
    const dpi = Number($('export-dpi').value) || C.BASE_DPI;
    const mode = ui.mode;
    const index = ui.image;
    return withBusyButton($('btn-png'), () => (
      Exporters.canvasToPngBytes(canvasForExport(mode, dpi, index), dpi).then((bytes) => {
        Exporters.download(
          new Blob([bytes], { type: 'image/png' }),
          imageStem(index) + '-' + MODES[mode].slug + '-' + dpi + 'ppp.png'
        );
      })
    ));
  }

  // SVG of the edited image.
  function buildSvgText(mode) {
    return Exporters.canvasToPngBytes(canvasForExport(mode, C.BASE_DPI), C.BASE_DPI).then((bytes) => (
      Exporters.buildSvg(bytes, project.notch, 'Chroma — ' + MODES[mode].label, mode === 'verso')
    ));
  }

  function exportSvg() {
    const mode = ui.mode;
    const stem = imageStem(ui.image);
    return withBusyButton($('btn-svg'), () => buildSvgText(mode).then((svg) => {
      Exporters.download(
        new Blob([svg], { type: 'image/svg+xml' }),
        stem + '-' + MODES[mode].slug + '.svg'
      );
    }));
  }

  /* ---- Cut files for a Cricut machine ---- */

  // Size of a cut file, as Design Space shows it once imported.
  function cutSize(file) {
    const centimetres = (mm) => String(Math.round(mm * 10 + 1e-6) / 100).replace('.', ',');
    return centimetres(file.width) + ' × ' + centimetres(file.height) + ' cm';
  }

  function cardsCutFile() {
    return Exporters.buildCutSvg(Exporters.sheetCutShapes(project.notch),
      'Chroma — découpe de la planche de 4 cartes, recto vers le haut, coin de ' + formatNumber(project.notch) + ' mm');
  }

  function cutFilterCount() {
    const range = C.CUTTER.filters;
    const value = Math.round(Number($('cut-filters-count').value));
    return Number.isFinite(value) ? Math.min(range.max, Math.max(range.min, value)) : range.default;
  }

  function filtersCutFile() {
    const count = cutFilterCount();
    return Exporters.buildCutSvg(Exporters.filterCutShapes(count), 'Chroma — découpe de ' + count + ' filtre' + (count > 1 ? 's' : '') + ' du lecteur');
  }

  function updateCutInfo() {
    $('cut-notch').textContent = formatNumber(project.notch) + ' mm';
    $('cut-cards-size').textContent = cutSize(cardsCutFile());
    $('cut-filters-size').textContent = cutSize(filtersCutFile());
  }

  function exportCut(file, name) {
    Exporters.download(new Blob([file.svg], { type: 'image/svg+xml' }), name);
  }

  function exportJson() {
    Exporters.download(
      new Blob([Project.serialize(project)], { type: 'application/json' }),
      Exporters.fileStem(flat(0)) + '-projet.json'
    );
    toast('Projet exporté. Ce fichier contient les messages en clair.');
  }

  let printUrls = [];

  function clearPrintJob() {
    $('print-root').textContent = '';
    printUrls.forEach((url) => URL.revokeObjectURL(url));
    printUrls = [];
  }

  /*
   * What a layout prints: the images, one per spot, and one page per mode.
   * The 2 × 2 sheets take the images of the project in tab order and repeat
   * them until the sheet is full; the two-sided one adds their backs.
   */
  function printPlan() {
    const layout = effectivePrintLayout();
    return {
      layout,
      images: isSheet(layout) ? [0, 1, 2, 3].map((spot) => spot % project.images.length) : [ui.image],
      modes: printsBothSides() ? ['encoded', 'verso'] : [ui.mode],
    };
  }

  // Build the dedicated print pages; resolves when they are ready to print.
  async function preparePrintJob() {
    const plan = printPlan();
    const urls = [];
    let busy = false;
    try {
      const pages = [];
      for (const mode of plan.modes) {
        const byImage = Object.create(null);
        for (const index of plan.images) {
          if (byImage[index]) continue;
          if (!isPlain(mode) && !cachedSheet(mode, index)) {
            busy = true;
            showBusy('Préparation de l’image ' + (index + 1) + '…');
            // Let the browser paint the note before the heavy work.
            await new Promise((resolve) => setTimeout(resolve, 30));
          }
          const bytes = await Exporters.canvasToPngBytes(canvasForExport(mode, C.BASE_DPI, index), C.BASE_DPI);
          byImage[index] = URL.createObjectURL(new Blob([bytes], { type: 'image/png' }));
          urls.push(byImage[index]);
        }
        pages.push({ urls: plan.images.map((index) => byImage[index]), back: mode === 'verso' });
      }
      clearPrintJob();
      printUrls = urls;
      await Exporters.preparePrint($('print-root'), $('print-page-style'), plan.layout, pages);
    } catch (err) {
      urls.forEach((url) => URL.revokeObjectURL(url));
      throw err;
    } finally {
      if (busy) $('busy').hidden = true;
    }
    return { layout: plan.layout, mode: plan.modes[0], modes: plan.modes, images: plan.images };
  }

  function printDocument() {
    return withBusyButton($('btn-print'), () => preparePrintJob().then((job) => {
      // The document title becomes the default PDF file name.
      const previousTitle = document.title;
      const sheet = isSheet(job.layout) && project.images.length > 1;
      document.title = (sheet ? Exporters.fileStem(flat(0)) + '-planche' : imageStem(job.images[0])) + '-' +
        (job.modes.length > 1 ? 'recto-verso' : MODES[job.mode].slug);
      global.print();
      document.title = previousTitle;
    }));
  }

  /* ------------------------------------------------------------------ */
  /* Project actions                                                     */
  /* ------------------------------------------------------------------ */

  function newProject() {
    openDialog({
      title: 'Remplacer le projet en cours ?',
      text: 'Toutes les images, leurs messages et les réglages actuels seront remplacés par l’exemple de départ. Exportez d’abord le projet en JSON si vous souhaitez le conserver.',
      confirmLabel: 'Nouveau projet',
    }).then((confirmed) => {
      if (confirmed) replaceProject(Project.createDefault(), 'Nouveau projet créé.');
    });
  }

  function importFile(file) {
    if (!file) return;
    if (file.size > 1024 * 1024) {
      openDialog({
        title: 'Import impossible',
        text: 'Ce fichier est trop volumineux pour être un projet Chroma.',
        confirmLabel: null,
        cancelLabel: 'Fermer',
      });
      return;
    }
    file.text().then((text) => {
      const result = Project.parse(text);
      if (!result.ok) {
        return openDialog({
          title: 'Import impossible',
          text: 'Le projet en cours n’a pas été modifié.',
          items: result.errors,
          confirmLabel: null,
          cancelLabel: 'Fermer',
        });
      }
      const imported = result.project.images;
      return openDialog({
        title: 'Remplacer le projet en cours ?',
        text: 'Le projet « ' + (imported[0].title || 'sans titre') + ' »' +
          (imported.length > 1 ? ' (' + imported.length + ' images)' : '') +
          ' remplacera toutes les images, leurs messages et les réglages actuels.' +
          (result.notes.length ? ' Il provient d’une version précédente de Chroma et sera converti\u00a0:' : ''),
        items: result.notes,
        confirmLabel: 'Importer',
      }).then((confirmed) => {
        if (confirmed) replaceProject(result.project, 'Projet importé.');
      });
    }).catch(() => {
      openDialog({
        title: 'Import impossible',
        text: 'Le fichier n’a pas pu être lu.',
        confirmLabel: null,
        cancelLabel: 'Fermer',
      });
    });
  }

  /* ------------------------------------------------------------------ */
  /* Events                                                              */
  /* ------------------------------------------------------------------ */

  function bindEvents() {
    $('doc-title').addEventListener('input', (event) => {
      currentImage().title = event.target.value;
      projectChanged(220);
    });
    $('doc-reference').addEventListener('input', (event) => {
      currentImage().reference = event.target.value;
      updateImageTabs();
      projectChanged(220);
    });
    $('contrast').addEventListener('input', (event) => {
      project.contrast = Number(event.target.value);
      updateOutputs();
      projectChanged(90);
    });
    $('notch').addEventListener('input', (event) => {
      project.notch = Chroma.Sheet.clampNotch(Number(event.target.value));
      updateOutputs();
      projectChanged(90);
    });

    const secretInput = $('secret');
    secretInput.addEventListener('input', () => {
      // Digits only: anything else typed or pasted is dropped.
      const value = secretInput.value.replace(/[^1-9]/g, '').slice(0, C.LIMITS.secretMax);
      if (secretInput.value !== value) secretInput.value = value;
      if (currentImage().secret === value) return;
      currentImage().secret = value;
      updateModeUi();
      projectChanged(120);
    });
    $('verso-color').addEventListener('change', (event) => {
      if (!C.VERSO_COLOR_BY_ID[event.target.value]) return;
      currentImage().versoColor = event.target.value;
      projectChanged(90);
    });
    // Reference of the back: shaped as it is typed ("b06" gives "B-06") and
    // kept in the project only once it is whole.
    const versoReference = $('verso-reference');
    const readVersoReference = (finished) => {
      const typed = Project.typedVersoReference(versoReference.value, finished);
      if (versoReference.value !== typed) versoReference.value = typed;
      updateVersoReferenceNote();
      const value = Project.isVersoReference(typed) ? typed : '';
      if (currentImage().versoReference === value) return;
      currentImage().versoReference = value;
      projectChanged(220);
    };
    versoReference.addEventListener('input', () => readVersoReference(false));
    versoReference.addEventListener('change', () => readVersoReference(true));
    ['decoys', 'curves', 'visibility'].forEach((key) => {
      $('verso-' + key).addEventListener('input', (event) => {
        project.verso[key] = Number(event.target.value);
        updateOutputs();
        projectChanged(90);
      });
    });

    const seedInput = $('seed');
    seedInput.addEventListener('change', () => {
      const value = Number(seedInput.value);
      const range = C.LIMITS.seed;
      if (Number.isInteger(value) && value >= range.min && value <= range.max) {
        currentImage().seed = value;
        projectChanged(0);
      } else {
        seedInput.value = currentImage().seed;
        toast('La graine doit être un entier entre ' + range.min + ' et ' + range.max + '.');
      }
    });
    $('btn-reseed').addEventListener('click', () => {
      const image = currentImage();
      let seed = image.seed;
      while (seed === image.seed) {
        seed = Chroma.Random.randomSeed(C.LIMITS.seed.min, C.LIMITS.seed.max);
      }
      image.seed = seed;
      seedInput.value = seed;
      projectChanged(0);
    });

    // Image tabs, with arrow-key navigation.
    const imageTabs = $('image-tabs');
    const tabIndex = (target) => Array.prototype.indexOf.call(imageTabs.children, target.closest('.image-tab'));
    imageTabs.addEventListener('click', (event) => selectImage(tabIndex(event.target)));
    imageTabs.addEventListener('keydown', (event) => {
      const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
      if (!step || tabIndex(event.target) === -1) return;
      event.preventDefault();
      const count = project.images.length;
      selectImage((ui.image + step + count) % count);
      imageTabs.children[ui.image].focus();
    });
    $('btn-image-add').addEventListener('click', addImage);
    $('btn-image-remove').addEventListener('click', removeImage);

    // Preview mode tabs, with arrow-key navigation.
    const tabs = Array.from(document.querySelectorAll('.tab'));
    tabs.forEach((tab, index) => {
      tab.addEventListener('click', () => setMode(tab.dataset.mode));
      tab.addEventListener('keydown', (event) => {
        const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
        if (!step) return;
        event.preventDefault();
        const next = tabs[(index + step + tabs.length) % tabs.length];
        next.focus();
        setMode(next.dataset.mode);
      });
    });

    $('toggle-guides').addEventListener('change', (event) => {
      ui.guides = event.target.checked;
      updateGuides();
    });
    $('toggle-enhance').addEventListener('change', (event) => {
      ui.enhance = event.target.checked;
      updateModeUi();
      drawDisplay();
    });

    $('print-layout').addEventListener('change', (event) => {
      ui.printLayout = event.target.value;
      updateModeUi();
    });
    $('print-duplex').addEventListener('change', (event) => {
      ui.printDuplex = event.target.checked;
      updateModeUi();
    });
    $('btn-png').addEventListener('click', exportPng);
    $('btn-svg').addEventListener('click', exportSvg);
    $('btn-print').addEventListener('click', printDocument);
    $('btn-cut-cards').addEventListener('click', () => {
      exportCut(cardsCutFile(), 'chroma-decoupe-cartes-coin-' + String(project.notch).replace('.', '-') + 'mm.svg');
    });
    $('btn-cut-filters').addEventListener('click', () => {
      exportCut(filtersCutFile(), 'chroma-decoupe-filtres-x' + cutFilterCount() + '.svg');
    });
    const cutCount = $('cut-filters-count');
    cutCount.min = C.CUTTER.filters.min;
    cutCount.max = C.CUTTER.filters.max;
    cutCount.value = C.CUTTER.filters.default;
    cutCount.addEventListener('input', updateCutInfo);
    cutCount.addEventListener('change', () => {
      cutCount.value = cutFilterCount();
      updateCutInfo();
    });
    const margin = 2 * C.READER_FILTER_MARGIN;
    $('cut-filter-size').textContent = Array.from(new Set(C.REGIONS.map((region) => (
      formatNumber(region.w + margin) + ' × ' + formatNumber(region.h + margin) + ' mm'
    )))).join(' ou ');
    $('btn-export-json').addEventListener('click', exportJson);
    $('btn-new').addEventListener('click', newProject);
    $('btn-import').addEventListener('click', () => $('file-import').click());
    $('file-import').addEventListener('change', (event) => {
      importFile(event.target.files[0]);
      event.target.value = ''; // allow re-importing the same file
    });

    global.addEventListener('afterprint', clearPrintJob);
    global.addEventListener('hashchange', route);
    global.addEventListener('beforeunload', saveNow);
  }

  // Two views share the page; the hash keeps them linkable.
  function route() {
    const help = global.location.hash === '#mode-emploi';
    $('view-atelier').hidden = help;
    $('view-aide').hidden = !help;
    document.querySelectorAll('.nav-link').forEach((link) => {
      const current = (link.dataset.view === 'aide') === help;
      if (current) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    });
    if (!help && !displayed) scheduleRender(0);
  }

  function init() {
    const stored = Project.load();
    let startupMessage = '';
    let upgradeNotes = [];
    if (stored.status === 'ok') {
      project = stored.project;
      upgradeNotes = stored.notes;
      ui.image = Math.min(Project.loadSelection(), project.images.length - 1);
    } else {
      project = Project.createDefault();
      if (stored.status === 'unavailable') storageOk = false;
      if (stored.status === 'corrupt') {
        startupMessage = 'Le projet enregistré était illisible : l’exemple de départ a été chargé.';
      }
    }

    buildMessageEditors();
    buildDensityControls();
    buildFilterControls();
    buildFilterColorEditors();
    buildFilterMeasure();
    bindEvents();
    syncForm();
    if (storageOk) storageOk = Project.save(project);
    updateStorageStatus();
    updateMessageNotes();
    updateGlobalWarnings();
    updateModeUi();
    route();
    scheduleRender(0);
    if (startupMessage) toast(startupMessage);
    if (upgradeNotes.length) {
      openDialog({
        title: 'Projet mis à jour',
        text: 'Le projet enregistré dans ce navigateur provenait d’une version précédente de Chroma. Il a été converti\u00a0:',
        items: upgradeNotes,
        confirmLabel: null,
        cancelLabel: 'Fermer',
      });
    }
  }

  /*
   * Measure a real filter (or a stack of filters) against the screen: for
   * each screen primary, the organiser dims the uncovered half of a band
   * until it matches the half seen through the filter. Both halves have
   * the same hue, so only brightness is compared. The three transmissions
   * give the filter colour the encoding is derived from.
   */
  function buildFilterMeasure() {
    const channels = [
      { label: 'Rouge', rgb: (v) => [v, 0, 0] },
      { label: 'Vert', rgb: (v) => [0, v, 0] },
      { label: 'Bleu', rgb: (v) => [0, 0, v] },
    ];
    const levels = [255, 255, 255];
    const toLinear = (v) => {
      const x = v / 255;
      return x <= 0.04045 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4);
    };
    const toByte = (x) => Math.round(255 * (x <= 0.0031308 ? x * 12.92 : 1.055 * Math.pow(x, 1 / 2.4) - 0.055));
    const css = (rgb) => 'rgb(' + rgb.join(',') + ')';
    const percent = (x) => (x > 0 && x < 0.01 ? '< 1' : String(Math.round(x * 100))) + ' %';

    const target = $('measure-target');
    C.FILTERS.forEach((filter) => target.add(new Option(filter.label, filter.id)));
    let measured = null;

    const update = () => {
      const t = levels.map(toLinear);
      const max = Math.max(t[0], t[1], t[2]);
      measured = max > 0 ? '#' + t.map((x) => toByte(x / max).toString(16).padStart(2, '0')).join('') : null;
      $('btn-measure-apply').disabled = !measured;
      $('measure-swatch').style.background = measured || '#000000';
      $('measure-out').textContent = 'Transmission mesurée — rouge ' + percent(t[0]) + ', vert ' + percent(t[1]) +
        ', bleu ' + percent(t[2]) + (measured ? ' · couleur ' + measured.toUpperCase() : '');
      const advice = $('measure-advice');
      const sorted = t.slice().sort((a, b) => b - a);
      let text = '';
      let warn = false;
      if (!measured) {
        text = 'Les trois bandes sont noires : ce filtre ne laisse rien passer.';
        warn = true;
      } else if (sorted[2] > 0.25 * sorted[0]) {
        text = 'Ce filtre laisse passer les trois couleurs : il est trop pâle pour isoler un message. Superposez-lui un filtre qui arrête la couleur restée claire, puis mesurez l’ensemble.';
        warn = true;
      } else if (sorted[1] > 0.5 * sorted[0]) {
        text = 'Ce filtre laisse passer deux couleurs presque autant : le message restera peu contrasté. Un filtre de plus, arrêtant l’une des deux, donnerait un meilleur résultat.';
        warn = true;
      } else {
        text = 'Ce filtre arrête nettement au moins une couleur : il convient pour isoler un message.';
      }
      advice.textContent = text;
      advice.classList.toggle('is-warn', warn);
    };

    channels.forEach((channel, index) => {
      const row = document.createElement('div');
      row.className = 'measure-row';
      const band = document.createElement('div');
      band.className = 'measure-band';
      band.setAttribute('aria-hidden', 'true');
      const reference = document.createElement('span');
      reference.style.background = css(channel.rgb(255));
      reference.textContent = 'filtre ici';
      const sample = document.createElement('span');
      sample.textContent = 'sans filtre';
      band.append(reference, sample);
      const id = 'measure-' + index;
      const label = document.createElement('label');
      label.htmlFor = id;
      label.textContent = channel.label + ' transmis ';
      const output = document.createElement('output');
      output.htmlFor = id;
      label.append(output);
      const input = document.createElement('input');
      input.type = 'range';
      input.id = id;
      input.min = 0;
      input.max = 255;
      input.step = 1;
      input.value = levels[index];
      const sync = () => {
        levels[index] = Number(input.value);
        sample.style.background = css(channel.rgb(levels[index]));
        output.textContent = percent(toLinear(levels[index]));
        update();
      };
      input.addEventListener('input', sync);
      row.append(band, label, input);
      $('measure-rows').append(row);
      sync();
    });

    $('btn-measure-apply').addEventListener('click', () => {
      if (!measured) return;
      const filter = C.FILTER_BY_ID[target.value];
      setFilterColor(filter.id, measured, 0);
      toast('Couleur mesurée ' + measured.toUpperCase() + ' appliquée au filtre ' + filter.label.toLowerCase() + '.');
    });
  }

  // Hooks used by automated checks.
  Chroma.App = {
    getProject: () => Project.clone(project),
    // The edited image with the shared settings, as the renderers take it.
    getFlat: () => Project.clone(flat()),
    getUi: () => Object.assign({}, ui),
    preparePrintJob,
    buildSvgText,
    isIdle: () => renderTimer === 0 && $('busy').hidden,
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})(window);
