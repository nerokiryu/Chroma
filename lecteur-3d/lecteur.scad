/*
 * Chroma — Atelier d'indices
 * Windowed reader for the A6 clue card ("lecteur à fenêtres"), styled as a
 * futuristic identity card.
 *
 * One body (boîtier) and six interchangeable front plates (plaques):
 * four with a single window over one message, one with all four windows and
 * one without any opening.
 *
 *   - The card slides into the body from the open top end, under the plate,
 *     like a badge into its holder. The channel is wider at its entry and
 *     its floor is ramped there. With the plate removed, the card can also
 *     be laid in from the front.
 *   - A thumb slot through the back lets the card be pushed out, and a
 *     notch at the top, through body and plate, exposes its top edge so it
 *     can be pinched and pulled.
 *   - A triangular key fills the bottom-left corner of the channel: only a
 *     card whose bottom-left corner is cut at 45° goes all the way in, which
 *     fixes the insertion orientation. The outline of the reader has the
 *     same diagonal corner, so the orientation is visible from outside.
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
 * their outer face on the bed (set print_orientation = true). The artwork is
 * engraved, never raised, so those faces stay flat on the bed.
 */

/* [Part] */
// Part to render
part = "assembly"; // [assembly, body, plate]
// Plate to render: 0-3 = one window, 4 = all windows, 5 = no opening
plate_index = 4; // [0:5]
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
// Plates: [label, regions opened, pinch notch at the top]. Default layout of
// the application: rouge haut-gauche, vert haut-droite, bleu bas-gauche,
// violet bas-droite. BLANC opens all four windows, NOIR hides the whole card.
plates = [
  ["ROUGE", [0], true],
  ["VERT", [1], true],
  ["BLEU", [2], true],
  ["VIOLET", [3], true],
  ["BLANC", [0, 1, 2, 3], true],
  ["NOIR", [], false],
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

/* [Body] */
floor_t = 1.6;
wall = 3;
// Height of the card channel under the plate (card stock, even laminated or curled)
card_pocket = 0.8;
// Clearance around the card once it is fully in
card_gap = 0.3;
// Clearance between plate and rails: increase it if the plate is too tight
slide_gap = 0.3;

/* [Card access] */
// Widening of the card channel at its open end, on each side
funnel = 1.8;
// Length over which the channel narrows down to card_gap
funnel_len = 14;
// Ramp of the floor at the entry of the channel: length and drop
ramp_len = 6;
ramp_drop = 0.6;
// Thumb slot through the back: width, lower and upper end (from the bottom edge of the card)
thumb_w = 24;
thumb_y0 = 46;
thumb_y1 = 88;
// Pinch notch at the top: height of card left uncovered, width at its bottom, width at the top of the tab
pinch_depth = 10;
pinch_w = 22;
pinch_w_top = 38;
// Chamfer of the edges the card slides over
rim = 0.8;

/* [Style] */
// Engraved decoration (brackets, chevrons, emblem, scale marks, back markings)
artwork = true;
// Engrave the plate name on the tab
labels = true;
// Depth and line width of the engravings
engrave = 0.4;
line = 0.8;
label_size = 5;
label_font = "DejaVu Sans:style=Bold";
// Thickness of the diagonal wall along the cut corner of the card
corner_wall = 5;
// Small 45° clip of the other outer corners, large one on the tab
clip = 2;
tab_clip = 6;
// Chamfer of the outer edges: front face, and face lying on the print bed
edge = 0.5;
foot = 0.3;
// Chamfer of the tab on the card side: guides the card under it
tab_grip = 0.8;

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
body_y1 = card_h + plate_margin;      // open end of the rails and of the card channel
tab_y0 = body_y1 + slide_gap;
tab_y1 = tab_y0 + tab_len;
lean = plate_t - plate_land;          // horizontal run of the 45° dovetail
mid_x = card_w / 2;
key_sum = notch - card_gap * sqrt(2); // the key fills x + y < key_sum
// Leg of the diagonal outer corner, parallel to the cut of the card
corner_leg = key_sum - corner_wall * sqrt(2) - body_x0 - body_y0;
pinch_y0 = card_h - pinch_depth;

// Region i in model coordinates: [x0, y0, x1, y1].
function region_box(i, grow = 0) = [
  regions[i][0] - grow,
  card_h - regions[i][1] - regions[i][3] - grow,
  regions[i][0] + regions[i][2] + grow,
  card_h - regions[i][1] + grow,
];

function boxes_apart(a, b) = a[2] <= b[0] || b[2] <= a[0] || a[3] <= b[1] || b[3] <= a[1];

// Half width of the pinch notch at height y.
function pinch_half(y) = (pinch_w + (pinch_w_top - pinch_w) * (y - pinch_y0) / (tab_y1 - pinch_y0)) / 2;

// Box with 45° clipped corners, counter-clockwise; c = [bottom-left, bottom-right, top-right, top-left].
function clipped(b, c) = concat(
  c[0] > 0 ? [[b[0], b[1] + c[0]], [b[0] + c[0], b[1]]] : [[b[0], b[1]]],
  c[1] > 0 ? [[b[2] - c[1], b[1]], [b[2], b[1] + c[1]]] : [[b[2], b[1]]],
  c[2] > 0 ? [[b[2], b[3] - c[2]], [b[2] - c[2], b[3]]] : [[b[2], b[3]]],
  c[3] > 0 ? [[b[0] + c[3], b[3]], [b[0], b[3] - c[3]]] : [[b[0], b[3]]]
);

// Consistency checks: the same rules as the application.
assert(notch >= 3 && notch <= 15, "notch must stay between 3 and 15 mm");
assert(plate_land >= 0 && plate_land < plate_t, "plate_land must be smaller than plate_t");
assert(engrave + filter_recess <= plate_t - 0.8, "filter_recess and engrave leave too little material in the plate");
assert(engrave + ramp_drop <= floor_t - 0.5, "engrave and ramp_drop leave too little material in the floor");
assert(card_gap + funnel <= plate_margin + slide_gap - 0.8, "funnel leaves no ledge for the plate");
assert(corner_leg >= clip && corner_leg < 40, "corner_wall does not fit the cut corner");
assert(thumb_y1 - thumb_y0 >= thumb_w, "the thumb slot must be at least as long as it is wide");
for (i = [0 : len(regions) - 1]) {
  b = region_box(i, window_margin + filter_ledge);
  assert(b[0] >= 1 && b[1] >= 1 && b[2] <= card_w - 1 && b[3] <= card_h - 1,
         str("window ", i, " is too close to the edge of the card"));
  assert(b[0] + b[1] >= notch + 1, str("window ", i, " reaches the cut corner"));
  assert(b[3] + 2 <= pinch_y0 || b[2] + 2 <= mid_x - pinch_w_top / 2 || b[0] - 2 >= mid_x + pinch_w_top / 2,
         str("window ", i, " is too close to the pinch notch"));
  // No hole behind a message: the paper stays supported and no light comes through it.
  assert(boxes_apart(region_box(i, 1), [mid_x - thumb_w / 2, thumb_y0, mid_x + thumb_w / 2, thumb_y1]),
         str("the thumb slot lies behind message ", i));
  for (j = [0 : len(regions) - 1])
    if (j > i)
      assert(boxes_apart(region_box(i, window_margin + filter_ledge + 0.4),
                         region_box(j, window_margin + filter_ledge + 0.4)),
             str("windows ", i, " and ", j, " are too close"));
}

/* ---- 2D shapes ---- */

module box2d(b) {
  translate([b[0], b[1]]) square([b[2] - b[0], b[3] - b[1]]);
}

// Everything on the corner side of the line x + y = sum.
module corner2d(sum, x0, y0) {
  polygon([[x0, y0], [sum - y0, y0], [x0, sum - x0]]);
}

// Outline of the body: the bottom-left corner follows the cut of the card.
module body2d() {
  polygon(clipped([body_x0, body_y0, body_x1, body_y1], [corner_leg, clip, 0, 0]));
}

module tab2d() {
  polygon(clipped([body_x0, tab_y0, body_x1, tab_y1], [0, 0, tab_clip, clip]));
}

// Card channel, open and wider at the top end.
module channel2d() {
  slope = funnel / funnel_len;
  y_end = body_y1 + 1;
  wide = card_gap + funnel + slope;
  polygon([
    [-card_gap, -card_gap], [card_w + card_gap, -card_gap],
    [card_w + card_gap, body_y1 - funnel_len], [card_w + wide, y_end],
    [-wide, y_end], [-card_gap, body_y1 - funnel_len],
  ]);
}

module thumb2d() {
  hull() for (y = [thumb_y0 + thumb_w / 2, thumb_y1 - thumb_w / 2])
    translate([mid_x, y]) circle(d = thumb_w);
}

// Notch that uncovers the top edge of the card; it widens towards the top.
module pinch2d() {
  y_end = tab_y1 + 4;
  offset(r = 1.5) offset(delta = -1.5)
    polygon([
      [mid_x - pinch_half(pinch_y0), pinch_y0], [mid_x + pinch_half(pinch_y0), pinch_y0],
      [mid_x + pinch_half(y_end), y_end], [mid_x - pinch_half(y_end), y_end],
    ]);
}

// Outline of a shape as a line of width w, inside it.
module stroke(w) {
  difference() {
    children();
    offset(delta = -w) children();
  }
}

// "<" of height h and depth w, drawn with a stroke of horizontal width s.
module chevron(h, w, s) {
  polygon([[0, h / 2], [w, h], [w + s, h], [s, h / 2], [w + s, 0], [w, 0]]);
}

module chevron_row(x0, x1, y) {
  for (x = [x0 : 4.2 : x1]) translate([x, y]) chevron(3.2, 1.6, 1);
}

// Hexagonal emblem.
module emblem2d(r) {
  stroke(line * 1.15) circle(r, $fn = 6);
  stroke(line * 1.15) circle(r * 0.56, $fn = 6);
  circle(r * 0.2, $fn = 6);
}

/* ---- 3D helpers ---- */

// Extrusion of a convex outline to height h, with chamfered bottom and top edges.
module slab(h, c_bottom, c_top) {
  hull() {
    linear_extrude(e) offset(delta = -c_bottom) children();
    translate([0, 0, c_bottom]) linear_extrude(h - c_bottom - c_top) children();
    translate([0, 0, h - e]) linear_extrude(e) offset(delta = -c_top) children();
  }
}

// Chamfer around a convex opening, on the face at z = 0; dir = 1 widens the
// opening upwards from z = -c, dir = -1 downwards from z = c.
module rim_cut(c, dir = 1) {
  hull() {
    translate([0, 0, -dir * c]) linear_extrude(e, center = true) children();
    linear_extrude(e, center = true) offset(delta = c) children();
  }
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

/* ---- Artwork (engraved) ---- */

// Back of the body. It is seen from behind, so the text is mirrored.
module back_art2d() {
  // Kept clear of the chamfered rim of the pinch notch
  difference() {
    stroke(line) offset(delta = -4) body2d();
    offset(delta = rim + 1.2) pinch2d();
  }
  translate([mid_x, 124]) mirror([1, 0, 0])
    text("CHROMA", size = 9, font = label_font, halign = "center", valign = "center", spacing = 1.12);
  translate([mid_x, 112.5]) mirror([1, 0, 0])
    text("ATELIER D'INDICES", size = 4.2, font = label_font, halign = "center", valign = "center", spacing = 1.1);
  // The thumb slot, and the way the card goes out
  stroke(line) offset(r = 3.2) thumb2d();
  for (k = [0 : 1])
    translate([mid_x - 4.5, thumb_y1 + 9 + 4.2 * k]) rotate(-90) chevron(9, 3, 1.1);
  translate([mid_x, 26]) emblem2d(9);
  chevron_row(notch + 12, card_w - 8, 7);
}

// Scale marks on the rails and on the bottom wall.
module ticks2d() {
  function long(v) = v % 10 == 0 ? 2.4 : 1.4;
  for (y = [0 : 5 : body_y1 - 3])
    if (y > body_y0 + corner_leg + 2) {
      translate([body_x0 + 0.9, y - 0.3]) square([long(y), 0.6]);
      translate([body_x1 - 0.9 - long(y), y - 0.3]) square([long(y), 0.6]);
    }
  for (x = [0 : 5 : body_x1 - clip - 3])
    if (x > body_x0 + corner_leg + 2)
      translate([x - 0.3, body_y0 + 0.9]) square([0.6, long(x)]);
}

// Corner brackets around a window.
module brackets2d(b, gap = 1.2, arm = 6) {
  outer = gap + line;
  intersection() {
    difference() {
      box2d([b[0] - outer, b[1] - outer, b[2] + outer, b[3] + outer]);
      box2d([b[0] - gap, b[1] - gap, b[2] + gap, b[3] + gap]);
    }
    for (x = [b[0] - outer, b[2] + outer - arm]) for (y = [b[1] - outer, b[3] + outer - arm])
      translate([x, y]) square(arm);
  }
}

// Contact pad of a smart card.
module chip2d(w, h) {
  difference() {
    union() {
      stroke(0.7) offset(r = 1.5) offset(delta = -1.5) square([w, h]);
      for (x = [w / 3, 2 * w / 3]) translate([x - 0.35, 0]) square([0.7, h]);
      translate([0, h / 2 - 0.35]) square([w, 0.7]);
    }
    translate([w / 2 - 2.6, h / 2 - 2.1]) square([5.2, 4.2]);
  }
  translate([w / 2 - 2.6, h / 2 - 2.1]) stroke(0.7) square([5.2, 4.2]);
}

// Identity-card layout between the two rows of windows: emblem, data lines, chip.
module identity2d() {
  translate([22, 71]) emblem2d(10);
  lines = [[80, 44], [74, 28], [68, 36], [62, 20]];
  for (l = lines) {
    translate([38, l[0] - 0.8]) square(1.6);
    translate([41.5, l[0] - 0.5]) square([l[1], 1]);
  }
  translate([86, 55]) chip2d(13, 11);
}

// Bar code on the right of the tab.
module barcode2d() {
  bars = [[0, 1.2], [2.1, 0.6], [3.6, 0.6], [5.1, 1.4], [7.4, 0.6], [8.9, 1], [10.8, 0.6], [12.3, 1.4],
          [14.6, 0.8], [16.3, 0.6], [17.8, 1.2], [19.9, 0.6], [21.4, 1], [23.3, 0.6], [24.8, 1.4]];
  for (b = bars)
    translate([mid_x + pinch_half(tab_y1) + 5 + b[0], tab_y0 + 2.2]) square([b[1], tab_len - 4.4]);
}

// Outer face of a plate.
module front_art2d(index) {
  if (labels)
    translate([(body_x0 + clip + mid_x - pinch_half(tab_y1)) / 2, tab_y0 + tab_len / 2])
      text(plates[index][0], size = label_size, font = label_font, halign = "center", valign = "center", spacing = 1.08);
  if (artwork) {
    barcode2d();
    for (i = plates[index][1]) brackets2d(region_box(i, window_margin));
    // The same on every plate, and never over a filter recess
    difference() {
      union() {
        identity2d();
        chevron_row(notch + 4, card_w - 3, -0.3);
      }
      for (i = [0 : len(regions) - 1]) box2d(region_box(i, window_margin + filter_ledge + 0.6));
    }
  }
}

/* ---- Parts ---- */

module body() {
  difference() {
    union() {
      difference() {
        slab(top_z, foot, edge) body2d();
        // Card channel, open at the top end
        translate([0, 0, floor_t]) linear_extrude(top_z) channel2d();
        // Ramp of the floor at the entry of the channel
        intersection() {
          translate([body_x0, body_y1 - ramp_len, floor_t])
            rotate([90, 0, 90])
              linear_extrude(body_x1 - body_x0)
                polygon([[0, e], [ramp_len + 1, e], [ramp_len + 1, -ramp_drop * (ramp_len + 1) / ramp_len]]);
          translate([0, 0, -1]) linear_extrude(top_z + 2) channel2d();
        }
        // Plate slot, open at the top end
        translate([0, 0, deck_z])
          dovetail(slot_y0, body_y1 + 1, grow = slide_gap, extra = 1);
      }
      // Orientation key in the bottom-left corner, as high as the rails
      intersection() {
        translate([0, 0, floor_t - e])
          linear_extrude(top_z - floor_t + e) corner2d(key_sum, slot_x0 - e, slot_y0 - e);
        slab(top_z, foot, edge) body2d();
      }
    }
    // Thumb slot and pinch notch, with a chamfer on the side the card slides over
    translate([0, 0, -1]) linear_extrude(top_z + 2) {
      thumb2d();
      pinch2d();
    }
    translate([0, 0, floor_t]) {
      rim_cut(rim) thumb2d();
      rim_cut(rim) pinch2d();
    }
    if (artwork) {
      translate([0, 0, -e]) linear_extrude(engrave + e) back_art2d();
      translate([0, 0, top_z - engrave]) linear_extrude(engrave + e) ticks2d();
    }
  }
}

// Plate in its own frame: Z = 0 on the card side, Z = plate_t on the outside.
module plate(index) {
  open = plates[index][1];
  notched = len(plates[index]) > 2 ? plates[index][2] : true;
  difference() {
    union() {
      dovetail(-plate_margin, tab_y0 + 1);
      slab(plate_t, tab_grip, edge) tab2d();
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
    if (notched) {
      translate([0, 0, -1]) linear_extrude(plate_t + 2) pinch2d();
      rim_cut(rim, -1) pinch2d();
    }
    if (labels || artwork)
      translate([0, 0, plate_t - engrave]) linear_extrude(engrave + e) front_art2d(index);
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
