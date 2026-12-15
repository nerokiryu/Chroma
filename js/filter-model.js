/*
 * Filter model: everything the encoder and the simulation need to know
 * about a physical filter is derived from its apparent colour, which the
 * organiser can edit.
 *
 * Every derived value is a CONTINUOUS function of the filter colour: a small
 * colour change gives a small change of the encoding, never a sudden switch
 * to another scheme.
 *
 * All vectors are [R, G, B]. For one filter colour, `derive` returns:
 *
 *  transmission  linear-light multipliers of the simulated filter: the
 *                linear RGB of the colour, scaled so the strongest channel
 *                is 1. Only an estimate of the real material.
 *  signal        how much the message ink removes of each channel (0..1).
 *                The ink removes the channels that carry the brightness
 *                seen through the filter.
 *  quiet         how strongly each channel is kept free of camouflage around
 *                a message (1 = no camouflage). A channel the filter lets
 *                through must be quiet, otherwise its camouflage would stay
 *                visible through the filter.
 *  level         brightness of a quiet channel (1 = paper white). Lowered
 *                for a channel that gets through the filter but does not
 *                carry the message, so it does not dilute the contrast, and
 *                for the message channel itself when the ink removes most
 *                of the luminance (green).
 *  ink           suggested encoding colour: dark through the filter.
 *  gain          message strength, set so every filter reaches a similar
 *                contrast in the simulation. Kept lower for a filter that
 *                needs the exchange camouflage: it reveals little, and a
 *                stronger message would be read without it.
 *  balance       share of the luminance removed by the ink that is given
 *                back in the `lift` channels, so the letters are not darker
 *                than their surroundings without a filter. 0 when the ink
 *                removes green: giving that much light back would lighten
 *                red and blue inside the letters and draw a pale silhouette.
 *  lift          channels that receive the compensation. With an exchange
 *                camouflage it is its carrier channel alone, so the letters
 *                take the hue of that camouflage instead of one of their own.
 *  liftCost      0..1: how much of the compensation lands in channels the
 *                filter lets through, where it also reduces the contrast
 *                seen through the filter.
 *  exchange      set when a channel gets through the filter without
 *                carrying the message: its camouflage is kept and cancelled
 *                in the `anchor` channel, in the proportion that leaves the
 *                brightness seen through the filter unchanged. The pattern
 *                shows without the filter and loses its brightness contrast
 *                through it, but keeps its colour. It is drawn as
 *                pseudo-text of the size and hue of the letters. `depth` is the standard
 *                amount, lower the more the filter lets the carrier through;
 *                `maxDepth` is what a reinforced camouflage may use.
 *  selectivity   'bonne', 'moyenne', 'faible' or 'nulle'.
 */
(function (global) {
  'use strict';

  const Chroma = global.Chroma;
  const C = Chroma.Config;

  const LUMA = [0.2126, 0.7152, 0.0722];

  // Share of the brightness seen through the filter from which a channel
  // starts / ends being removed by the ink.
  const SIGNAL_LOW = 0.06;
  const SIGNAL_HIGH = 0.2;
  // The ink must not remove most of the unfiltered luminance. Between these
  // two luminance shares, the channels the filter lets through least are
  // progressively left out of the ink...
  const BUDGET_LOW = 0.3;
  const BUDGET_HIGH = 0.78;
  // Channels are considered from the best transmitted one down; two
  // channels this close in transmission are treated as partly tied.
  const RANK_WIDTH = 0.15;
  // ...unless their transmission is close to the strongest one.
  const KEEP_LOW = 0.75;
  const KEEP_HIGH = 0.98;
  // This only happens to the extent that the other channels still carry a
  // share of the filtered brightness (ramp between these two shares; the
  // negative start keeps the transition gradual).
  const KEPT_LOW = -0.1;
  const KEPT_HIGH = 0.2;
  // Share of the filtered brightness from which a channel starts / ends
  // being kept quiet.
  const PASS_LOW = 0.05;
  const PASS_HIGH = 0.3;
  // Whatever its brightness, a channel also carries less camouflage the more
  // the filter lets it through: coloured camouflage in it stays visible
  // through the filter (blue through a turquoise filter).
  const SEEN_LOW = 0.05;
  const SEEN_HIGH = 0.7;
  // Brightness of a quiet channel that does not carry the message.
  const BYSTANDER_LEVEL = 0.45;
  // Darkening of the message channel when the ink cannot be compensated.
  const SIGNAL_DIM = 0.2;
  // Share from which such a channel starts / ends getting the exchange
  // camouflage.
  const EXCHANGE_LOW = 0.1;
  const EXCHANGE_HIGH = 0.45;
  const EXCHANGE_DEPTH = 0.8;
  // Ink share of the anchor channel from which the exchange is complete.
  const ANCHOR_FULL = 0.5;
  // Luminance removed by the ink from which the compensation fades out.
  const BALANCE_LOW = 0.3;
  const BALANCE_HIGH = 0.7;
  // Luminance the blocked channels must hold to take the compensation alone;
  // below, the pass-through channels help.
  const LIFT_LOW = 0.075;
  const LIFT_HIGH = 0.21;
  // Share of the compensation used when it goes to the exchange carrier.
  // It costs contrast through the filter; the intensity setting above 100 %
  // gives it up progressively (see encoder.js).
  const EXCHANGE_BALANCE = 0.8;
  // Average level of the exchange pattern.
  const EXCHANGE_MEAN = 0.35;
  // Message strength.
  const TARGET_SIGNAL = 0.69;
  const GAIN_MIN = 0.55;
  const GAIN_MAX = 1.5;
  const UNBALANCED_GAIN = 0.8;
  const EXCHANGE_GAIN = 0.8;
  // Share of the compensation landing in pass-through channels from which
  // the message strength starts / ends making up for the contrast it costs.
  const COST_LOW = 0.3;
  const COST_HIGH = 0.8;
  const CANCEL_MAX = 0.8;
  // Average linear level of a camouflaged channel.
  const NOISE_MEAN = 0.35;

  const cache = Object.create(null);
  const CACHE_MAX = 400;
  let cacheSize = 0;

  function smoothstep(low, high, value) {
    const x = Math.min(1, Math.max(0, (value - low) / (high - low)));
    return x * x * (3 - 2 * x);
  }

  function srgbToLinear(v) {
    return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  }

  function round3(v) {
    return Math.round(v * 1000) / 1000;
  }

  function linearToSrgb(v) {
    return v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055;
  }

  function mix(a, b, k) {
    return a + (b - a) * k;
  }

  function hex2(v) {
    const n = Math.round(Math.min(1, Math.max(0, v)) * 255);
    return (n < 16 ? '0' : '') + n.toString(16);
  }

  function derive(hex) {
    const key = String(hex).toLowerCase();
    if (cache[key]) return cache[key];

    const lin = C.linearRgb(key);
    const max = Math.max(lin[0], lin[1], lin[2]);
    // A black "filter" has no usable colour: treat it as neutral.
    const t = max < 0.01 ? [1, 1, 1] : lin.map((v) => round3(v / max));
    const weight = t.map((v, c) => v * LUMA[c]);
    const total = weight[0] + weight[1] + weight[2];
    const share = weight.map((v) => v / total);
    const channels = [0, 1, 2];

    // Channels removed by the ink: those that carry the filtered brightness,
    // minus the weakly transmitted ones when the ink would get too dark.
    const wanted = share.map((v) => smoothstep(SIGNAL_LOW, SIGNAL_HIGH, v));
    const keep = t.map((v) => smoothstep(KEEP_LOW, KEEP_HIGH, v));
    let signal = channels.map((c) => {
      let luma = 0; // luminance removed by this channel and the better transmitted ones
      let others = 0; // filtered brightness the well-transmitted other channels carry
      channels.forEach((j) => {
        luma += LUMA[j] * wanted[j] * (j === c ? 1 : smoothstep(-RANK_WIDTH, RANK_WIDTH, t[j] - t[c]));
        if (j !== c) others += share[j] * keep[j];
      });
      const over = smoothstep(BUDGET_LOW, BUDGET_HIGH, luma) * smoothstep(KEPT_LOW, KEPT_HIGH, others);
      return wanted[c] * (1 - over * (1 - keep[c]));
    });
    const strongest = Math.max(signal[0], signal[1], signal[2]);
    signal = signal.map((v) => round3(v / strongest));

    const quiet = channels.map((c) => round3(Math.max(
      signal[c],
      smoothstep(PASS_LOW, PASS_HIGH, share[c]),
      smoothstep(SEEN_LOW, SEEN_HIGH, t[c])
    )));
    // An ink that removes most of the luminance cannot be compensated (see
    // `balance`). Its channel is printed darker instead: the camouflage of
    // the other channels then weighs more against the letters without the
    // filter, and the contrast seen through the filter is unchanged.
    const signalLuma = channels.reduce((sum, c) => sum + LUMA[c] * signal[c], 0);
    const heavy = smoothstep(BALANCE_LOW, BALANCE_HIGH, signalLuma);
    const level = channels.map((c) => round3(
      1 - quiet[c] * (1 - signal[c]) * (1 - BYSTANDER_LEVEL) - signal[c] * heavy * SIGNAL_DIM
    ));

    // Strongest pass-through channel that does not carry the message.
    let carrier = 0;
    channels.forEach((c) => {
      if (share[c] * (1 - signal[c]) > share[carrier] * (1 - signal[carrier])) carrier = c;
    });
    // Strongest other channel that does: it absorbs the exchange.
    let anchor = carrier === 0 ? 1 : 0;
    channels.forEach((c) => {
      if (c !== carrier && weight[c] * signal[c] > weight[anchor] * signal[anchor]) anchor = c;
    });
    // The exchange keeps the brightness seen through the filter but not the
    // colour: the more the filter lets the carrier through, the more of the
    // pattern survives, so the less of it is used.
    const blocked = 1 - t[carrier];
    const maxDepth = EXCHANGE_DEPTH *
      smoothstep(EXCHANGE_LOW, EXCHANGE_HIGH, share[carrier] * (1 - signal[carrier])) *
      smoothstep(0, ANCHOR_FULL, signal[anchor]);
    const exchange = maxDepth < 0.005 ? null : Object.freeze({
      carrier,
      anchor,
      depth: round3(maxDepth * blocked * blocked),
      maxDepth: round3(maxDepth),
      ratio: weight[anchor] / weight[carrier],
    });

    // Luminance compensation.
    const blockedLuma = channels.reduce((sum, c) => sum + LUMA[c] * (1 - signal[c]) * (1 - quiet[c]), 0);
    const blockedLift = smoothstep(LIFT_LOW, LIFT_HIGH, blockedLuma);
    // Where the exchange camouflage is used, the compensation goes to its
    // carrier channel: the letters then take the hue of that camouflage
    // instead of a colour of their own, which would give them away.
    const exchangeShare = exchange ? exchange.maxDepth / EXCHANGE_DEPTH : 0;
    const lift = channels.map((c) => round3((1 - signal[c]) * mix(
      mix(1, 1 - quiet[c], blockedLift),
      exchange && exchange.carrier === c ? 1 : 0,
      exchangeShare
    )));
    const liftCost = mix(1 - blockedLift, 1, exchangeShare);
    const balanced = 1 - heavy;
    // Given back in the carrier, the compensation cancels part of what the
    // filter reveals: only a share of it is used there.
    const balance = round3(balanced * mix(1, EXCHANGE_BALANCE, exchangeShare));

    // Expected share of the filtered brightness carried by the message.
    let carried = 0;
    let seen = 0;
    channels.forEach((c) => {
      let value = quiet[c] * srgbToLinear(level[c]) + (1 - quiet[c]) * NOISE_MEAN;
      if (exchange && exchange.anchor === c) value *= 1 - exchange.depth * EXCHANGE_MEAN;
      if (exchange && exchange.carrier === c) value += exchange.depth * EXCHANGE_MEAN * exchange.ratio;
      seen += weight[c] * value;
      carried += weight[c] * value * signal[c];
    });
    let gain = (TARGET_SIGNAL / (carried / seen)) * mix(UNBALANCED_GAIN, 1, balanced);

    // Compensation given back in channels the filter lets through cancels
    // part of the contrast seen through it. When most of it lands there, the
    // message is strengthened to make up for the loss.
    let removed = 0; // brightness the ink removes, seen through the filter
    let removedLuma = 0; // the same without the filter
    let liftNorm = 0;
    channels.forEach((c) => {
      removed += weight[c] * signal[c];
      removedLuma += LUMA[c] * signal[c];
      liftNorm += LUMA[c] * LUMA[c] * lift[c] * (1 - signal[c]);
    });
    let cancelled = 0;
    if (liftNorm > 0.004 && removed > 0) {
      let returned = 0;
      channels.forEach((c) => { returned += (weight[c] * LUMA[c] * lift[c] * (1 - signal[c])) / liftNorm; });
      cancelled = Math.min(CANCEL_MAX, (balance * returned * removedLuma) / removed);
    }
    gain /= 1 - cancelled * smoothstep(COST_LOW, COST_HIGH, liftCost) * (1 - exchangeShare);

    // A filter that needs the exchange camouflage reveals little: its
    // message is kept weaker, or it would be read without the filter.
    gain = round3(Math.min(GAIN_MAX, Math.max(GAIN_MIN, gain)) * mix(1, EXCHANGE_GAIN, exchangeShare));

    // How well the filter can separate a message from its camouflage.
    const minT = Math.min(t[0], t[1], t[2]);
    let selectivity = 'bonne';
    if (minT > 0.6) selectivity = 'nulle';
    else if (minT > 0.2) selectivity = 'faible';
    else if (share[carrier] * (1 - signal[carrier]) > (EXCHANGE_LOW + EXCHANGE_HIGH) / 2) selectivity = 'moyenne';

    const ink = '#' + channels.map((c) => hex2(linearToSrgb(1 - signal[c]))).join('');

    // Dragging a colour picker visits many colours: keep the cache small.
    if (cacheSize >= CACHE_MAX) {
      Object.keys(cache).forEach((k) => { delete cache[k]; });
      cacheSize = 0;
    }
    cacheSize++;
    cache[key] = Object.freeze({
      color: key,
      transmission: Object.freeze(t),
      signal: Object.freeze(signal),
      quiet: Object.freeze(quiet),
      level: Object.freeze(level),
      lift: Object.freeze(lift),
      liftCost: round3(liftCost),
      ink,
      gain,
      balance,
      exchange,
      selectivity,
    });
    return cache[key];
  }

  // Colour of a filter in a project (falls back to the default colour).
  function colorOf(project, filterId) {
    const colors = project && project.filterColors;
    return (colors && colors[filterId]) || C.FILTER_BY_ID[filterId].color;
  }

  // Model of a filter as configured in a project.
  function get(project, filterId) {
    return derive(colorOf(project, filterId));
  }

  const INK_NAMES = Object.freeze({
    '#00ffff': 'cyan', '#ff00ff': 'magenta', '#ffff00': 'jaune',
    '#00ff00': 'vert', '#ff0000': 'rouge', '#0000ff': 'bleu', '#000000': 'noir',
  });

  // French name of an encoding colour; in-between tints get the name of the
  // nearest pure colour followed by their code.
  function inkName(hex) {
    const key = String(hex).toLowerCase();
    if (INK_NAMES[key]) return INK_NAMES[key];
    const nearest = '#' + [1, 3, 5].map((i) => (parseInt(key.slice(i, i + 2), 16) >= 128 ? 'ff' : '00')).join('');
    return (INK_NAMES[nearest] ? INK_NAMES[nearest] + ' nuancé ' : '') + key.toUpperCase();
  }

  Chroma.FilterModel = Object.freeze({ derive, get, colorOf, inkName });
})(window);
