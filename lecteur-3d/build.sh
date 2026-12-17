#!/usr/bin/env bash
# Regenerates the STL files of the reader from lecteur.scad.
# Needs OpenSCAD 2021.01 or later: ./build.sh [-D 'notch=8' ...]
set -euo pipefail

cd "$(dirname "$0")"
OPENSCAD="${OPENSCAD:-openscad}"
mkdir -p stl

render() {
  local out="$1"
  shift
  "$OPENSCAD" -o "stl/$out" --export-format binstl -D 'print_orientation=true' "$@" lecteur.scad
  echo "stl/$out"
}

render boitier.stl -D 'part="body"' "$@"
render gabarit-filtre.stl -D 'part="template"' "$@"

names=(rouge vert bleu violet blanc noir)
for i in "${!names[@]}"; do
  render "plaque-$((i + 1))-${names[$i]}.stl" -D 'part="plate"' -D "plate_index=$i" "$@"
done
