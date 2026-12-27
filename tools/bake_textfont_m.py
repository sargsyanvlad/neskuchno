#!/usr/bin/env python3
"""
bake_textfont_m.py - the second font of the text layers (0.6.0): the M look's numerals and words, as an M car's cluster draws them.
Two sets of glyphs in one R8 distance-field atlas, in cluster-render's `font` format (as tools/bake_textfont.py):
  - the squared numerals of the M cars' rev counters, gear and speed: Orbitron (wght 800, SIL OFL 1.1, licenses/OFL-Orbitron.txt), drawn
    SQ_X times as wide as the font has them (the M cars' numerals are wider than tall); its round-cornered O stands in for the 0 (Orbitron's 0
    has a slash), and Saira's expanded 7 (wdth 125, wght 700, to the same cap height) for Orbitron's hooked 7. They sit in the Private Use Area: U+E000 + the ASCII code (U+E030 is the squared 0, U+E050 the squared P), so a
    string of the model picks them with sq() and nothing else ever shows them.
  - the words, units and bar labels in a plain bold sans: Saira (wdth 100, wght 500, SIL OFL 1.1, licenses/OFL-Saira.txt), printable
    ASCII and the degree sign.
  - 0.10.0, CURVE's light numerals and words (BMW's curved-display cluster writes them in a thin round grotesque): Inter (opsz 32, wght 300,
    SIL OFL 1.1, licenses/OFL-Inter.txt), only what CURVE writes (the digits, - . /, km/h, 1/min x 1000, the gears D S M P R N, READY,
    OFF: a small atlas is a quick Show), at U+E080 + the ASCII code (lt() in the model picks them).
  - 0.12.1, the lens-shaped looks' type, after their pictures (AMBER's; LENS went in 0.19.2): Montserrat (wght 400, SIL OFL 1.1, licenses/OFL-Montserrat.txt) at U+E100
    + the ASCII code (mt(); 0.18.0: every letter), the degree sign at base + 0x7F.
  - 0.20.0, ID8 SPORT's slanted words, after its picture (km/h, bar, RPM x 1000, the drive mode): the words' own glyphs (Saira, as above)
    leaning IT_LEAN px right per px up, at U+E180 + the ASCII code (it(): the degree sign at base + 0x7F, the middle dot at base + 0x7E); only
    what it writes. The pressures' units (IU_CHARS) once more IU_K times as large, at U+E180, U+E181 ... (iu()), so a pressure and its small
    slanted unit are one string. Made from the words' baked fields (oblique()), so no font of its own. Until then Saira Expanded (AMBER's until 0.13.0,
    unused since) was there.
All sets share one line height (the text layer's size maps to it) and one baseline; the model sizes a layer from the cap heights this
writes (sq.cap / tx.cap, atlas px) so a numeral gets the cap height it wants.

  NSK_ORBITRON=<Orbitron[wght].ttf of google/fonts ofl/orbitron> NSK_SAIRA=<Saira[wdth,wght].ttf of ofl/saira> \
  NSK_INTER=<Inter[opsz,wght].ttf of ofl/inter> NSK_MONTSERRAT=<Montserrat[wght].ttf of ofl/montserrat> python3 -I tools/bake_textfont_m.py
  python3 -I tools/bake_textfont_m.py --from-baked        without the fonts: every set but the slanted one as baked before (its field byte
                                                          for byte the same), the slanted one made anew from the words' fields
Writes   shared/nsk_textfont_m.js            the atlas (deflated, base64), its size, the line, the field's range, the table, the cap heights
         tools/generated/textfont_m_r8.npy   the atlas for the offline previews
Needs Pillow, numpy, scipy, fontTools. Nothing here is needed by the car build: the baked module is committed.
"""
import base64, json, os, sys, tempfile, zlib
import numpy as np
from PIL import Image, ImageDraw, ImageFont

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from bake_textfont import sdf_from_mask     # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ORBITRON = os.environ.get('NSK_ORBITRON', '')
SAIRA = os.environ.get('NSK_SAIRA', '')
INTER = os.environ.get('NSK_INTER', '')
MONTSERRAT = os.environ.get('NSK_MONTSERRAT', '')
EM = 56                      # em size both sets are drawn at, atlas px
SS = 4                       # supersampling for the distance transform
SPREAD = 6                   # the field's range each side of the edge, atlas px (the gear numeral is drawn about 2.5 times this size)
PAD = SPREAD + 1
ATLAS_W = 512
SQ = 0xE000                  # the squared set: SQ + ord(c)
SQ_CHARS = '0123456789PRNDSM-'
SQ_X = 1.22                  # the squared numerals' width factor (an M8's P or 0 is about 1.3 times as wide as Orbitron's)
SQ_WGHT = 800
TX_AXES = {'wdth': 100, 'wght': 500}
TX_CHARS = [chr(c) for c in range(0x20, 0x7f)] + ['°', '·', '–', '—']
LT = 0xE080                  # 0.10.0, CURVE's light set: LT + ord(c)
LT_CHARS = ' -./0123456789ADEFMNOPRSYhikmnx'      # what CURVE writes: numerals, km/h, 1/min x 1000, the gears, READY, OFF
LT_AXES = {'opsz': 32, 'wght': 300}
MT = 0xE100                  # Montserrat, wght 400: MT + ord(c)
MT_CHARS = ' +-./0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz\u00b0'     # 0.18.0: every letter (POKER's words: Oil Temp, Boost, Coolant, x1000 rpm, the drive modes, the units)
MT_AXES = {'wght': 400}
IT = 0xE180                  # 0.20.0, the words leaning: IT + ord(c)
IT_CHARS = ' /01ACDEFILMNOPRSTUVYabhikmprsx\u00b0\u00b7'     # km/h, mph, bar, psi, kPa, RPM x 1000, READY, OFF, the drive modes' names with their programme, the degree sign
IT_LEAN = 0.21               # px right per px up (12 degrees, as the picture's)
IU_CHARS, IU_K = 'barpsikP', 0.72      # the units after a tyre's pressure: IT + their place here


def instance(path, axes, tag):
    from fontTools.ttLib import TTFont
    from fontTools.varLib import instancer
    out = os.path.join(tempfile.gettempdir(), 'nsk_textfont_m_%s.ttf' % tag)
    if not os.path.exists(out):
        instancer.instantiateVariableFont(TTFont(path), axes, inplace=False).save(out)
    return out


def glyph(font, ch, asc_line, xs=1.0, src=None):
    """One glyph's field and metrics: adv, left, top (from the line's top), w, h; src: the character drawn (the 0 is the O)."""
    src = src or ch
    adv = font.getlength(src) / SS * xs
    box = font.getbbox(src, anchor='ls')
    if src == ' ' or box[2] <= box[0] or box[3] <= box[1]:
        return {'ch': ch, 'adv': adv, 'img': None}
    bw, bh = box[2] - box[0], box[3] - box[1]
    img = Image.new('L', (bw + 2, bh + 2), 0)
    ImageDraw.Draw(img).text((-box[0] + 1, -box[1] + 1), src, font=font, fill=255, anchor='ls')
    if xs != 1.0:
        img = img.resize((int(round(img.width * xs)), img.height), Image.BICUBIC)
    l_hi = box[0] * xs - 1
    t_hi = box[1] - 1
    l0 = int(np.floor(l_hi / SS)) - PAD
    t0 = int(np.floor(t_hi / SS)) - PAD
    w = int(np.ceil((l_hi + img.width) / SS)) + PAD - l0
    h = int(np.ceil((t_hi + img.height) / SS)) + PAD - t0
    canvas = Image.new('L', (w * SS, h * SS), 0)
    canvas.paste(img, (int(round(l_hi - l0 * SS)), int(round(t_hi - t0 * SS))))
    field = sdf_from_mask(np.array(canvas) > 127, SPREAD, SS)
    return {'ch': ch, 'adv': adv, 'img': field, 'left': l0, 'top': asc_line + t0}


def oblique(g, ch, asc_line, cap, k=1.0):
    """A word's glyph leaning IT_LEAN px right per px up, about the middle of its capitals' height (so a centred word stays centred), k times as
    large about its foot: its baked field sampled four times as fine along the lean, its edge found there, and the field made again from it."""
    out = {'ch': ch, 'adv': g['adv'] * k, 'img': None}
    if g['img'] is None:
        return out
    from scipy import ndimage
    h, w = g['img'].shape
    lean = lambda y: (asc_line - cap / 2.0 - y) * IT_LEAN                      # how far right a point y px under the line's top goes
    if k != 1.0:
        # the new cell: the old one's ink k times as large about the line's left end and foot, with the field's room round it
        l0, t0 = int(np.floor((g['left'] + PAD) * k + min(0.0, lean(asc_line)))) - PAD, int(np.floor(asc_line + (g['top'] + PAD - asc_line) * k)) - PAD
        W = int(np.ceil((g['left'] + w - PAD) * k + lean(t0 + PAD))) + PAD - l0
        H = int(np.ceil(asc_line + (g['top'] + h - PAD - asc_line) * k)) + PAD - t0
    else:
        l0, t0, H = g['left'] + int(np.floor(lean(g['top'] + h))), g['top'], h
        W = w + int(np.ceil(lean(g['top']))) - (l0 - g['left'])
    ys, xs = (np.mgrid[0:H * SS, 0:W * SS] + 0.5) / SS                          # the new cell's points, px
    oy, ox = asc_line + (ys + t0 - asc_line) / k - g['top'], (xs + l0 - lean(ys + t0)) / k - g['left']
    src = ndimage.map_coordinates(g['img'].astype(np.float32), [oy - 0.5, ox - 0.5], order=1, mode='constant', cval=0.0)
    return dict(out, img=sdf_from_mask(src > 127.5, SPREAD, SS), left=l0, top=t0)


def from_baked():
    """The sets baked before, without the slanted one: their glyphs (fields and metrics), the line and the cap heights."""
    atlas = np.load(os.path.join(ROOT, 'tools', 'generated', 'textfont_m_r8.npy'))
    src = open(os.path.join(ROOT, 'shared', 'nsk_textfont_m.js')).read()
    meta = json.loads(src[src.index('const D = ') + 10:src.index(';\n', src.index('const D = '))])
    glyphs = []
    for row in meta['glyphs'].split(' '):
        code, v = row.split(':')
        x, y, w, h, left, top, adv = [int(n) for n in v.split(',')]
        if IT <= int(code) < IT + 0x80:
            continue
        glyphs.append({'ch': chr(int(code)), 'adv': adv, 'img': atlas[y:y + h, x:x + w].copy() if w else None, 'left': left, 'top': top})
    caps = {k: meta[k]['cap'] for k in ('sq', 'tx', 'lt', 'mt')}
    return glyphs, meta['line'], int(round(meta['tx']['capTop'] + meta['tx']['cap'])), caps


def main():
    if '--from-baked' in sys.argv:
        glyphs, line, asc_line, caps = from_baked()
    else:
        glyphs, line, asc_line, caps = from_fonts()
    tx = {g['ch']: g for g in glyphs}
    glyphs += [oblique(tx[c], chr(IT + {'\u00b0': 0x7F, '\u00b7': 0x7E}.get(c, ord(c))), asc_line, caps['tx']) for c in IT_CHARS]
    glyphs += [oblique(tx[c], chr(IT + j), asc_line, caps['tx'], IU_K) for j, c in enumerate(IU_CHARS)]
    write(glyphs, line, asc_line, caps)


def from_fonts():
    if not all(os.path.exists(f) for f in (ORBITRON, SAIRA, INTER, MONTSERRAT)):
        raise SystemExit('set NSK_ORBITRON, NSK_SAIRA, NSK_INTER and NSK_MONTSERRAT to the variable .ttf files of google/fonts ofl/orbitron, ofl/saira, ofl/inter and ofl/montserrat')
    tx = ImageFont.truetype(instance(SAIRA, TX_AXES, 'saira%d' % TX_AXES['wght']), EM * SS)
    sq = ImageFont.truetype(instance(ORBITRON, {'wght': SQ_WGHT}, 'orbitron%d' % SQ_WGHT), EM * SS)
    asc, desc = tx.getmetrics()
    line = int(round((asc + desc) / SS))
    asc_line = int(round(asc / SS))
    glyphs = [glyph(tx, ch, asc_line) for ch in TX_CHARS]
    cap = lambda f, c: -f.getbbox(c, anchor='ls')[1] / SS          # cap height of H, atlas px, above the baseline
    s7 = ImageFont.truetype(instance(SAIRA, {'wdth': 125, 'wght': 700}, 'saira7w700'), EM * SS)
    s7 = ImageFont.truetype(instance(SAIRA, {'wdth': 125, 'wght': 700}, 'saira7w700'), int(round(EM * SS * cap(sq, 'H') / cap(s7, 'H'))))
    glyphs += [glyph(s7 if c == '7' else sq, chr(SQ + ord(c)), asc_line, 1.0 if c == '7' else SQ_X, 'O' if c == '0' else c) for c in SQ_CHARS]
    lt = ImageFont.truetype(instance(INTER, LT_AXES, 'inter%d' % LT_AXES['wght']), EM * SS)
    glyphs += [glyph(lt, chr(LT + ord(c)), asc_line, 1.0, c) for c in LT_CHARS]
    pua = lambda base, c: chr(base + (0x7F if c == '\u00b0' else ord(c)))
    mt = ImageFont.truetype(instance(MONTSERRAT, MT_AXES, 'montserrat%d' % MT_AXES['wght']), EM * SS)
    glyphs += [glyph(mt, pua(MT, c), asc_line, 1.0, c) for c in MT_CHARS]
    return glyphs, line, asc_line, {'sq': cap(sq, 'H'), 'tx': cap(tx, 'H'), 'lt': cap(lt, 'H'), 'mt': cap(mt, 'H')}


def write(glyphs, line, asc_line, caps):
    order = sorted([g for g in glyphs if g['img'] is not None], key=lambda g: -g['img'].shape[0])
    x = y = shelf = 0
    for g in order:
        h, w = g['img'].shape
        if x + w > ATLAS_W:
            x, y, shelf = 0, y + shelf, 0
        g['x'], g['y'] = x, y
        x += w
        shelf = max(shelf, h)
    atlas_h = (y + shelf + 3) // 4 * 4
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
    capS, capT, capL, capM = caps['sq'], caps['tx'], caps['lt'], caps['mt']
    meta = {'w': ATLAS_W, 'h': atlas_h, 'line': line, 'sdf': SPREAD, 'glyphs': ' '.join(rows), 'em': EM, 'sqBase': SQ, 'ltBase': LT, 'mtBase': MT, 'itBase': IT,
            'sq': {'cap': round(capS, 2), 'capTop': round(asc_line - capS, 2)}, 'tx': {'cap': round(capT, 2), 'capTop': round(asc_line - capT, 2)},
            'lt': {'cap': round(capL, 2), 'capTop': round(asc_line - capL, 2)}, 'mt': {'cap': round(capM, 2), 'capTop': round(asc_line - capM, 2)},
            'it': {'cap': round(capT, 2), 'capTop': round(asc_line - capT, 2)}}
    z = base64.b64encode(zlib.compress(atlas.tobytes(), 9)).decode()
    with open(os.path.join(ROOT, 'shared', 'nsk_textfont_m.js'), 'w') as f:
        f.write("'use strict';\n/* GENERATED by tools/bake_textfont_m.py - do not edit. The M look's text font for cluster-render's text layers (0.6.0): squared\n"
                " * numerals from Orbitron (wght %d, %.2f times as wide; at U+E000 + the ASCII code) and words from Saira (wdth 100, wght 500; printable\n"
                " * ASCII and the degree sign) and, 0.10.0, CURVE's light numerals and words from Inter (opsz 32, wght 300; at U+E080 + the ASCII code),\n"
                " * 0.12.1, AMBER's from Montserrat (wght 400; at U+E100 + the ASCII code; 0.18.0 every letter) and, 0.20.0, ID8 SPORT's slanted words (the\n"
                " * words' own glyphs leaning %.2f px right per px up; at U+E180 + the ASCII code), all SIL Open Font License 1.1 (licenses/OFL-Orbitron.txt, licenses/OFL-Saira.txt,\n"
                " * licenses/OFL-Inter.txt, licenses/OFL-Montserrat.txt), %d glyphs as an 8-bit distance field (range %d px) in one %dx%d R8 atlas. */\n"
                % (SQ_WGHT, SQ_X, IT_LEAN, len(glyphs), SPREAD, ATLAS_W, atlas_h))
        f.write("const zlib = require('zlib');\n")
        f.write('const D = %s;\n' % json.dumps(dict(meta, z=z)))
        f.write("let bytes = null;\n")
        f.write("module.exports = {\n    w: D.w, h: D.h, line: D.line, sdf: D.sdf, glyphs: D.glyphs, em: D.em, sqBase: D.sqBase, ltBase: D.ltBase, mtBase: D.mtBase, itBase: D.itBase,\n"
                "    sq: D.sq, tx: D.tx, lt: D.lt, mt: D.mt, it: D.it,\n"
                "    /** the atlas pixels, w x h bytes (inflated once) */\n"
                "    bytes() { if (!bytes) bytes = zlib.inflateSync(Buffer.from(D.z, 'base64')); return bytes; },\n};\n")
    np.save(os.path.join(ROOT, 'tools', 'generated', 'textfont_m_r8.npy'), atlas)
    print('wrote shared/nsk_textfont_m.js: %d glyphs, atlas %dx%d, line %d px, caps %.1f / %.1f / %.1f / %.1f, %d KB deflated' % (len(glyphs), ATLAS_W, atlas_h, line, capS, capT, capL, capM, len(z) * 3 // 4 // 1024))


if __name__ == '__main__':
    main()
