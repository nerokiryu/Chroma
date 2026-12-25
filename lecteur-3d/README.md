# Lecteur à fenêtres — 3D-printable reader

A reader for the A6 clue card produced by Chroma, styled as a futuristic
identity card: one body and six interchangeable front plates.

| File | Part | Opening |
|---|---|---|
| `stl/boitier.stl` | body (print one) | — |
| `stl/plaque-1-rouge.stl` | plate ROUGE | window haut gauche |
| `stl/plaque-2-vert.stl` | plate VERT | window haut droite |
| `stl/plaque-3-bleu.stl` | plate BLEU | window bas gauche |
| `stl/plaque-4-violet.stl` | plate VIOLET | window bas droite |
| `stl/plaque-5-blanc.stl` | plate BLANC | all four windows |
| `stl/plaque-6-noir.stl` | plate NOIR | none: hides the whole card |
| `stl/gabarit-filtre.stl` | cutting template for the filters | — |

The colours follow the default layout of the application. A plate is tied to
a **position**, not to a colour: if you exchange two messages in the
application, mount the other filter on the plate (or edit the `plates` table
in `lecteur.scad` to change the engraved labels).

The models have been checked numerically (closed meshes, windows over the
message regions, no interference between plate and body, a free path for the
card from the open end to the bottom, the key in the cut corner, a full floor
behind every message, the lock engaging only at the end of the stroke). They
have **not** been printed: print the body and one plate first, and adjust
`slide_gap` if the fit is too tight or too loose on your printer, `latch_h` if
the lock is too soft or too hard.

## Putting the card in and taking it out

- **In:** slide the card in from the top, under the tab of the plate, like a
  badge into its holder. The channel is 1.8 mm wider on each side at its
  entry, its floor is ramped there and the underside of the tab is chamfered,
  so the card finds its way. Push it down until it stops. With the plate
  removed, the card can also simply be laid in from the front.
- **Out:** push the card up with your thumb through the slot in the back, or
  pinch its top edge in the notch at the top (10 mm of card is uncovered
  there, front and back) and pull.
- The plate does not have to be removed to change the card, and the card does
  not have to be removed to change the plate.
- Nothing locks the card: held upside down, it can slide out of the open end.

The thumb slot sits between the two rows of messages, so the floor is solid
behind every message. It is also the window through which the secret digit
printed on the back of a card is read (see the main README): the application
draws that digit exactly behind it. If you move or resize the slot
(`thumb_w`, `thumb_y0`, `thumb_y1`), change `READER_HOLE` in `js/config.js` to
match. The pinch notch uncovers only the top strip of the card,
where the title is. The NOIR plate has no notch: it covers the card entirely,
and the card is then taken out through the back.

## Locking the plate

Pushed all the way in, a plate locks with a click. Near the top of each side
edge, a spring arm cut in the plate carries a catch that drops into a pocket of
the rail; you can see both catches in their pockets from the front. To take
the plate off, pull the tab firmly: the catches have a 45° face and give way.

- The catches only meet the rails over the last 6 mm of the stroke; before
  that the plate slides freely.
- The estimated holding force is a few newtons (roughly 300 to 600 g of pull),
  from the stiffness of an ordinary PLA print. It depends on the material and
  on the printer: for a firmer lock raise `latch_h` (and `latch_slot` with it)
  or shorten `latch_len`; for a softer one do the opposite.
- The slot behind each arm is 1.1 mm wide and lies over the body, not over the
  card: nothing of the card shows through it, also with the NOIR plate.
- The rails have no overhang along the arms (the top 17 mm): the plate is held
  down by the rest of the rails.
- PETG stands repeated bending better than PLA. If an arm breaks, the plate
  still slides and works, without the lock.

## Cutting the filters

`stl/gabarit-filtre.stl` is a cutting template: a block of exactly
**46 × 32 mm**, the size of a filter (its pocket less 0.5 mm of play on each
side), 8 mm high. The size is engraved inside it.

1. Lay the filter sheet on a cutting mat and the template on the sheet, with
   two of its sides along a corner of the sheet when possible: only two cuts
   are then needed.
2. Press on the template with your fingers **inside its rim**, which keeps
   them away from the blade.
3. Run the cutter along each wall, with the blade held upright and flat
   against it. Start and end each cut a little beyond the corners.

- The film is slippery: a strip of double-sided tape or of masking tape under
  the template, or the sheet taped to the mat, keeps the template from moving.
- Use a sharp blade and several light passes rather than one heavy one; the
  blade slowly wears the walls of a plastic template.
- The lower 0.4 mm of the walls is chamfered, so the first printed layers,
  which spread on the bed, do not make the template larger than the filter.
- All four windows have the same size by default. If you change the size of a
  region, build a template for it with `-D 'template_region=N'`.

With a Cricut cutting machine, the application gives a cut file for the same
46 × 32 mm rectangles instead (“Découpe à la Cricut”, see the main README).

## Holding the filters without glue

Each window has a pocket on the card side of the plate, 0.6 mm high, with four
corner clips over it. Cut the filter to **46 × 32 mm** (with the template above), slip two of its
corners under the clips of one short side, bow it slightly and tuck the other
two corners in. To take it out, push it from the front through the window and
pull a corner free.

- The pocket takes one or two filters of up to about 0.25 mm each. For thicker
  material raise `filter_recess` (the window frame gets thinner by as much).
- The clips need a filter that can bend: a rigid sheet cannot be slipped
  under them. With `filter_lip = 0` the plates have plain recesses again, for
  glue or tape.
- The clips cover only the corners of the pocket, never the window: the
  message area stays fully open.
- They are 0.4 mm thick and are printed as small bridges (about 7 mm), on the
  last two layers of the plate. No supports are needed, but enable bridging
  settings in the slicer if they sag.

## How it works

- The card lies in a 0.8 mm channel in the body. A triangular key fills the
  bottom-left corner of the channel and rises to the top of the rails: only a
  card whose bottom-left corner is cut (10 mm at 45°) goes all the way in. A
  card turned the wrong way stops 10 mm short and its windows do not line up.
  The reader has the same diagonal corner, so the right way round shows.
- A plate slides in from the top, over the card, between two 45° dovetail
  rails, until its tab meets the body. The tab is wider than the rails and the
  dovetail does not fit upside down, so a plate cannot be mounted the wrong
  way round. The plate has the same cut corner as the card.
- Every window is 0.5 mm larger than its message region on each side. On the
  card side of the plate, a pocket with a 2 mm ledge surrounds the window and
  holds the filter (see above).

With the filter lying on the paper, the light crosses it twice (in, then back
out). The effect is stronger than with the same filter held against a screen:
check with the “Test filtres” sheet in the reader before printing the clues.

## The look

Everything decorative is engraved 0.4 mm deep, never raised, so the parts
still print flat on the bed:

- plates: the name of the plate and a bar code on the tab, corner brackets
  around each window (outside the filter pocket, where the plate is thick), an emblem, data lines and a chip between the windows, a
  row of chevrons at the bottom (as in the machine-readable zone of a
  passport);
- body: scale marks on the rails, and on the back a frame, “C.H.R.O.M.A” over
  a row of dashes, the emblem and arrows showing which way the card goes out.

Set `artwork = false` (and `labels = false`) in `lecteur.scad` for plain parts.

## Printing

- Body: 117.6 × 157.3 × 4.4 mm. Plates: 117.6 × 164.3 × 2 mm. A 180 × 180 mm
  bed is enough.
- No supports. The STL files are already oriented: the body on its back, the
  plates with their outer (engraved) face on the bed. The engraved lines on
  those faces are bridged over 0.8 to 1.4 mm, the corner clips of the filter
  pockets over about 7 mm.
- Do not use a brim on the plates, or remove it carefully: the slots of the
  spring arms are only 1.1 mm wide and must stay open.
- 0.2 mm layers, 0.4 mm nozzle. A dark, matt filament avoids reflections
  around the windows.
- About 225 cm³ of plastic for the eight parts (8 cm³ for the cutting template,
  46 × 32 × 8 mm, printed as it is, without supports).
- The lock needs both parts: these plates do not go fully into a body
  printed from an earlier version of this model, so reprint the body too.
  Plates of an earlier version still slide into this body, without locking and
  without filter clips.

## Changing the dimensions

`lecteur.scad` is the parametric source (OpenSCAD 2021.01 or later). The
values to keep in step with the Chroma project are at the top:

| Parameter | Default | Meaning |
|---|---|---|
| `notch` | 10 | size of the cut corner, “Coin coupé” in the application (3–15) |
| `regions` | as `js/config.js` | message regions, in mm from the upper-left corner |
| `plates` | default layout | label, opened regions and pinch notch of each plate |
| `slide_gap` | 0.3 | clearance between plate and rails |
| `card_gap`, `card_pocket` | 0.3, 0.8 | clearance around the card, height of its channel |
| `funnel`, `ramp_len`, `ramp_drop` | 1.8, 6, 0.6 | widening and ramp at the entry of the channel |
| `thumb_w`, `thumb_y0`, `thumb_y1` | 24, 46, 88 | thumb slot in the back |
| `pinch_depth`, `pinch_w`, `pinch_w_top` | 10, 22, 38 | pinch notch at the top |
| `window_margin`, `filter_ledge`, `filter_recess` | 0.5, 2, 0.6 | window, ledge and height of the filter pocket |
| `filter_lip`, `filter_corner` | 0.4, 5 | thickness and size of the corner clips (0 = no clips) |
| `latch`, `latch_h`, `latch_len` | true, 0.9, 14 | plate lock: on/off, height of the catch, length of the spring arm |
| `filter_slack`, `template_h` | 0.5, 8 | play of a filter in its pocket (sets the size of the cutting template), height of the template |
| `artwork`, `labels`, `engrave` | true, true, 0.4 | engraved decoration and plate names |

The file refuses values that would let a window reach the cut corner, the edge
of the card, the pinch notch or another window, that would put the thumb slot
behind a message, that would let a clip cover a message or the slot of the
lock open onto the card, or that would leave too little material.

Regenerate the eight STL files with:

```sh
./build.sh                 # default dimensions
./build.sh -D 'notch=8'    # any parameter can be overridden
```

Set `OPENSCAD=/path/to/openscad` if the program is not on the `PATH`.
