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

The colours follow the default layout of the application. A plate is tied to
a **position**, not to a colour: if you exchange two messages in the
application, mount the other filter on the plate (or edit the `plates` table
in `lecteur.scad` to change the engraved labels).

The models have been checked numerically (closed meshes, windows over the
message regions, no interference between plate and body, a free path for the
card from the open end to the bottom, the key in the cut corner, a full floor
behind every message). They have **not** been printed: print the body and one
plate first, and adjust `slide_gap` if the fit is too tight or too loose on
your printer.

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
behind every message. The pinch notch uncovers only the top strip of the card,
where the title is. The NOIR plate has no notch: it covers the card entirely,
and the card is then taken out through the back.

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
  card side of the plate, a 0.6 mm recess with a 2 mm ledge surrounds the
  window: glue or tape the filter there. Cut the filters to **46 × 32 mm**.
  The recess takes up to three stacked gels.

With the filter lying on the paper, the light crosses it twice (in, then back
out). The effect is stronger than with the same filter held against a screen:
check with the “Test filtres” sheet in the reader before printing the clues.

## The look

Everything decorative is engraved 0.4 mm deep, never raised, so the parts
still print flat on the bed:

- plates: the name of the plate and a bar code on the tab, corner brackets
  around each window, an emblem, data lines and a chip between the windows, a
  row of chevrons at the bottom (as in the machine-readable zone of a
  passport);
- body: scale marks on the rails, and on the back a frame, “CHROMA — ATELIER
  D'INDICES”, the emblem and arrows showing which way the card goes out.

Set `artwork = false` (and `labels = false`) in `lecteur.scad` for plain parts.

## Printing

- Body: 117.6 × 157.3 × 4.4 mm. Plates: 117.6 × 164.3 × 2 mm. A 180 × 180 mm
  bed is enough.
- No supports. The STL files are already oriented: the body on its back, the
  plates with their outer (engraved) face on the bed. The engraved lines on
  those faces are bridged over 0.8 to 1.4 mm.
- 0.2 mm layers, 0.4 mm nozzle. A dark, matt filament avoids reflections
  around the windows.
- About 215 cm³ of plastic for the seven parts.
- Plates printed from the previous version of this model still fit this body,
  and these plates fit the previous body; only the new body has the open
  channel and the thumb slot.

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
| `window_margin`, `filter_ledge`, `filter_recess` | 0.5, 2, 0.6 | window and filter recess |
| `artwork`, `labels`, `engrave` | true, true, 0.4 | engraved decoration and plate names |

The file refuses values that would let a window reach the cut corner, the edge
of the card, the pinch notch or another window, that would put the thumb slot
behind a message, or that would leave too little material under an engraving.

Regenerate the seven STL files with:

```sh
./build.sh                 # default dimensions
./build.sh -D 'notch=8'    # any parameter can be overridden
```

Set `OPENSCAD=/path/to/openscad` if the program is not on the `PATH`.
