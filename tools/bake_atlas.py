#!/usr/bin/env python3
"""
bake_atlas.py - bakes the two small assets Neskuchno uploads to cluster-render, and the module that carries them.

  1. the glyph atlas: an 8-bit signed-distance-field (SDF) atlas, 1024x1024 R8, with
       - 20 cells of 160x200 px (5 columns x 4 rows): the digits 0-9 and the big letters P R N D M S E and a dash,
         taken from Inter Display Regular (SIL OFL 1.1), one cell per glyph, centred on the glyph's advance box;
       - fixed label strips ("KM/H", "COOLANT", the mode names ...) set in Inter SemiBold with tracking, packed
         in shelves in the lower part of the atlas.
     The shader samples ONE texel per pixel per glyph (no <text> layer: the service's text layers need hello.text 1,
     and the client's text helper is GPL, which we do not ship).
  2. the grain tile: 256x256 R8, a tileable, horizontally brushed noise for the titanium plates.

Writes   shared/nsk_atlas.js        the data (deflated, base64) + glyph advances + sprite rectangles, as a JS module
         tools/generated/atlas.json  the same metadata for pack_shaders.js (sprite rectangles become GLSL #defines)
         preview/atlas.png           a picture of the atlas for a human to look at

Run:  python3 -I tools/bake_atlas.py        (needs Pillow, numpy, scipy)
The fonts are read from the system (fonts-inter); the baked module is committed, so the car build needs none of this.
"""
import base64, json, os, sys, zlib
import numpy as np
from PIL import Image, ImageDraw, ImageFont
from scipy import ndimage

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
FONT_DIR = '/usr/share/fonts/opentype/inter'
DIGIT_FONT = os.path.join(FONT_DIR, 'InterDisplay-Regular.otf')
LABEL_FONT = os.path.join(FONT_DIR, 'Inter-SemiBold.otf')

AW, AH = 1024, 1024
CW, CH = 160, 200            # glyph cell
COLS, ROWS = 5, 4
GLYPHS = list('0123456789PRNDMSE-') + ['', '']          # 20 cells; the last two are spare (blank)
GLYPH_PT = 200               # em size the glyph cells are drawn at
GLYPH_SPREAD = 14.0          # SDF range: +-14 px in atlas pixels
LABEL_PT = 28
LABEL_SPREAD = 5.0
LABEL_H = 40
SS = 4                       # supersampling for the distance transform

# label strips: key -> (text, tracking in em)
LABELS = [
    ('KMH', 'KM/H', 0.34),
    ('RPM', 'x1000 r/min', 0.16),
    ('COOLANT', 'COOLANT', 0.26),
    ('OIL', 'OIL', 0.26),
    ('DEGC', '°C', 0.06),
    ('COMFORT', 'COMFORT', 0.34),
    ('SPORT', 'SPORT', 0.34),
    ('MOTORSPORT', 'MOTORSPORT', 0.34),
    ('EFFICIENCY', 'EFFICIENCY', 0.34),
    ('STEALTH', 'STEALTH', 0.34),
    ('INDIVIDUAL', 'INDIVIDUAL', 0.34),
    ('REDLINE', 'REDLINE', 0.26),
    ('COLDOIL', 'COLD OIL', 0.26),
    ('HOTOIL', 'HOT OIL', 0.26),
    ('NODATA', 'NO DATA', 0.30),
    ('SHIFT', 'SHIFT', 0.30),
    ('GEAR', 'GEAR', 0.30),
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


def make_grain(n=256, seed=7):
    """Tileable brushed-metal noise: white noise blurred a lot along x (periodic, by FFT) and a little along y."""
    rng = np.random.RandomState(seed)
    out = np.zeros((n, n), dtype=np.float64)
    for sx, sy, wgt in ((46.0, 0.7, 0.55), (16.0, 0.6, 0.30), (5.0, 0.5, 0.15)):
        noise = rng.randn(n, n)
        fx = np.fft.fftfreq(n)[None, :]
        fy = np.fft.fftfreq(n)[:, None]
        k = np.exp(-2.0 * (np.pi ** 2) * ((sx * fx) ** 2 + (sy * fy) ** 2))
        f = np.real(np.fft.ifft2(np.fft.fft2(noise) * k))
        f = (f - f.mean()) / (f.std() + 1e-9)
        out += wgt * f
    out = (out - out.mean()) / (out.std() + 1e-9)
    return np.clip(np.round(128 + out * 38), 0, 255).astype(np.uint8)


def main():
    font_g = ImageFont.truetype(DIGIT_FONT, GLYPH_PT * SS)
    font_l = ImageFont.truetype(LABEL_FONT, LABEL_PT * SS)
    atlas = np.zeros((AH, AW), dtype=np.uint8)      # 0 = far outside
    meta = {'w': AW, 'h': AH, 'cell': [CW, CH], 'cols': COLS, 'spreadGlyph': GLYPH_SPREAD, 'spreadLabel': LABEL_SPREAD,
            'glyphPt': GLYPH_PT, 'glyphs': {}, 'sprites': {}}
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
    for key, text, tr in LABELS:
        strip, w = draw_label(text, tr, font_l)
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
          " * Glyphs: Inter Display Regular, labels: Inter SemiBold (SIL Open Font License 1.1, see licenses/OFL-Inter.txt). */\n"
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
