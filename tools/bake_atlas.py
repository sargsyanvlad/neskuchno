#!/usr/bin/env python3
"""
bake_atlas.py - bakes the two small assets Neskuchno uploads to cluster-render, and the module that carries them.

  1. the glyph atlas: an 8-bit signed-distance-field (SDF) atlas, 1024x1024 R8, with
       - 20 cells of 160x200 px (5 columns x 4 rows): the digits 0-9 and the big letters P R N D M S E and a dash,
         taken from Archivo (SIL OFL 1.1; variable font, instance wght 330 / wdth 74), one cell per glyph, centred on the
         glyph's advance box. The shaders thicken / thin the SDF edge and stretch it in x to reach the other weights and
         widths the design uses (Archivo wght 220-500, wdth 62-84);
       - fixed label strips ("KM/H", "COOLANT", the mode names ...) set in Jost (SIL OFL 1.1; variable font, wght 500 / 600)
         with tracking, packed in shelves in the lower part of the atlas.
     The shader samples ONE texel per pixel per glyph (no <text> layer: the service's text layers need hello.text 1,
     and the client's text helper is GPL, which we do not ship).
  2. the grain tile: 256x256 R8, a tileable, horizontally brushed noise for the titanium plates.

Writes   shared/nsk_atlas.js        the data (deflated, base64) + glyph advances + sprite rectangles, as a JS module
         tools/generated/atlas.json  the same metadata for pack_shaders.js (sprite rectangles become GLSL #defines)
         preview/atlas.png           a picture of the atlas for a human to look at

Run:  python3 -I tools/bake_atlas.py        (needs Pillow, numpy, scipy, fontTools, brotli for .woff2)
The variable fonts are read from NSK_FONT_DIR (default /tmp/apex-serve/fonts: archivo-latin-wdth-normal.woff2 and
jost-latin-wght-normal.woff2, the Fontsource latin subsets of Archivo and Jost) and instanced with fontTools. The baked module is
committed, so the car build needs none of this.
"""
import base64, json, os, sys, zlib
import numpy as np
from PIL import Image, ImageDraw, ImageFont
from scipy import ndimage

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from nsk_fonts import instance_path     # noqa: E402  (instances a variable font once, caches the .ttf in the temp dir)

DIGIT_AXES = {'wght': 330, 'wdth': 74}      # the base instance of the digit cells; weights / widths around it are made in the shaders

AW, AH = 1024, 1024
CW, CH = 160, 200            # glyph cell
COLS, ROWS = 5, 4
GLYPHS = list('0123456789PRNDMSE-') + ['', '']          # 20 cells; the last two are spare (blank)
DIGIT_H = 145                # texels from baseline to the flat top of a digit (the shaders' scale unit)
CAP_EM = 0.686               # Archivo's cap / flat digit height in em
GLYPH_PT = DIGIT_H / CAP_EM  # em size the glyph cells are drawn at (211.4 px)
GLYPH_SPREAD = 14.0          # SDF range: +-14 px in atlas pixels
LABEL_PT = 28
LABEL_SPREAD = 5.0
LABEL_H = 40
SS = 4                       # supersampling for the distance transform

# label strips: key -> (text, tracking in em, Jost weight). The prototype sets its labels in Jost, upper case, wide tracking.
LABELS = [
    ('NSK', 'NESKUCHNO', 0.90, 500),
    ('KMH', 'KM/H', 0.70, 500),
    ('RPM', 'RPM', 0.34, 500),
    ('COOLANT', 'COOLANT', 0.34, 500),
    ('OIL', 'OIL', 0.34, 500),
    ('DEGC', '\u00b0C', 0.10, 500),
    ('COMFORT', 'COMFORT', 0.50, 600),
    ('SPORT', 'SPORT', 0.50, 600),
    ('MOTORSPORT', 'MOTORSPORT', 0.50, 600),
    ('EFFICIENCY', 'EFFICIENCY', 0.50, 600),
    ('STEALTH', 'STEALTH', 0.50, 600),
    ('INDIVIDUAL', 'INDIVIDUAL', 0.50, 600),
    ('SEL_D', 'D', 0.0, 600),
    ('SEL_M', 'M', 0.0, 600),
    ('SEL_S', 'S', 0.0, 600),
    ('LIMIT', 'LIMIT', 0.16, 600),
    ('COLDOIL', 'COLD OIL', 0.16, 600),
    ('HOTOIL', 'HOT OIL', 0.16, 600),
    ('NODATA', 'NO DATA', 0.30, 600),
]


def sdf_from_mask(mask_hi, spread_px, ss):
    """mask_hi: boolean array (supersampled). Returns uint8 SDF at 1/ss size: 128 = the edge, 255 = spread inside."""
    inside = ndimage.distance_transform_edt(mask_hi)
    outside = ndimage.distance_transform_edt(~mask_hi)
    d = (inside - outside) / ss                     # + inside, in output pixels (the +-0.5 px bias is below one level)
    d = d.reshape(mask_hi.shape[0] // ss, ss, mask_hi.shape[1] // ss, ss).mean(axis=(1, 3))
    v = 0.5 + d / (2.0 * spread_px)
    return np.clip(np.round(v * 255.0), 0, 255).astype(np.uint8)


def draw_glyph_cell(ch, font_big):
    """One glyph cell as an SDF. The glyph's advance box is centred horizontally, the digit height vertically."""
    w, h = CW * SS, CH * SS
    img = Image.new('L', (w, h), 0)
    d = ImageDraw.Draw(img)
    adv = font_big.getlength(ch)
    # vertical: centre the cap/digit height (measured on '0') in the cell
    b0 = font_big.getbbox('0', anchor='ls')           # (l, t, r, b) relative to the baseline origin, y up = negative
    top, bot = b0[1], b0[3]
    base_y = h / 2.0 - (top + bot) / 2.0
    d.text((w / 2.0 - adv / 2.0, base_y), ch, font=font_big, fill=255, anchor='ls')
    mask = np.array(img) > 127
    return sdf_from_mask(mask, GLYPH_SPREAD, SS), adv / SS


def draw_label(text, tracking, font_big):
    """A tracked string as an SDF strip: returns (array, width_px). Margin = spread + 2 px on every side."""
    margin = int(LABEL_SPREAD) + 3
    adv = [font_big.getlength(c) for c in text]
    track = tracking * LABEL_PT * SS
    total = sum(adv) + track * (len(text) - 1)
    w = int(np.ceil(total / SS)) + 2 * margin
    h = LABEL_H
    img = Image.new('L', (w * SS, h * SS), 0)
    d = ImageDraw.Draw(img)
    b0 = font_big.getbbox('H', anchor='ls')
    base_y = h * SS / 2.0 - (b0[1] + b0[3]) / 2.0
    x = margin * SS
    for c, a in zip(text, adv):
        d.text((x, base_y), c, font=font_big, fill=255, anchor='ls')
        x += a + track
    mask = np.array(img) > 127
    return sdf_from_mask(mask, LABEL_SPREAD, SS), w


def make_grain(n=256, seed=11):
    """Tileable brushed-titanium grain, after the prototype's texture: a mid-grey sheet with long horizontal streaks
    (1-2 px thick, 30-200 px long, white or black at 1.5-6.5 % alpha, wrapping at the tile edge) and a little per-pixel noise."""
    rng = np.random.RandomState(seed)
    img = np.full((n, n), 128.0)
    for _ in range(520):
        y, x = rng.randint(0, n), rng.randint(0, n)
        ln = int(30 + rng.rand() * 170)
        v = 255.0 if rng.rand() < 0.5 else 0.0
        a = 0.015 + rng.rand() * 0.05
        th = 1 if rng.rand() < 0.7 else 2
        xs = (x + np.arange(ln)) % n
        for t in range(th):
            row = (y + t) % n
            img[row, xs] = img[row, xs] * (1 - a) + v * a
    img += (rng.rand(n, n) - 0.5) * 20.0
    # a gentle horizontal blur so the 2x magnification in the shader does not show single texels
    img = (np.roll(img, 1, axis=1) + 2 * img + np.roll(img, -1, axis=1)) / 4.0
    return np.clip(np.round(img), 0, 255).astype(np.uint8)


def main():
    font_g = ImageFont.truetype(instance_path('archivo', **DIGIT_AXES), GLYPH_PT * SS)
    font_l = {w: ImageFont.truetype(instance_path('jost', wght=w), LABEL_PT * SS) for w in (500, 600)}
    atlas = np.zeros((AH, AW), dtype=np.uint8)      # 0 = far outside
    meta = {'w': AW, 'h': AH, 'cell': [CW, CH], 'cols': COLS, 'spreadGlyph': GLYPH_SPREAD, 'spreadLabel': LABEL_SPREAD,
            'glyphPt': round(GLYPH_PT, 3), 'digitH': DIGIT_H, 'labelPt': LABEL_PT, 'base': DIGIT_AXES, 'glyphs': {}, 'sprites': {}}
    for i, ch in enumerate(GLYPHS):
        if not ch:
            continue
        col, row = i % COLS, i // COLS
        cell, adv = draw_glyph_cell(ch, font_g)
        atlas[row * CH:(row + 1) * CH, col * CW:(col + 1) * CW] = cell
        meta['glyphs'][ch] = {'i': i, 'adv': round(adv / GLYPH_PT, 4)}      # advance in em
    # label strips: shelf packing below the glyph grid
    y0 = ROWS * CH
    x = y = 0
    for key, text, tr, wt in LABELS:
        strip, w = draw_label(text, tr, font_l[wt])
        if x + w > AW:
            x = 0
            y += LABEL_H
        if y0 + y + LABEL_H > AH:
            sys.exit('atlas full: labels do not fit')
        atlas[y0 + y:y0 + y + LABEL_H, x:x + w] = strip
        meta['sprites'][key] = {'x': x, 'y': y0 + y, 'w': w, 'h': LABEL_H, 'text': text}
        x += w
    grain = make_grain()

    def pack(a):
        return base64.b64encode(zlib.compress(a.tobytes(), 9)).decode('ascii')

    out = {'atlas': {'w': AW, 'h': AH, 'format': 'r8', 'z': pack(atlas)},
           'grain': {'w': 256, 'h': 256, 'format': 'r8', 'z': pack(grain)},
           'meta': meta}
    js = ("'use strict';\n/* GENERATED by tools/bake_atlas.py - do not edit. Glyph SDF atlas + grain tile for Neskuchno.\n"
          " * Glyphs: Archivo (variable, instance wght 330 / wdth 74), labels: Jost (variable, wght 500 / 600); both SIL Open Font License 1.1,\n"
          " * see licenses/OFL-Archivo.txt and licenses/OFL-Jost.txt. */\n"
          "const zlib = require('zlib');\nconst D = " + json.dumps(out, separators=(',', ':')) + ";\n"
          "const raw = (a) => zlib.inflateSync(Buffer.from(a.z, 'base64'));\n"
          "module.exports = {\n    meta: D.meta,\n"
          "    atlas: { w: D.atlas.w, h: D.atlas.h, format: 'r8', bytes: () => raw(D.atlas) },\n"
          "    grain: { w: D.grain.w, h: D.grain.h, format: 'r8', bytes: () => raw(D.grain) },\n};\n")
    with open(os.path.join(ROOT, 'shared', 'nsk_atlas.js'), 'w') as f:
        f.write(js)
    os.makedirs(os.path.join(ROOT, 'tools', 'generated'), exist_ok=True)
    with open(os.path.join(ROOT, 'tools', 'generated', 'atlas.json'), 'w') as f:
        json.dump(meta, f, indent=1)
    # raw copies for the offline renderer
    np.save(os.path.join(ROOT, 'tools', 'generated', 'atlas_r8.npy'), atlas)
    np.save(os.path.join(ROOT, 'tools', 'generated', 'grain_r8.npy'), grain)
    os.makedirs(os.path.join(ROOT, 'preview'), exist_ok=True)
    Image.fromarray(atlas).save(os.path.join(ROOT, 'preview', 'atlas.png'))
    print('atlas %dx%d, %d glyphs, %d labels; module %.0f KB' % (AW, AH, len(meta['glyphs']), len(meta['sprites']), len(js) / 1024.0))


if __name__ == '__main__':
    main()
