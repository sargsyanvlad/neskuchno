"""
nsk_fonts.py - instances the two variable fonts of the design (Archivo for numerals, Jost for labels; both SIL OFL 1.1, see
licenses/) into static .ttf files in the temp directory, for tools/bake_atlas.py and the preview captions.

The fonts are NOT part of the repository: they are read from NSK_FONT_DIR (default /tmp/apex-serve/fonts, where the prototype's
test harness keeps the Fontsource "latin" builds archivo-latin-wdth-normal.woff2 and jost-latin-wght-normal.woff2). Reading .woff2
needs the brotli module. Nothing here is needed by the car build: the baked atlas is committed.
"""
import os, tempfile

FONT_DIR = os.environ.get('NSK_FONT_DIR', '/tmp/apex-serve/fonts')
FILES = {'archivo': 'archivo-latin-wdth-normal.woff2', 'jost': 'jost-latin-wght-normal.woff2'}


def instance_path(family, **axes):
    """Path of a static .ttf of `family` at the given axis values (instanced once, then cached)."""
    from fontTools.ttLib import TTFont
    from fontTools.varLib import instancer
    key = '_'.join('%s%d' % (k, v) for k, v in sorted(axes.items()))
    out = os.path.join(tempfile.gettempdir(), 'nsk_font_%s_%s.ttf' % (family, key))
    if os.path.exists(out):
        return out
    src = os.path.join(FONT_DIR, FILES[family])
    f = TTFont(src)
    inst = instancer.instantiateVariableFont(f, dict(axes), inplace=False)
    inst.save(out)
    return out


def name_record(family, name_id=0):
    """A record of the font's name table (0 = the copyright line), for the licence files."""
    from fontTools.ttLib import TTFont
    f = TTFont(os.path.join(FONT_DIR, FILES[family]))
    for rec in f['name'].names:
        if rec.nameID == name_id and rec.platformID == 3:
            return str(rec)
    return ''
