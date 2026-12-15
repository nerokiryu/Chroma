/*
 * Chroma — Atelier d'indices
 * Windowed reader for the A6 clue card ("lecteur à fenêtres").
 *
 * One body (boîtier) and five interchangeable front plates (plaques):
 * four with a single window over one message, one with all four windows.
 *
 *   - The card drops into a pocket of the body. A triangular key fills the
 *     bottom-left corner of that pocket: only a card whose bottom-left
 *     corner is cut at 45° lies flat, which fixes the insertion orientation.
 *   - A plate slides in from the top, over the card, between two dovetail
 *     rails. Its wide tab cannot enter the rails, and its cross-section does
 *     not fit upside down, so a plate cannot be mounted the wrong way.
 *   - Each window has a shallow recess on the card side of the plate to glue
 *     or tape a piece of filter.
 *
 * Coordinates: millimetres, origin at the bottom-left corner of the card
 * (before the cut), X to the right, Y to the top, Z towards the viewer.
 * Message regions are given like in the web application (from the upper-left
 * corner of the card) and converted here.
 *
 * Everything prints without supports: the body on its back, the plates with
 * their outer face on the bed (set print_orientation = true).
 */

/* [Part] */
// Part to render
part = "assembly"; // [assembly, body, plate]
// Plate to render: 0-3 = one window, 4 = all windows
plate_index = 4; // [0:4]
// Lay the part as it must be printed (plates are turned over)
print_orientation = false;

/* [Card: must match the Chroma project] */
card_w = 105;
card_h = 148;
// Size of the 45° cut at the bottom-left corner ("Coin coupé" in the app)
notch = 10; // [3:0.5:15]
// Message regions as in js/config.js: [x, y, width, height] from the upper-left corner
regions = [
  [7, 22, 42, 28],   // 0 haut-gauche
  [56, 30, 42, 28],  // 1 haut-droite
  [7, 104, 42, 28],  // 2 bas-gauche
  [56, 112, 42, 28], // 3 bas-droite
];
// Plates: [label, regions opened]. Default layout of the application:
// rouge haut-gauche, vert haut-droite, bleu bas-gauche, violet bas-droite.
plates = [
  ["ROUGE", [0]],
  ["VERT", [1]],
  ["BLEU", [2]],
  ["VIOLET", [3]],
  ["TOUS", [0, 1, 2, 3]],
];

/* [Windows and filters] */
// Extra opening around each message region
window_margin = 0.5;
// Width of the ledge that carries the filter around a window
filter_ledge = 2;
// Depth of the filter recess (room for up to three stacked gels and tape)
filter_recess = 0.6;

/* [Plate] */
plate_t = 2;
// Plate overhang beyond the card on the left, right and bottom
plate_margin = 3;
// Vertical part of the plate edge, below the 45° dovetail
plate_land = 0.4;
// Length of the grip tab at the top
tab_len = 10;
// Chamfer of the leading edge, card side, so that the plate rides over the card
lead_in = 0.6;
// Engrave the label on the tab
labels = true;
label_size = 5.5;
label_depth = 0.4;
label_font = "DejaVu Sans:style=Bold";

/* [Body] */
floor_t = 1.6;
wall = 3;
// Depth of the card pocket (card stock, even laminated)
card_pocket = 0.6;
// Clearance around the card
card_gap = 0.3;
// Clearance between plate and rails: increase it if the plate is too tight
slide_gap = 0.3;
// Radius of the finger notch used to push the card out
finger_r = 9;
corner_r = 2;

/* [Hidden] */
$fn = 64;
e = 0.01;
deck_z = floor_t + card_pocket;       // surface the plate slides on
top_z = deck_z + plate_t;             // top of the rails, flush with the plate
slot_x0 = -plate_margin - slide_gap;  // slot footprint (plate + clearance)
slot_x1 = card_w + plate_margin + slide_gap;
slot_y0 = -plate_margin - slide_gap;
body_x0 = slot_x0 - wall;
body_x1 = slot_x1 + wall;
body_y0 = slot_y0 - wall;
body_y1 = card_h + plate_margin;      // open end of the rails
lean = plate_t - plate_land;          // horizontal run of the 45° dovetail

// Region i in model coordinates: [x0, y0, x1, y1].
function region_box(i, grow = 0) = [
  regions[i][0] - grow,
  card_h - regions[i][1] - regions[i][3] - grow,
  regions[i][0] + regions[i][2] + grow,
  card_h - regions[i][1] + grow,
];

function boxes_apart(a, b) = a[2] <= b[0] || b[2] <= a[0] || a[3] <= b[1] || b[3] <= a[1];

// Consistency checks: the same rules as the application.
assert(notch >= 3 && notch <= 15, "notch must stay between 3 and 15 mm");
assert(plate_land >= 0 && plate_land < plate_t, "plate_land must be smaller than plate_t");
assert(filter_recess < plate_t - 0.6, "filter_recess leaves too little material");
assert(label_depth < plate_t - 0.6, "label_depth leaves too little material");
for (i = [0 : len(regions) - 1]) {
  b = region_box(i, window_margin + filter_ledge);
  assert(b[0] >= 1 && b[1] >= 1 && b[2] <= card_w - 1 && b[3] <= card_h - 1,
         str("window ", i, " is too close to the edge of the card"));
  assert(b[0] + b[1] >= notch + 1, str("window ", i, " reaches the cut corner"));
  for (j = [0 : len(regions) - 1])
    if (j > i)
      assert(boxes_apart(region_box(i, window_margin + filter_ledge + 0.4),
                         region_box(j, window_margin + filter_ledge + 0.4)),
             str("windows ", i, " and ", j, " are too close"));
}

module box2d(b) {
  translate([b[0], b[1]]) square([b[2] - b[0], b[3] - b[1]]);
}

module rounded2d(b, r) {
  offset(r) offset(-r) box2d(b);
}

// Everything on the corner side of the line x + y = sum.
module corner2d(sum, x0, y0) {
  polygon([[x0, y0], [sum - y0, y0], [x0, sum - x0]]);
}

// Dovetail prism between y0 and y1: vertical land, then 45° towards the top.
// `grow` widens it (clearance), `extra` continues the slope above the top.
module dovetail(y0, y1, grow = 0, extra = 0) {
  x0 = -plate_margin - grow;
  x1 = card_w + plate_margin + grow;
  hull() {
    linear_extrude(plate_land + e) box2d([x0, y0, x1, y1]);
    translate([0, 0, plate_t + extra - e])
      linear_extrude(e) box2d([x0 + lean + extra, y0, x1 - lean - extra, y1]);
  }
}

module body() {
  union() {
    difference() {
      linear_extrude(top_z) rounded2d([body_x0, body_y0, body_x1, body_y1], corner_r);
      // Card pocket
      translate([0, 0, floor_t])
        linear_extrude(top_z)
          box2d([-card_gap, -card_gap, card_w + card_gap, card_h + card_gap]);
      // Plate slot, open at the top end
      translate([0, 0, deck_z])
        dovetail(slot_y0, body_y1 + 1, grow = slide_gap, extra = 1);
      // Finger notch behind the top edge of the card
      translate([card_w / 2, body_y1, -1]) cylinder(r = finger_r, h = top_z + 2);
    }
    // Orientation key in the bottom-left corner, as high as the rails
    translate([0, 0, floor_t - e])
      linear_extrude(top_z - floor_t + e)
        corner2d(notch - card_gap * sqrt(2), slot_x0 - e, slot_y0 - e);
  }
}

// Plate in its own frame: Z = 0 on the card side, Z = plate_t on the outside.
module plate(index) {
  label = plates[index][0];
  open = plates[index][1];
  tab_y0 = body_y1 + slide_gap;
  difference() {
    union() {
      dovetail(-plate_margin, tab_y0 + 1);
      linear_extrude(plate_t)
        rounded2d([body_x0, tab_y0, body_x1, tab_y0 + tab_len], corner_r);
    }
    // Cut corner matching the key of the body
    translate([0, 0, -1])
      linear_extrude(plate_t + 2) corner2d(notch, -plate_margin - 1, -plate_margin - 1);
    // Lead-in chamfer along the leading edge
    translate([-plate_margin - 1, -plate_margin, 0])
      rotate([90, 0, 90])
        linear_extrude(card_w + 2 * plate_margin + 2)
          polygon([[-e, -e], [lead_in, -e], [-e, lead_in]]);
    for (i = open) {
      translate([0, 0, -1])
        linear_extrude(plate_t + 2) box2d(region_box(i, window_margin));
      translate([0, 0, -e])
        linear_extrude(filter_recess + e) box2d(region_box(i, window_margin + filter_ledge));
    }
    if (labels)
      translate([card_w / 2, tab_y0 + tab_len / 2, plate_t - label_depth])
        linear_extrude(label_depth + e)
          text(label, size = label_size, font = label_font, halign = "center", valign = "center");
  }
}

module placed_plate(index) {
  if (print_orientation)
    translate([0, 0, plate_t]) rotate([180, 0, 0]) plate(index);
  else
    translate([0, 0, deck_z]) plate(index);
}

if (part == "body") {
  body();
} else if (part == "plate") {
  placed_plate(plate_index);
} else {
  color("DimGray") body();
  color("Gainsboro") translate([0, 0, deck_z]) plate(plate_index);
}
