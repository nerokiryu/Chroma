# Lecteur à fenêtres — 3D-printable reader

A reader for the A6 clue card produced by Chroma: one body and five
interchangeable front plates.

| File | Part | Window |
|---|---|---|
| `stl/boitier.stl` | body (print one) | — |
| `stl/plaque-1-rouge.stl` | plate ROUGE | haut gauche |
| `stl/plaque-2-vert.stl` | plate VERT | haut droite |
| `stl/plaque-3-bleu.stl` | plate BLEU | bas gauche |
| `stl/plaque-4-violet.stl` | plate VIOLET | bas droite |
| `stl/plaque-5-toutes.stl` | plate TOUS | all four |

The colours follow the default layout of the application. A plate is tied to
a **position**, not to a colour: if you exchange two messages in the
application, mount the other filter on the plate (or edit the `plates` table
in `lecteur.scad` to change the engraved labels).

The models have been checked numerically (closed meshes, windows over the
message regions, no interference between plate and body, card pocket and key).
They have **not** been printed: print the body and one plate first, and adjust
`slide_gap` if the fit is too tight or too loose on your printer.

## How it works

- The card drops into a 0.6 mm pocket in the body. A triangular key fills the
  bottom-left corner of the pocket and rises to the top of the rails: only a
  card whose bottom-left corner is cut (10 mm at 45°) lies flat.
- A plate slides in from the top, over the card, between two 45° dovetail
  rails, until its tab meets the body. The tab is wider than the rails and the
  dovetail does not fit upside down, so a plate cannot be mounted the wrong
  way round. The plate has the same cut corner as the card.
- Every window is 0.5 mm larger than its message region on each side. On the
  card side of the plate, a 0.6 mm recess with a 2 mm ledge surrounds the
  window: glue or tape the filter there. Cut the filters to **46 × 32 mm**.
  The recess takes up to three stacked gels.
- The half-round opening at the top of the body lets you push the card out
  from behind.

With the filter lying on the paper, the light crosses it twice (in, then back
out). The effect is stronger than with the same filter held against a screen:
check with the “Test filtres” sheet in the reader before printing the clues.

## Printing

- Body: 117.6 × 157.3 × 4.2 mm. Plates: 117.6 × 164.3 × 2 mm. A 180 × 180 mm
  bed is enough.
- No supports. The STL files are already oriented: the body on its back, the
  plates with their outer (engraved) face on the bed.
- 0.2 mm layers, 0.4 mm nozzle. A dark, matt filament avoids reflections
  around the windows.
- About 190 cm³ of plastic for the six parts.

## Changing the dimensions

`lecteur.scad` is the parametric source (OpenSCAD 2021.01 or later). The
values to keep in step with the Chroma project are at the top:

| Parameter | Default | Meaning |
|---|---|---|
| `notch` | 10 | size of the cut corner, “Coin coupé” in the application (3–15) |
| `regions` | as `js/config.js` | message regions, in mm from the upper-left corner |
| `plates` | default layout | label and opened regions of each plate |
| `slide_gap` | 0.3 | clearance between plate and rails |
| `card_gap`, `card_pocket` | 0.3, 0.6 | clearance around the card, depth of its pocket |
| `window_margin`, `filter_ledge`, `filter_recess` | 0.5, 2, 0.6 | window and filter recess |
| `labels` | true | engrave the filter name on the tab |

The file refuses values that would let a window reach the cut corner, the edge
of the card or another window.

Regenerate the six STL files with:

```sh
./build.sh                 # default dimensions
./build.sh -D 'notch=8'    # any parameter can be overridden
```

Set `OPENSCAD=/path/to/openscad` if the program is not on the `PATH`.
