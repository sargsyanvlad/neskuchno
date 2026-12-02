#!/usr/bin/env python3
"""
bake_textfont.py - the font of the info block's text layers (0.3.0): Jost (SIL OFL 1.1, licenses/OFL-Jost.txt), one static
instance, its glyphs as an 8-bit signed distance field in one R8 atlas, with the glyph table cluster-render's `font` op takes
(PROTOCOL.md "Text": `code:x,y,w,h,left,top,advance ...` in atlas pixels, `line` the line's height, `sdf` the field's range).

The service lays a text layer's string out itself and draws each glyph from this atlas, so the info block can show any string
the car sends (song titles in Latin or Cyrillic letters) without a shader of ours. A character the font lacks advances by a space.

  python3 -I tools/bake_textfont.py              needs Pillow, numpy, scipy, fontTools and the variable Jost .ttf with Cyrillic:
                                                 NSK_TEXTFONT (default $NSK_FONT_DIR/Jost[wght].ttf, as in google/fonts ofl/jost)
Writes   shared/nsk_textfont.js                  the atlas (deflated, base64), its size, the line, the field's range, the table
         tools/generated/textfont_r8.npy         the atlas for the offline previews
Nothing here is needed by the car build: the baked module is committed (like shared/nsk_atlas.js).
"""
import base64, json, os, tempfile, zlib
import numpy as np
from PIL import Image, ImageDraw, ImageFont
from scipy import ndimage

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FONT = os.environ.get('NSK_TEXTFONT') or os.path.join(os.environ.get('NSK_FONT_DIR', '/tmp/apex-serve/fonts'), 'Jost[wght].ttf')
WGHT = 450                    # one weight for labels and values; the layers' sizes and colours do the rest
LINE_PT = 34                  # em size the glyphs are drawn at, in atlas pixels
SS = 4                        # supersampling for the distance transform
SPREAD = 4                    # the field's range each side of the edge, atlas pixels (the `sdf` field of the font)
PAD = SPREAD + 1              # empty margin around a glyph box (bilinear sampling never reads a neighbour)
ATLAS_W = 512
# the characters: printable ASCII, the Russian alphabet with Yo, and the punctuation the car's media strings use
CHARS = [chr(c) for c in range(0x20, 0x7f)] + [chr(c) for c in range(0x410, 0x450)] + ['Ё', 'ё'] + \
    list('°·–—…«»‘’“”Øéèàüöäßñç•')


def instance(path, wght):
    from fontTools.ttLib import TTFont
    from fontTools.varLib import instancer
    out = os.path.join(tempfile.gettempdir(), 'nsk_textfont_wght%d.ttf' % wght)
    if not os.path.exists(out):
        f = TTFont(path)
        instancer.instantiateVariableFont(f, {'wght': wght}, inplace=False).save(out)
    return out


def sdf_from_mask(mask_hi, spread_px, ss):
    """mask_hi: boolean array (supersampled). uint8 field at 1/ss size: 128 on the edge, 255 = spread px inside, 0 = outside."""
    inside = ndimage.distance_transform_edt(mask_hi)
    outside = ndimage.distance_transform_edt(~mask_hi)
    d = (inside - outside) / ss
    d = d.reshape(mask_hi.shape[0] // ss, ss, mask_hi.shape[1] // ss, ss).mean(axis=(1, 3))
    return np.clip(np.round((0.5 + d / (2.0 * spread_px)) * 255.0), 0, 255).astype(np.uint8)


def main():
    if not os.path.exists(FONT):
        raise SystemExit('no font at %s (set NSK_TEXTFONT to the variable Jost .ttf of google/fonts ofl/jost)' % FONT)
    big = ImageFont.truetype(instance(FONT, WGHT), LINE_PT * SS)
    asc, desc = big.getmetrics()                     # px at the supersampled size, from the baseline up / down
    line = int(round((asc + desc) / SS))             # the line's height in atlas pixels: the text layer's size maps to this
    have = set()
    from fontTools.ttLib import TTFont
    cmap = TTFont(instance(FONT, WGHT)).getBestCmap()
    glyphs = []
    for ch in CHARS:
        if ord(ch) not in cmap:
            continue
        have.add(ch)
        adv = big.getlength(ch) / SS
        box = big.getbbox(ch, anchor='ls')           # l, t, r, b from the pen at the baseline (t negative: above it)
        if ch == ' ' or box[2] <= box[0] or box[3] <= box[1]:
            glyphs.append({'ch': ch, 'adv': adv, 'img': None})
            continue
        l0 = int(np.floor(box[0] / SS)) - PAD
        t0 = int(np.floor(box[1] / SS)) - PAD
        w = int(np.ceil(box[2] / SS)) + PAD - l0
        h = int(np.ceil(box[3] / SS)) + PAD - t0
        img = Image.new('L', (w * SS, h * SS), 0)
        ImageDraw.Draw(img).text((-l0 * SS, -t0 * SS), ch, font=big, fill=255, anchor='ls')
        field = sdf_from_mask(np.array(img) > 127, SPREAD, SS)
        # left: from the pen to the box; top: from the line's top (asc above the baseline) to the box
        glyphs.append({'ch': ch, 'adv': adv, 'img': field, 'left': l0, 'top': int(round(asc / SS)) + t0})
    # shelf packing, tallest first
    order = sorted([g for g in glyphs if g['img'] is not None], key=lambda g: -g['img'].shape[0])
    x = y = shelf = 0
    for g in order:
        h, w = g['img'].shape
        if x + w > ATLAS_W:
            x, y, shelf = 0, y + shelf, 0
        g['x'], g['y'] = x, y
        x += w
        shelf = max(shelf, h)
    atlas_h = y + shelf
    atlas_h = (atlas_h + 3) // 4 * 4
    atlas = np.zeros((atlas_h, ATLAS_W), dtype=np.uint8)
    for g in order:
        h, w = g['img'].shape
        atlas[g['y']:g['y'] + h, g['x']:g['x'] + w] = g['img']
    rows = []
    for g in glyphs:
        adv = int(round(g['adv']))
        if g['img'] is None:
            rows.append('%d:0,0,0,0,0,0,%d' % (ord(g['ch']), adv))
        else:
            h, w = g['img'].shape
            rows.append('%d:%d,%d,%d,%d,%d,%d,%d' % (ord(g['ch']), g['x'], g['y'], w, h, g['left'], g['top'], adv))
    z = base64.b64encode(zlib.compress(atlas.tobytes(), 9)).decode()
    meta = {'w': ATLAS_W, 'h': atlas_h, 'line': line, 'sdf': SPREAD, 'weight': WGHT, 'glyphs': ' '.join(rows),
            'chars': ''.join(sorted(have)), 'em': LINE_PT}
    with open(os.path.join(ROOT, 'shared', 'nsk_textfont.js'), 'w') as f:
        f.write("'use strict';\n/* GENERATED by tools/bake_textfont.py - do not edit. The info block's text font for cluster-render's text layers:\n"
                " * Jost (variable, instance wght %d; SIL Open Font License 1.1, see licenses/OFL-Jost.txt), %d glyphs (printable ASCII, the Russian\n"
                " * alphabet, some punctuation) as an 8-bit distance field (range %d px) in one %dx%d R8 atlas. */\n" % (WGHT, len(glyphs), SPREAD, ATLAS_W, atlas_h))
        f.write("const zlib = require('zlib');\n")
        f.write('const D = %s;\n' % json.dumps(dict(meta, z=z)))
        f.write("let bytes = null;\n")
        f.write("module.exports = {\n    w: D.w, h: D.h, line: D.line, sdf: D.sdf, glyphs: D.glyphs, chars: D.chars, em: D.em,\n"
                "    /** the atlas pixels, w x h bytes (inflated once) */\n"
                "    bytes() { if (!bytes) bytes = zlib.inflateSync(Buffer.from(D.z, 'base64')); return bytes; },\n};\n")
    np.save(os.path.join(ROOT, 'tools', 'generated', 'textfont_r8.npy'), atlas)
    print('wrote shared/nsk_textfont.js: %d glyphs, atlas %dx%d, line %d px, %d KB deflated' % (len(glyphs), ATLAS_W, atlas_h, line, len(z) * 3 // 4 // 1024))


if __name__ == '__main__':
    main()
