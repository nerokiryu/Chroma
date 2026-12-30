# Chroma — Atelier d’indices

French-language, fully client-side tool that hides four secret messages at four
locations of **one** continuous A6 camouflage image (105 × 148 mm) for the
murder mystery game “Couleurs & Caste”. Players reveal the clues with physical
colour filters (Rouge, Vert, Bleu, Violet) and a windowed reader.

A project holds up to four such images, one per tab, and can print them
together on one A4 sheet. The back of each card can carry a secret digit that
only shows through the opening in the back of the reader.

## Running

No build step, no dependency, no network access.

- Open [index.html](./index.html) in a recent browser, **or**
- serve the folder: `python3 -m http.server 8000`, then open
  <http://localhost:8000/>.

The folder can be deployed as-is on any static host.

## Images of a project (tabs)

The tab bar above the editor lists the images of the project (one to four).

- Each image has its own title, reference, four messages (text, filter,
  position, encoding colour), camouflage seed, secret digit, colour and
  reference of the back. The “Corrigé
  MJ”, the “Test filtres” sheet, the “Verso” and the PNG/SVG exports are those
  of the selected tab.
- The filter colours, the per-filter sliders, the camouflage density, the
  contrast and the corner cut describe the physical material and are shared by
  all the images: tuning a filter once applies to every card.
- “Ajouter une image” creates a tab modelled on the selected image: same
  title, filters, positions, encoding colours and colour of the back, the
  next reference numbers (`IND-001` → `IND-002`, and `A-01` → `A-02` on the
  back), a new camouflage pattern and empty messages.
  “Supprimer cette image” removes the selected tab after confirmation.
- The JSON project holds all the images and the shared settings; “Nouveau
  projet” goes back to a single example image.

## Secret digit on the back (“Verso”)

Each image can carry a secret digit (1–9) on its back. With the card in the
reader, only that digit shows through the opening in the back of the reader
(its thumb slot, 24 × 42 mm).

- Type the digit in “Verso de la carte” and open the “Verso” preview.
  “Afficher la fenêtre du lecteur” darkens everything the reader hides; that
  guide is never exported or printed.
- The back is covered with long curves, all drawn with the same 0.3 mm pen.
  The digit is not drawn as such: it is the figure that one to three of
  those curves make where they cross each other or bend, exactly behind the
  opening. The corner of a 1 or a 7 is one curve bending sharply, a 4 is two
  curves (one bends from the slope into the bar, the stem crosses it), an 8
  is two S-shaped curves that cross three times, a 6 is one curve that rolls
  across itself. Each of these curves then carries on across the page like
  any other.
- The digit is large (21 to 32 mm high), at a size, width and tilt (up to
  8°) that change from card to card.
- To read it, look in the opening for sharp corners and loops: the other
  curves there have none. No curve from elsewhere runs within 25° of a
  straight stretch of the digit, and at most five cross it.
- Fake digits made the same way fill the rest of the page: never the secret
  one and never twice the same, so with eight of them every digit from 1 to 9
  is on the page once.
- Close to half of the other curves roll on their way: closed loops, bowls,
  hooks and S-bends that are not digits.
- There is no 0: two bowed curves that cross twice make one by chance, all
  over the page.
- The real digit stays 2.5 mm inside the opening; fake digits and curls stay
  at least 3 mm outside it, because the two sides of a printed sheet never
  register exactly.
- Settings, in “Camouflage et contraste”, for all the images: the number of
  fake digits (0–8), the number of curves (0–120, 60 by default; more blends
  the digit better and makes it slower to read) and “Verso : visibilité des
  chiffres” (0–100 %, 0 % by default). Above 0 %, a curve is drawn heavier,
  up to 0.75 mm, where it forms a digit or a curl: a fallback if the digit
  cannot be read on your prints, at the price of being easier to spot.
- The drawing follows the seed of the image.
- **Colour of the back** (“Couleur des courbes”, per card): the whole back,
  curves and reference, is drawn with one ink: black (the default), red,
  green, blue or violet. These are fixed inks, dark enough for a 0.3 mm line
  (contrast of at least 5:1 on white), named after the filters; they are not
  the measured colours of the filters. The back is read without a filter. A
  printer renders a fine coloured line less sharply than a black one: check
  on a print.
- **Reference of the back** (“Référence du verso”, per card): a letter, a
  hyphen and two digits, such as `A-01` or `B-06`. Typing is shaped that way
  (`b06` gives `B-06`); an unfinished reference is not kept. It is printed
  at the bottom left of the back, in the colour of the curves. Without one,
  the back shows the reference of the front, as before.
- The “Corrigé MJ” recalls the digit and, in its footer, the reference and
  the colour of the back.
- Older projects: a two-digit number keeps its first digit and a 0 is
  removed; the application says so when it opens the file.

An opening cannot decode anything: it only frames a part of the page. Without
the reader, a player sees several digits among the loops and cannot tell
which one counts;
someone who knows where the opening is can find the right one. Use it for a
game code, not for anything that must stay secret. The position of the opening
is `READER_HOLE` in `js/config.js` and must match `thumb_w`, `thumb_y0` and
`thumb_y1` in `lecteur-3d/lecteur.scad`.

## Printing (A4 paper)

“Imprimer / PDF” prints the front and the back of the cards: “Recto verso”
is ticked by default and adds a second page with the backs. It offers three
layouts:

| Layout | Page | Content |
|---|---|---|
| Feuille A4 — 4 images joueurs (default) | 210 × 297 mm | the player images of the tabs, 2 × 2, no wasted paper; page 2: their backs, mirrored |
| Feuille A4 — 1 exemplaire | 210 × 297 mm | one centred copy of the selected image, with crop marks; page 2: its back, at the same place |
| Page A6 | 105 × 148 mm | one full-page copy of the selected image; page 2: its back |

Untick “Recto verso” to print one side only: that of the selected tab
(“Image codée” or “Verso”). The organizer sheet and the calibration sheet
have no back and always print one page.

The 2 × 2 sheet takes the images in tab order (upper left, upper right, lower
left, lower right) and repeats them until the sheet is full: four images give
one card each, two images two cards each, three images a second copy of the
first one, and a single image four copies.

For two-sided printing, turn on duplex printing with **flip on long edge**:
each back then falls behind its own front. Without automatic duplex, print
page 1, put the sheet back turned over on its long edge and print page 2 (or,
with “Recto verso” unticked, print each side from its own tab).

Always print at **100 %** (“Taille réelle”), margins “Aucune”. Cut the 4-up
sheet along the two dashed lines printed between the cards (the middle of the
sheet in both directions; only this layout has them), then cut the bottom-left corner of each
card along the dashed guide. The corner size (3–15 mm, 10 by default) must
match the notch of the physical reader.

## Cutting with a Cricut

“Découpe à la Cricut” downloads two cut files (SVG) for Cricut Design Space.
They hold shapes to cut and no image: Chroma prints, the machine only cuts
(no Print Then Cut, which is limited to two cards per A4 sheet and to one
side). The accuracy is that of the position of the sheet on the mat, about
1 mm. **These files have not been tried in Design Space or on a machine:**
cut a draft first. The step-by-step instructions are in the application
(“Mode d’emploi”, “Découper avec une Cricut”).

- **Cards** (`chroma-decoupe-cartes-coin-10mm.svg`): the cuts of the 2 × 2
  sheet, front side up: the two lines between the cards and the corner of
  each card, at the current corner size. Once imported it must measure
  21 × 29.07 cm. Design Space places it at the top left of the cutting area,
  6.35 mm (¼ in) inside the mat grid; the sheet goes with its top edge on
  the top line of the grid and its left edge 6.35 mm right of the left line.
- A Cricut does not cut within 6.35 mm of the edge of the grid and an A4
  sheet is too long to be moved down by as much on a 12 × 12 in mat, so the
  line between the two columns starts 6.35 mm below the top of the sheet:
  finish it with scissors. Every other cut is complete.
- **Filters** (`chroma-decoupe-filtres-x4.svg`): 1 to 24 rectangles of
  46 × 32 mm, the size of the filter pockets of the reader, in rows of four.
- Design Space only cuts closed shapes reliably, so each cutting line is a
  closed slit 0.2 mm wide: the blade passes twice, side by side.
- The size is written in millimetres and the coordinates in points
  (1/72 in). If Design Space imports a file at another size, set the width
  with the proportions locked.

## Reader (3D print)

`lecteur-3d/` holds a printable reader for the card, styled as a futuristic
identity card: a body with a key for the cut corner, and six sliding front
plates (one window per message, the BLANC plate with all four windows and the
closed NOIR plate that hides the whole card). The card slides in from the top, under the
plate; a thumb slot in the back and a notch at the top take it out again. A
plate locks with a click when it is pushed all the way in, and the filters are
held in the windows by corner clips, without glue; a cutting template gives
their size. The STL files are ready to print; the
parametric source is `lecteur-3d/lecteur.scad`. See
[lecteur-3d/README.md](./lecteur-3d/README.md). If you change the corner size
in the application, set the same `notch` in that file and regenerate the STL
files.

## Filter colours and intensity

There are four filters, each with one message and one region of the sheet
(upper left, upper right, lower left, lower right). Their colours are part of
the project and can be edited in the “Filtres : couleur et intensité” panel
(colour picker or hex code, plus a reset button). Defaults:

| Filter | Colour |
|---|---|
| Rouge | `#FF1C10` (assumed: no measured value was supplied) |
| Vert (true green gel) | `#00A651` |
| Bleu | `#345074` |
| Violet | `#7F14D2` |

Up to project version 14 there was a fifth filter (orange, then yellow; its
internal id stayed `orange`) with a fifth region in the centre of the sheet.
Up to version 15 a project was a single image. Project files of all those
versions still open; an older one becomes a one-image project. For the files
with five filters, the message of that filter is
dropped (or, if no message used it, the message placed in the centre), a
message left in the centre takes the position this frees, and the application
tells the organiser what was removed, including the dropped text.

Everything else is derived from that colour by `js/filter-model.js`: the
simulated transmission, the channels the message ink removes (hence the
suggested encoding colour), which channels are kept free of camouflage, the
message strength and a selectivity rating shown next to each filter. A message
that still uses the suggested colour follows it when its filter colour changes;
a custom encoding colour is kept.

The derivation is continuous: a small colour change gives a small change of the
encoding, and moving from one filter family to another (for instance from blue
to turquoise) blends gradually from one scheme to the other. Only the
proportions of red, green and blue matter, so a lighter or darker variant of
the same hue gives the same encoding; the panel shows the estimated
transmission of each filter so every edit is visible.

Judging a filter colour by eye is unreliable, especially for a pale filter. The
same panel has a measuring tool (“Mesurer un filtre … contre l’écran”): for
each screen primary, the filter (or a stack of filters) is held over the left
half of a band and the right half is dimmed with a slider until both halves
look equally dark. The three transmissions give the colour to apply to the
chosen filter, and the tool says whether the filter is selective enough. A
pale filter can be made selective by stacking several layers of it, or another
filter that stops the colour it lets through. The measurement holds for
on-screen tests; printed inks behave differently.

Each filter also has two sliders:

- **Intensité du message** (40–150 %) scales the strength of the messages
  assigned to it. Defaults: 100 %, except vert at 130 %. Above 100 %, a filter that is
  not fully selective (bleu) also gives up the luminance compensation that costs it
  contrast through the filter: the text reads better through the filter and
  shows more without it.
- **Camouflage sous le message** is the amount of camouflage kept inside the
  message zone. From 0 to 100 % it scales the standard camouflage: a real
  filter always lets through part of the colours it should stop, and that
  residue covers the text; lowering this setting removes it, at the price of
  a message that is easier to guess without the filter. For a weakly
  selective filter (bleu) the slider goes up to 200 %: above 100 % the
  “exchange” pattern described below is reinforced, which hides the text
  better without the filter but stays partly visible through it. Default:
  100 % for every filter.

## How the encoding works

Each message is drawn in a light tint complementary to its filter (with the
default colours: cyan for red, magenta for green, yellow for blue, green for
violet):

1. Around a message, the colour channels its filter lets through are kept free
   of camouflage, inside an irregular feathered zone (no rectangle). Two
   neighbouring zones do not mix: each point belongs to the zone of the
   nearest message, across a narrow wavy border marked by a thin seam of
   plain camouflage, and a zone never reaches into another message's area.
2. The other channels carry dense camouflage: decoy pseudo-text in the same
   font and size as the messages, fine intersecting strokes, colour blotches.
3. The luminance removed by the letters is given back in the channels the
   filter blocks, so they do not show as darker or paler silhouettes. The green
   message cannot be balanced that way (green carries most of the luminance):
   it is never lightened and its red and blue channels are left untouched.
   Instead, the green of its whole zone is printed slightly darker, which
   shrinks the brightness step of the letters without the filter and leaves
   their contrast through the filter unchanged.

A channel carries less camouflage the more its filter lets it through, even
when it holds little luminance (blue through a turquoise filter): coloured
camouflage in such a channel stays visible through the real filter.

A filter that is not fully selective (the default slate blue) lets a second
bright channel through. That channel gets an “exchange”
camouflage, balanced against the message channel so that it keeps the same
brightness through the filter but changes the hue without it. It is drawn as
pseudo-text of the size of the messages, most of it shifted the same way as
real letters, and the luminance compensation of the letters goes into that
same channel: without the filter the letters have the hue and brightness of
the decoys around them. Through the filter only the colour of the pattern
remains, and the letters stand out by their brightness. The standard amount
is small, because that colour pattern survives the filter; the camouflage
slider of such a filter can reinforce it when nothing else hides the text.
Such a filter cannot both hide a message well and reveal it cleanly: the two
per-filter sliders move along that trade-off.

The filter preview multiplies the **actual encoded pixels** by an approximate
ideal filter derived from the filter colour; it never uses a plaintext layer.
It is an approximation: real performance depends on the printer, paper, inks
and filter material. Use the “Test filtres” sheet and the calibration steps in
“Mode d’emploi” before printing the real clues.

## Plaintext

- Player exports (PNG, SVG, print/PDF of “Image codée” and “Test filtres”) are
  a single flattened raster: no selectable text.
- The JSON project and the “Corrigé MJ” contain the messages in clear, on
  purpose. Keep them for the organizers.

## Source layout

| File | Role |
|---|---|
| `index.html`, `css/app.css` | interface (French copy), print styles |
| `js/config.js` | page geometry, regions, default filter colours, density levels, demo content |
| `js/filter-model.js` | encoding and simulation parameters derived from a filter colour |
| `js/random.js` | seeded PRNG and value noise |
| `js/project.js` | project model (version 21: shared `filterColors`, `intensity`, `camouflage`, density, contrast, corner cut and `verso`, plus `images`, each with its `secret`, `versoColor` and `versoReference`), validation, migration, JSON, localStorage |
| `js/layout.js` | text wrapping and font fitting inside a region |
| `js/sheet.js` | A6 outline, 45° corner cut, cutting guide (also mirrored, for the back) |
| `js/verso.js` | back of the card: secret digit and fake digits made of long curves that cross and bend, rolling and random curves |
| `js/encoder.js` | camouflage layers and hidden-message encoding |
| `js/solution.js` | organizer answer sheet (messages and secret digit) |
| `js/filters.js` | filter simulation and optional on-screen contrast boost |
| `js/exporters.js` | PNG (with pHYs), SVG, print layouts, cut files for a Cricut |
| `js/app.js` | UI wiring, image tabs, cached two-stage preview |
| `lecteur-3d/` | 3D-printable reader: OpenSCAD source, build script, STL files |

Tuning knobs for the encoding are the `DENSITY_LEVELS` table in `js/config.js`
and the constants at the top of `js/filter-model.js` and `js/encoder.js`.
