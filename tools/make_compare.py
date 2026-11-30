#!/usr/bin/env python3
"""
make_compare.py - the comparison sheets: the APEX web prototype (top) and this app's own render (bottom), same state, same size.
  preview/compare_<mode>.png   one per mode (cruise, day)
  preview/compare_all.png      the six modes in one picture
The prototype pictures are the reference shots in REF_DIR (default /home/claude/ref_shots); the app pictures are the full 1920x720
renders of tools/generated/scenes_ref.json (tools/make_ref_scenes.js) from tools/render.py --full, WITHOUT the hood cut, so
the two are directly comparable. The prototype shows BMW-side content (navigation, limit sign, trip data, telltales, the bottom
bar) that the app must not draw; where the app leaves it empty the panel stays dark.

  node tools/make_ref_scenes.js cruise
  NSK_SCENES=tools/generated/scenes_ref.json NSK_OUT=/tmp/nsk_ref python3 -I tools/render.py --full tools/generated/ref_full
  python3 -I tools/make_compare.py [state]          (state: cruise_day by default)
"""
import os, sys
from PIL import Image, ImageDraw

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, 'tools'))
from render import font, save_png                       # noqa: E402

REF = os.environ.get('REF_DIR', '/home/claude/ref_shots')
FULL = os.path.join(ROOT, 'tools', 'generated', 'ref_full')
OUT = os.path.join(ROOT, 'preview')
MODES = ['comfort', 'sport', 'motorsport', 'efficiency', 'stealth', 'individual']
CAP_TOP = 'APEX web prototype (reference)'
CAP_BOT = 'Neskuchno app: the real shaders, 1920 x 720 (factory zones left dark)'


def pair(mode, state, width):
    name = '%s_%s' % (mode, state)
    ref = Image.open(os.path.join(REF, name + '.png')).convert('RGB')
    app = Image.open(os.path.join(FULL, name + '.png')).convert('RGB')
    h = width * 720 // 1920
    return ref.resize((width, h), Image.LANCZOS), app.resize((width, h), Image.LANCZOS)


def sheet(mode, state, width):
    a, b = pair(mode, state, width)
    cap = 20 if width >= 1200 else 15
    h = a.size[1]
    out = Image.new('RGB', (width, 2 * h + 6), (255, 0, 255))
    out.paste(a, (0, 0)); out.paste(b, (0, h + 6))
    # captions drawn straight onto the pictures (top-left, small)
    d = ImageDraw.Draw(out)
    for y, t in ((0, '%s  |  %s' % (mode.upper(), CAP_TOP)), (h + 6, '%s  |  %s' % (mode.upper(), CAP_BOT))):
        d.rectangle((0, y, width, y + cap + 8), fill=(0, 0, 0))
        d.text((12, y + 4 + cap // 2), t, font=font(cap), fill=(190, 198, 210), anchor='lm')
    return out


def main():
    state = sys.argv[1] if len(sys.argv) > 1 else 'cruise_day'
    os.makedirs(OUT, exist_ok=True)
    tiles = []
    for m in MODES:
        s = sheet(m, state, 1280)
        save_png(s, os.path.join(OUT, 'compare_%s.png' % m), 128)
        print('wrote preview/compare_%s.png' % m)
        tiles.append(sheet(m, state, 960))
    th = tiles[0].size[1]
    allimg = Image.new('RGB', (1920 + 6, 3 * th + 12), (255, 0, 255))
    for i, t in enumerate(tiles):
        allimg.paste(t, ((i % 2) * 966, (i // 2) * (th + 6)))
    save_png(allimg, os.path.join(OUT, 'compare_all.png'), 128)
    print('wrote preview/compare_all.png')


if __name__ == '__main__':
    main()
