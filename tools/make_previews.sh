#!/bin/sh
# make_previews.sh - everything under preview/ in one go (needs node, python3 with Pillow / numpy / playwright, Chrome):
#   1. the scenes, drawn with the real shaders      -> preview/<scene>.png, a few *_zones.png, startup.png
#   2. the zone check on the same scenes (and half way between any two looks)
#   3. the side-by-side with the APEX prototype      -> preview/compare_<mode>.png, compare_all.png
#      (only if the prototype's reference shots are there: REF_DIR, default /home/claude/ref_shots)
#   4. preview/index.html
set -e
cd "$(dirname "$0")/.."
node tools/pack_shaders.js
node tools/make_preview.js
node tools/make_preview.js --morphs
python3 -I tools/zone_check.py
python3 -I tools/zone_check.py --file scenes_morph.json
python3 -I tools/render.py
REF="${REF_DIR:-/home/claude/ref_shots}"
if [ -f "$REF/meta.json" ]; then
  node tools/make_ref_scenes.js cruise_day
  rm -rf tools/generated/ref_full
  NSK_SCENES=tools/generated/scenes_ref.json NSK_OUT="${TMPDIR:-/tmp}/nsk_ref_small" NSK_NO_ZONES=1 python3 -I tools/render.py --full tools/generated/ref_full
  REF_DIR="$REF" python3 -I tools/make_compare.py
else
  echo "no reference shots in $REF: the compare_*.png sheets are kept as they are"
fi
node tools/make_page_preview.js
node tools/make_preview_html.js
