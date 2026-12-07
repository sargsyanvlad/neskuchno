'use strict';
/**
 * nsk_logqr.js - the log as QR codes (0.9.8): the owner found photographing the log's text pages off the screen impossible for its size, so
 * the app page's Log view shows the log, newest first, as QR codes, two a screen; the photos of the screens are read back by
 * tools/read_log_qr.py (or any QR reader: each code is plain text).
 *
 * A code's text: `NSK1:<export>:<n>:<of>:<data>`, all in the QR alphanumeric set: export (the time of the export in base 36, so codes of two
 * exports are not mixed), n of `of` (from 1, newest first), data the code's lines (newest first, one a line) deflated (raw) and in base 32
 * (RFC 4648 letters, no padding). Each code stands alone: one missing or unreadable code loses its lines only.
 * Version 26 at level M (121 modules: 516 px at 4 px a module with the quiet zone); a line too long for a code alone is cut.
 *
 * Read-only towards the car like everything else: it reads the app's own log. Plain Node 8: no `?.`, no `??`.
 */
const zlib = require('zlib');
const QR = require('./nsk_qr');

const VERSION = 26, ECL = 'M';
const HEAD_MAX = 21;                 // 'NSK1:' + export (7) + ':' + n (3) + ':' + of (3) + ':'
const MAX_CODES = 60;                // 30 screens at most; older lines are left out
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

function base32(buf) {
    let out = '', acc = 0, bits = 0;
    for (let i = 0; i < buf.length; i++) {
        acc = (acc << 8) | buf[i];
        bits += 8;
        while (bits >= 5) { out += B32[(acc >>> (bits - 5)) & 31]; bits -= 5; }
        acc &= (1 << bits) - 1;
    }
    if (bits > 0) out += B32[(acc << (5 - bits)) & 31];
    return out;
}

function unbase32(s) {
    const out = [];
    let acc = 0, bits = 0;
    for (let i = 0; i < s.length; i++) {
        const v = B32.indexOf(s[i]);
        if (v < 0) throw new Error('not base 32');
        acc = (acc << 5) | v;
        bits += 5;
        if (bits >= 8) { out.push((acc >>> (bits - 8)) & 255); bits -= 8; }
        acc &= (1 << bits) - 1;
    }
    return Buffer.from(out);
}

const pack = (lines) => zlib.deflateRawSync(Buffer.from(lines.join('\n'), 'utf8'), { level: 9 });

/** The most bytes of deflated data a code carries. */
function maxBytes(ver, ecl) { return Math.floor((QR.alnumCapacity(ver || VERSION, ecl || ECL) - HEAD_MAX) * 5 / 8); }

/** A line cut so that it alone fits in `max` deflated bytes (the cut is marked). */
function cutLine(line, max) {
    let lo = 0, hi = line.length;
    while (lo < hi) {
        const mid = Math.ceil((lo + hi) / 2);
        if (pack([line.slice(0, mid) + ' [cut]']).length <= max) lo = mid; else hi = mid - 1;
    }
    return line.slice(0, lo) + ' [cut]';
}

/**
 * The log's lines (newest first) as the texts of QR codes. opts: { now (ms), version, ecl, maxCodes }.
 * Returns { id, codes: [text], counts: [lines in each code], lines (how many went in), left (older lines left out) }.
 */
function exportLog(lines, opts) {
    const o = opts || {};
    const max = maxBytes(o.version, o.ecl), limit = o.maxCodes || MAX_CODES;
    const id = Math.floor((o.now || Date.now()) / 1000).toString(36).toUpperCase().slice(-7);
    const chunks = [];
    let i = 0, guess = 40;
    while (i < lines.length && chunks.length < limit) {
        const fits = (k) => pack(lines.slice(i, i + k)).length <= max;
        let k;
        if (!fits(1)) {
            chunks.push({ data: pack([cutLine(lines[i], max)]), n: 1 });
            i += 1;
            continue;
        }
        // the most lines that fit: grow from the last chunk's count, then halve the gap
        let lo = 1, hi = Math.min(lines.length - i, Math.max(2, guess));
        while (hi < lines.length - i && fits(hi)) { lo = hi; hi = Math.min(lines.length - i, hi * 2); }
        if (fits(hi)) lo = hi;
        else {
            while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (fits(mid)) lo = mid; else hi = mid; }
        }
        k = lo;
        chunks.push({ data: pack(lines.slice(i, i + k)), n: k });
        guess = k;
        i += k;
    }
    const of = chunks.length;
    return {
        id: id,
        codes: chunks.map((c, j) => 'NSK1:' + id + ':' + (j + 1) + ':' + of + ':' + base32(c.data)),
        counts: chunks.map((c) => c.n),
        lines: i,
        left: lines.length - i,
    };
}

/** A code's text back to { id, n, of, lines } (null when it is not one of ours); for the tests and the bench (the tool does the same). */
function readCode(text) {
    const m = /^NSK1:([0-9A-Z]+):(\d+):(\d+):([A-Z2-7]*)$/.exec(String(text || ''));
    if (!m) return null;
    const raw = zlib.inflateRawSync(unbase32(m[4])).toString('utf8');
    return { id: m[1], n: Number(m[2]), of: Number(m[3]), lines: raw.split('\n') };
}

/** Draw a code on a kit canvas: white with a quiet zone of 4 modules, dark runs as rectangles; `m` px a module. Returns the side in px. */
function drawCode(cv, q, x, y, m) {
    const side = (q.size + 8) * m;
    cv.fillRect(x, y, side, side, '#ffffff');
    for (let r = 0; r < q.size; r++) {
        let c = 0;
        while (c < q.size) {
            if (!q.get(c, r)) { c++; continue; }
            let e = c;
            while (e < q.size && q.get(e, r)) e++;
            cv.fillRect(x + (4 + c) * m, y + (4 + r) * m, (e - c) * m, m, '#000000');
            c = e;
        }
    }
    return side;
}

/** The QR code of a text at the export's version and level. */
function codeOf(text) { return QR.encode(text, { version: VERSION, ecl: ECL }); }

// the app page's Log view (1600 x 520): two codes on the right, 4 px a module ((121 + 8) * 4 = 516 px with the quiet zone); on the left
// which screen it is and the newest lines of its codes
const PAGE_W = 1600, QR_M = 4, QR_SIDE = (VERSION * 4 + 17 + 8) * QR_M;
const PREVIEW_ROWS = 10, PREVIEW_W = 46;

/** How many screens an export takes (two codes a screen; at least one). */
function screens(exp) { return Math.max(1, Math.ceil(exp.codes.length / 2)); }

/** Screen n (from 1) of an export on a kit canvas (kit/runtime/canvas.js). exp.src: the lines exported; cache: codes already made. */
function drawScreen(cv, exp, n, cache) {
    const a = (n - 1) * 2, x0 = PAGE_W - 2 * QR_SIDE - 2, of = screens(exp);
    cv.text('Log as QR codes', 40, 40, 36, '#ffffff', { literal: true });
    if (!exp.codes.length) { cv.text('The log is empty.', 40, 110, 26, '#c8d0dc', { literal: true }); return; }
    const last = Math.min(exp.codes.length, a + 2);
    cv.text('Screen ' + n + ' / ' + of + '   codes ' + (a + 1) + (last > a + 1 ? '-' + last : '') + ' of ' + exp.codes.length, 40, 88, 26, '#e8eefc', { literal: true });
    cv.text('newest first, export ' + exp.id, 40, 122, 22, '#9aa7b8', { literal: true });
    cv.text('Photograph the screen; Log shows the next.', 40, 152, 22, '#9aa7b8', { literal: true });
    for (let k = a; k < last; k++) {
        if (!cache[k]) cache[k] = codeOf(exp.codes[k]);
        drawCode(cv, cache[k], x0 + (k - a) * QR_SIDE, 2, QR_M);
    }
    // this screen's newest lines, cut: the time of day and the message
    let from = 0;
    for (let k = 0; k < a; k++) from += exp.counts[k];
    const rows = (exp.src || []).slice(from, from + PREVIEW_ROWS).map((l) => (/^\d{4}-\d\d-\d\dT/.test(l) ? l.slice(11, 19) + l.slice(24) : l).slice(0, PREVIEW_W));
    rows.forEach((r, i) => cv.text(r, 40, 200 + i * 27, 18, /\b(ERROR|FATAL)\b/.test(r) ? '#ff8a7a' : /\bWARN\b/.test(r) ? '#ffc46b' : '#c8d0dc', { literal: true }));
    cv.text(n < of ? 'Log: next screen' : 'Log: back to the status' + (exp.left ? ' (' + exp.left + ' older lines left out)' : ''), 40, 498, 22, '#6f7b8c', { literal: true });
}

module.exports = { exportLog, readCode, drawCode, codeOf, drawScreen, screens, base32, unbase32, maxBytes, VERSION, ECL, MAX_CODES, QR_SIDE };
