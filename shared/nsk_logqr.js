'use strict';
/**
 * nsk_logqr.js - the app page's Log view (0.9.8, 0.9.9): the owner found photographing the log's text pages off the screen impossible for its
 * size, so the Log view shows the log, newest first, as QR codes, two a screen; the photos of the screens are read back by
 * tools/read_log_qr.py (or any QR reader: each code is plain text).
 * 0.9.9: the first press shows the key lines in full (keyLines, drawKeys: the CarPlay turn box, the KOMBI's shown slots, the target event,
 * the snapshot, the display data), large and wrapped, for one photo read by eye: the car's photos of Dec 7 2026 had them cut at 46
 * characters in the QR screens' left column. And every code now sits inside the part of the page the car shows: in the kit's full layout
 * (kit/runtime/display.js FULL.src) only x 12-1588, y 38-520 of the 1600 x 520 page is on screen, the rest is under the header or past the
 * screen's edge; 0.9.8's codes started at y 2, their top finder patterns went under the header and none was read (bench, the car's geometry).
 *
 * A code's text: `NSK1:<export>:<n>:<of>:<data>`, all in the QR alphanumeric set: export (the time of the export in base 36, so codes of two
 * exports are not mixed), n of `of` (from 1, newest first), data the code's lines (newest first, one a line) deflated (raw) and in base 32
 * (RFC 4648 letters, no padding). Each code stands alone: one missing or unreadable code loses its lines only.
 * Version 23 at level M (109 modules: 468 px at 4 px a module with the quiet zone; 0.9.8: version 26, 516 px, too tall for the part shown);
 * a line too long for a code alone is cut.
 *
 * Read-only towards the car like everything else: it reads the app's own log. Plain Node 8: no `?.`, no `??`.
 */
const zlib = require('zlib');
const QR = require('./nsk_qr');

const VERSION = 23, ECL = 'M';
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

// the app page's Log view (1600 x 520). Only SHOWN is on the car's screen (kit/runtime/display.js FULL.src: the tab bar's 38 px go to the
// header, 12 px a side are trimmed); nothing of the view is drawn outside it. Two codes on the right, 4 px a module ((109 + 8) * 4 = 468 px
// with the quiet zone); on the left which screen it is and the newest lines of its codes, cut
const SHOWN = { x: 12, y: 38, w: 1576, h: 482 };
const QR_M = 4, QR_SIDE = (VERSION * 4 + 17 + 8) * QR_M;
const QR_X = SHOWN.x + SHOWN.w - 2 - 2 * QR_SIDE, QR_Y = SHOWN.y + Math.floor((SHOWN.h - QR_SIDE) / 2);
const PREVIEW_ROWS = 10, PREVIEW_PX = QR_X - 16 - 40;          // the left column's lines are cut to its width (0.9.8: 46 characters)
const LIT = { literal: true };

/** How many screens an export takes (two codes a screen; at least one). */
function screens(exp) { return Math.max(1, Math.ceil(exp.codes.length / 2)); }

/** Screen n (from 1) of an export on a kit canvas (kit/runtime/canvas.js). exp.src: the lines exported; cache: codes already made. */
function drawScreen(cv, exp, n, cache) {
    const a = (n - 1) * 2, of = screens(exp);
    cv.text('Log as QR codes', 40, 78, 34, '#ffffff', LIT);
    if (!exp.codes.length) { cv.text('The log is empty.', 40, 140, 24, '#c8d0dc', LIT); return; }
    const last = Math.min(exp.codes.length, a + 2);
    cv.text('Screen ' + n + ' / ' + of + '   codes ' + (a + 1) + (last > a + 1 ? '-' + last : '') + ' of ' + exp.codes.length, 40, 114, 24, '#e8eefc', LIT);
    cv.text('newest first, export ' + exp.id, 40, 144, 20, '#9aa7b8', LIT);
    cv.text('Photograph the whole screen, both codes.', 40, 172, 20, '#9aa7b8', LIT);
    for (let k = a; k < last; k++) {
        if (!cache[k]) cache[k] = codeOf(exp.codes[k]);
        drawCode(cv, cache[k], QR_X + (k - a) * QR_SIDE, QR_Y, QR_M);
    }
    // this screen's newest lines, cut: the time of day and the message
    let from = 0;
    for (let k = 0; k < a; k++) from += exp.counts[k];
    const rows = (exp.src || []).slice(from, from + PREVIEW_ROWS).map((l) => wrapText(cv, /^\d{4}-\d\d-\d\dT/.test(l) ? l.slice(11, 19) + l.slice(24) : l, 18, PREVIEW_PX)[0] || '');
    rows.forEach((r, i) => cv.text(r, 40, 214 + i * 25, 18, /\b(ERROR|FATAL)\b/.test(r) ? '#ff8a7a' : /\bWARN\b/.test(r) ? '#ffc46b' : '#c8d0dc', LIT));
    cv.text(n < of ? 'Log: next screen' : 'Log: back to the status' + (exp.left ? ' (' + exp.left + ' older lines left out)' : ''), 40, 500, 22, '#6f7b8c', LIT);
}

// 0.9.9: the key lines, each the newest few of its kind in full, for the CarPlay route check (docs/PARKED_TEST_PLAN.md step 12). pri: the
// order they get room in (the first of each kind first), they are shown grouped as listed. 0.9.14: the route's lines first (the arrows did
// not show on 0.9.12, the owner, Dec 8 2026: which link of the chain broke), and what this unit lacks (the build leaves it out)
const KEYS = [
    { name: 'fail-safe', re: /^FAIL-SAFE: (?!the car is switching off)/, pri: [0.3, 3.1], quiet: true },     // 0.19.1: why Neskuchno went off by itself (every drive's own end is no failure; quiet: no row while it never did)
    // 0.25.1: what was on the cluster then, and how the last Show's layers came (quiet: no row before a first Show)
    { name: 'at the fail-safe', re: /^at the fail-safe: /, pri: [0.4], quiet: true },
    { name: 'layers', re: /^(cluster display: |layers: )/, pri: [2.45, 2.46, 2.47], quiet: true },
    { name: 'unit lacks', re: /^this unit has no /, pri: [0.5, 7] },                                          // 0.9.14: interfaces and fields the build left out
    { name: 'route flags', re: /^route flag /, pri: [1, 4.5, 5.5] },                                          // 0.9.10: a route runs (raw); 0.9.14: the provider
    { name: 'route', re: /^route: (a route runs|the route ended|the first turn|no turn for)/, pri: [1.5, 6] },  // 0.9.14: the route's start and end, the card
    { name: 'route list', re: /^route: (reply|the list says|asking failed|asking without|this kit)/, pri: [2, 6.5] },        // 0.9.10: what queryContent answered; 0.9.15: the kinds the unit refused
    { name: 'CarPlay turn box', re: /^CarPlay turn box \(/, pri: [2.5, 9, 11] },
    { name: 'KOMBI slots shown', re: /^KOMBI slots shown: /, pri: [3, 9.5] },
    { name: 'cluster-render target', re: /^target \S+ .*guide_disabled /, pri: [3.5, 10] },
    { name: 'snapshot', re: /^log opened, version /, pri: [4] },
    { name: 'display data', re: /^assist DisplayDataServer2?( members)?: /, pri: [8, 8, 8, 8] },
    { name: 'tachometer word', re: /^tachometer word: /, pri: [7.5, 11.5] },                                  // 0.9.11: OFF / READY, with the state and the rpm
    { name: 'fuel counter', re: /^fuel counter: /, pri: [2.6, 7.2, 10.5], quiet: true },     // 0.22.0: its raw value once, its litres against the trip computer's (quiet: no row while the car sends none)
    { name: 'smoothness', re: /^smoothness: /, pri: [2.2, 7.8], quiet: true },  // 0.16.2: the frames' pace, the car's rpm and speed samples, the bars' lag (quiet: no row while not in the log)
    // 0.17.0: the automatic Show (setting autoShow): the app's start with the setting on (did mgu Store start it at the boot?), its tries,
    // its guard turning it off (quiet: no row while the setting was never on)
    { name: 'automatic Show', re: /^(automatic Show|Neskuchno started: .*automatic Show)/, pri: [2.3, 3.2, 6.8, 9.8], quiet: true },
    // 0.23.1: BMW's own messages: the car's list as it came, and when their place is free (quiet: no row while the car never sent it)
    { name: 'BMW messages', re: /^BMW messages: (list|new message|shown now|numbers|doors) /, pri: [2.3, 8.2], quiet: true },     // 0.24.0: what the car sends of them, raw
    { name: 'message drawn', re: /^BMW messages: (drawn|number|BC) ?/, pri: [2.35, 8.3], quiet: true },
    // 0.18.1: cluster-render's loss guard: strikes, quarantines, apps let back one at a time (quiet: no row while it never spoke)
    { name: 'loss guard', re: /^cluster-render loss guard: /, pri: [2.4, 8.5], quiet: true },
];
const LINE = /^\d{4}-\d\d-\d\dT(\d\d:\d\d:\d\d)[.\d]*Z (\w+) ([\s\S]*)$/;

/** The key lines of the log (lines newest first): [{ name, items: [{ time, level, msg }] (newest first), pri }] in KEYS' order. */
function keyLines(lines) {
    const out = KEYS.map((k) => ({ name: k.name, items: [], pri: k.pri, quiet: !!k.quiet }));
    (lines || []).forEach((l) => {
        const m = LINE.exec(String(l));
        if (!m) return;
        for (let i = 0; i < KEYS.length; i++) {
            if (KEYS[i].re.test(m[3])) {
                if (out[i].items.length < KEYS[i].pri.length) out[i].items.push({ time: m[1], level: m[2], msg: m[3] });
                break;
            }
        }
    });
    return out;
}

/** Text cut into rows no wider than `width` px at `size` (the canvas's own measure); a row ends after a space or comma where it can. The
 *  rows joined give the text back unchanged. */
function wrapText(cv, text, size, width) {
    const rows = [];
    let s = String(text);
    const fits = (k) => cv.textWidth(s.slice(0, k), size, LIT) <= width;
    while (s.length) {
        if (fits(s.length)) { rows.push(s); break; }
        let lo = 1, hi = s.length;
        while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (fits(mid)) lo = mid; else hi = mid; }
        let cut = lo;
        const br = Math.max(s.lastIndexOf(' ', lo - 1), s.lastIndexOf(',', lo - 1));
        if (br >= Math.floor(lo * 0.6)) cut = br + 1;
        rows.push(s.slice(0, cut));
        s = s.slice(cut);
    }
    return rows;
}

// the key screen: rows from y 144, 27 px apart, down to 512 (inside SHOWN); the time in a column of its own
const KEY_SIZE = 22, KEY_ROW = 27, KEY_TOP = 144, KEY_ROWS = Math.floor((SHOWN.y + SHOWN.h - 8 - KEY_TOP) / KEY_ROW) + 1, KEY_X = 28;
const KEY_W = SHOWN.x + SHOWN.w - 16 - KEY_X;

/** The rows of the key screen: [{ time, text, col }] (time only on an item's first row), and whether items were left out for room. */
function keyRows(cv, keys) {
    const tw = cv.textWidth('00:00:00  ', KEY_SIZE, LIT);
    const items = [];
    keys.forEach((k, g) => {
        if (!k.items.length && !k.quiet) items.push({ g: g, pri: k.pri[0], time: '', msg: k.name + ': not in the log', col: '#9aa7b8' });
        k.items.forEach((it, j) => items.push({ g: g, j: j, pri: k.pri[j], time: it.time, msg: it.msg,
            col: /^(ERROR|FATAL)$/.test(it.level) ? '#ff8a7a' : it.level === 'WARN' ? '#ffc46b' : '#e8eefc' }));
    });
    items.forEach((it) => { it.rows = wrapText(cv, it.msg, KEY_SIZE, KEY_W - tw); });
    // room by priority; one row kept for the note when anything is left out
    const order = items.slice().sort((p, q) => p.pri - q.pri || p.g - q.g || p.j - q.j);
    const total = items.reduce((n, it) => n + it.rows.length, 0);
    const room = total > KEY_ROWS ? KEY_ROWS - 1 : KEY_ROWS;
    let used = 0;
    order.forEach((it) => { if (used + it.rows.length <= room) { it.keep = true; used += it.rows.length; } });
    const rows = [];
    items.filter((it) => it.keep).forEach((it) => it.rows.forEach((r, i) => rows.push({ time: i ? '' : it.time, text: r, col: it.col })));
    return { rows: rows, cut: items.some((it) => !it.keep), tw: tw };
}

/** The key screen on a kit canvas: keys from keyLines(); info { version, screens (of the QR export, or 0) }. */
function drawKeys(cv, keys, info) {
    const i = info || {};
    cv.text('Log: key lines, in full', 40, 78, 34, '#ffffff', LIT);
    cv.text('version ' + (i.version || '?') + ', times UTC, newest first. Photograph this screen.  Log: the whole log as QR codes' +
        (i.screens ? ' (' + i.screens + ' screens)' : '') + '.', 40, 110, 20, '#9aa7b8', LIT);
    const L = keyRows(cv, keys || []);
    L.rows.forEach((r, n) => {
        const y = KEY_TOP + n * KEY_ROW;
        if (r.time) cv.text(r.time, KEY_X, y, KEY_SIZE, '#6f7b8c', LIT);
        cv.text(r.text, KEY_X + L.tw, y, KEY_SIZE, r.col, LIT);
    });
    if (L.cut) cv.text('More of these lines are in the QR codes.', KEY_X + L.tw, KEY_TOP + L.rows.length * KEY_ROW, KEY_SIZE, '#6f7b8c', LIT);
}

module.exports = { exportLog, readCode, drawCode, codeOf, drawScreen, screens, keyLines, wrapText, keyRows, drawKeys, base32, unbase32, maxBytes,
    VERSION, ECL, MAX_CODES, QR_SIDE, QR_X, QR_Y, SHOWN, KEY_ROWS };
