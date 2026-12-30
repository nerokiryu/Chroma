/*
 * Organiser solution ("Corrigé MJ"): the messages in clear text at
 * their real locations, with numbers and filter assignments, and the secret
 * number of the back. It uses the same sheet geometry and text layout as
 * the encoded image and is clearly marked as reserved for organisers.
 */
(function (global) {
  'use strict';

  const Chroma = global.Chroma;
  const C = Chroma.Config;
  const PAGE = C.PAGE;
  const Sheet = Chroma.Sheet;

  function render(project, options) {
    const opts = options || {};
    const dpi = opts.dpi || C.BASE_DPI;
    const size = Sheet.pixelSize(dpi);
    const W = size.width;
    const H = size.height;
    const k = W / PAGE.width;
    const notch = Sheet.clampNotch(project.notch);
    const layouts = Chroma.Layout.layoutProject(project, false);

    const canvas = Sheet.createCanvas(W, H);
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fbfaf6';
    ctx.fillRect(0, 0, W, H);

    // Warning band.
    ctx.fillStyle = '#a3262b';
    ctx.fillRect(0, 0, W, 9 * k);
    ctx.fillStyle = '#fff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.font = '700 ' + 3 * k + 'px ' + C.FONTS.message;
    ctx.fillText('CORRIGÉ MJ — RÉSERVÉ À L’ORGANISATION', (PAGE.width / 2) * k, 6.1 * k);

    // Title and reference.
    const title = project.title.trim() || 'Sans titre';
    let titleSize = 5;
    ctx.font = '700 ' + titleSize * k + 'px ' + C.FONTS.title;
    const titleWidth = ctx.measureText(title).width / k;
    if (titleWidth > 91) titleSize = Math.max(2.4, (titleSize * 91) / titleWidth);
    ctx.font = '700 ' + (titleSize * k).toFixed(2) + 'px ' + C.FONTS.title;
    ctx.fillStyle = '#1b1e2b';
    ctx.fillText(title, (PAGE.width / 2) * k, 16.2 * k);

    layouts.forEach((layout) => {
      const r = layout.region;
      const filter = C.FILTER_BY_ID[layout.message.filter];
      const swatch = Chroma.FilterModel.colorOf(project, layout.message.filter);

      // Region frame, tinted with the filter colour.
      ctx.save();
      ctx.globalAlpha = 0.09;
      ctx.fillStyle = swatch;
      ctx.fillRect(r.x * k, r.y * k, r.w * k, r.h * k);
      ctx.restore();
      ctx.save();
      ctx.strokeStyle = swatch;
      ctx.lineWidth = 0.3 * k;
      ctx.setLineDash([1.2 * k, 0.8 * k]);
      ctx.strokeRect(r.x * k, r.y * k, r.w * k, r.h * k);
      ctx.restore();

      // Label above the frame: number badge + filter name.
      const labelY = (r.y - 1.1) * k;
      ctx.fillStyle = swatch;
      ctx.beginPath();
      ctx.arc((r.x + 1.6) * k, labelY - 0.85 * k, 1.6 * k, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = C.readableOn(swatch);
      ctx.textAlign = 'center';
      ctx.font = '700 ' + 2.3 * k + 'px ' + C.FONTS.message;
      ctx.fillText(String(layout.index + 1), (r.x + 1.6) * k, labelY - 0.05 * k);
      ctx.fillStyle = '#1b1e2b';
      ctx.textAlign = 'left';
      ctx.font = '700 ' + 2.3 * k + 'px ' + C.FONTS.message;
      ctx.fillText('Filtre ' + filter.label.toLowerCase(), (r.x + 4) * k, labelY - 0.05 * k);

      // Message text, laid out exactly as in the encoded image.
      if (layout.fit.empty) {
        ctx.fillStyle = '#8a8fa3';
        ctx.textAlign = 'center';
        ctx.font = 'italic 400 ' + 2.6 * k + 'px ' + C.FONTS.message;
        ctx.fillText('(message vide)', (r.x + r.w / 2) * k, (r.y + r.h / 2 + 0.9) * k);
      } else {
        ctx.fillStyle = '#1b1e2b';
        Chroma.Layout.drawLines(ctx, layout.fit, k);
      }
    });

    // Secret digit of the back, between the two rows of messages.
    if (project.secret) {
      const hole = C.READER_HOLE;
      const box = { x: hole.x - 26, y: hole.y - 10, w: 52, h: 20 };
      ctx.save();
      ctx.strokeStyle = '#5b6074';
      ctx.lineWidth = 0.3 * k;
      ctx.setLineDash([1.2 * k, 0.8 * k]);
      ctx.strokeRect(box.x * k, box.y * k, box.w * k, box.h * k);
      ctx.restore();
      ctx.textAlign = 'center';
      ctx.fillStyle = '#1b1e2b';
      ctx.font = '700 ' + 2.3 * k + 'px ' + C.FONTS.message;
      ctx.fillText('Chiffre secret au verso', hole.x * k, (box.y + 4.6) * k);
      ctx.font = '700 ' + 9 * k + 'px ' + C.FONTS.message;
      ctx.fillText(project.secret, hole.x * k, (box.y + 15.6) * k);
    }

    // Footer, kept clear of the corner cut.
    const footer = ['Ne pas distribuer aux joueurs'];
    if (project.reference.trim()) footer.push(project.reference.trim());
    // What tells the back apart, when it is not the plain black one.
    const back = [];
    if (project.versoReference) back.push(project.versoReference);
    if (project.versoColor && project.versoColor !== C.DEFAULT_VERSO_COLOR && C.VERSO_COLOR_BY_ID[project.versoColor]) {
      back.push(C.VERSO_COLOR_BY_ID[project.versoColor].label.toLowerCase());
    }
    if (back.length) footer.push('verso ' + back.join(' '));
    footer.push('graine ' + project.seed, 'encoche ' + String(notch).replace('.', ',') + ' mm');
    ctx.fillStyle = '#5b6074';
    ctx.textAlign = 'right';
    let footerSize = 2.1;
    ctx.font = '400 ' + footerSize * k + 'px ' + C.FONTS.message;
    // A long footer is set smaller rather than run into the cut corner.
    const room = 99 - Math.max(6, notch - 3);
    const footerWidth = ctx.measureText(footer.join(' · ')).width / k;
    if (footerWidth > room) {
      footerSize = (footerSize * room) / footerWidth;
      ctx.font = '400 ' + (footerSize * k).toFixed(2) + 'px ' + C.FONTS.message;
    }
    ctx.fillText(footer.join(' · '), 99 * k, 145.4 * k);

    Sheet.finishSheet(ctx, notch, k);
    return { canvas, layouts, width: W, height: H, dpi };
  }

  Chroma.Solution = Object.freeze({ render });
})(window);
