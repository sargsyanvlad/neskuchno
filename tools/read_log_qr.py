#!/usr/bin/env python3
"""Read Neskuchno's log back from photos of the app page's QR screens (0.9.8, shared/nsk_logqr.js).

    python3 -I tools/read_log_qr.py PHOTO_OR_FOLDER... [-o log.txt]

Each photo may hold one or two codes; their order does not matter. A code's text is
`NSK1:<export>:<n>:<of>:<base 32 of the raw-deflated lines, newest first>`. The tool reads
every code it finds, keeps each export apart, says which codes are missing, and writes the
lines oldest first (to stdout, or to -o).

Needs Pillow and zxing-cpp (`pip install pillow zxing-cpp`). Run it with `python3 -I` (the
photos are data; nothing next to them is imported).
"""
import argparse
import base64
import os
import re
import sys
import zlib

from PIL import Image, ImageOps

try:
    import zxingcpp
except ImportError:      # pragma: no cover
    sys.exit('read_log_qr.py needs zxing-cpp: pip install zxing-cpp')

CODE = re.compile(r'^NSK1:([0-9A-Z]+):(\d+):(\d+):([A-Z2-7]*)$')
EXTS = ('.jpg', '.jpeg', '.png', '.webp', '.bmp', '.tif', '.tiff', '.heic')


def images(paths):
    for p in paths:
        if os.path.isdir(p):
            for f in sorted(os.listdir(p)):
                if f.lower().endswith(EXTS):
                    yield os.path.join(p, f)
        else:
            yield p


def variants(im):
    """The photo as it is, then helps for hard ones: grey with the contrast stretched, smaller, larger."""
    g = ImageOps.autocontrast(ImageOps.grayscale(im))
    yield im
    yield g
    w, h = g.size
    for k in (0.5, 0.35, 1.5):
        yield g.resize((max(1, int(w * k)), max(1, int(h * k))), Image.LANCZOS)


def codes_in(path):
    try:
        im = ImageOps.exif_transpose(Image.open(path)).convert('RGB')
    except Exception as e:          # noqa: BLE001 - any unreadable file is reported and skipped
        print('%s: cannot open (%s)' % (path, e), file=sys.stderr)
        return []
    found = {}
    for v in variants(im):
        for r in zxingcpp.read_barcodes(v, formats=zxingcpp.BarcodeFormat.QRCode):
            m = CODE.match(r.text or '')
            if m:
                found[(m.group(1), int(m.group(2)))] = m
        if len(found) >= 2:
            break
    return list(found.values())


def unpack(data):
    pad = '=' * (-len(data) % 8)
    return zlib.decompress(base64.b32decode(data + pad), -15).decode('utf-8').split('\n')


def main():
    ap = argparse.ArgumentParser(description=__doc__.split('\n\n')[0])
    ap.add_argument('paths', nargs='+', help='photos, or folders of photos')
    ap.add_argument('-o', '--out', help='write the lines here (oldest first) instead of to stdout')
    a = ap.parse_args()
    exports = {}
    for p in images(a.paths):
        got = codes_in(p)
        print('%s: %s' % (os.path.basename(p), ', '.join('%s %s/%s' % (m.group(1), m.group(2), m.group(3)) for m in got) or 'no code read'), file=sys.stderr)
        for m in got:
            e = exports.setdefault(m.group(1), {'of': int(m.group(3)), 'codes': {}})
            e['codes'][int(m.group(2))] = m.group(4)
    if not exports:
        sys.exit('no Neskuchno log code was read')
    out = []
    for eid in sorted(exports, key=lambda k: int(k, 36)):
        e = exports[eid]
        have = sorted(e['codes'])
        missing = [n for n in range(1, e['of'] + 1) if n not in e['codes']]
        print('export %s: %d of %d codes%s' % (eid, len(have), e['of'], (', missing ' + ' '.join(map(str, missing))) if missing else ''), file=sys.stderr)
        lines = []
        for n in have:                       # newest first
            lines += unpack(e['codes'][n])
            if n + 1 in missing:
                lines.append('... [code %d of export %s missing: older lines lost here]' % (n + 1, eid))
        out += ['# export %s (%d of %d codes)' % (eid, len(have), e['of'])] + lines[::-1]
    text = '\n'.join(out) + '\n'
    if a.out:
        with open(a.out, 'w', encoding='utf-8') as f:
            f.write(text)
        print('wrote %s (%d lines)' % (a.out, len(out)), file=sys.stderr)
    else:
        sys.stdout.write(text)


if __name__ == '__main__':
    main()
