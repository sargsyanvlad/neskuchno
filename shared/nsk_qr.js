'use strict';
/**
 * nsk_qr.js - a QR code encoder (ISO/IEC 18004, model 2), Neskuchno's own (0.9.8): the app page shows the log as QR codes, so a phone's
 * photos carry it off the car (shared/nsk_logqr.js, tools/read_log_qr.py).
 *
 * Alphanumeric and byte modes, the four error correction levels, versions 1 to 40, the eight masks (the lowest penalty, or a fixed one).
 * Checked against an independent encoder for every version, level and mask (test/qr.test.js keeps a sample of its matrices).
 * Plain Node 8, no dependencies, no `?.`, no `??`.
 */

const ALNUM = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:';
const LEVELS = { L: { fmt: 1, i: 0 }, M: { fmt: 0, i: 1 }, Q: { fmt: 3, i: 2 }, H: { fmt: 2, i: 3 } };

// error correction codewords per block and the number of blocks, by level (L, M, Q, H) and version (index 0 unused)
const ECC_PER_BLOCK = [
    [0, 7, 10, 15, 20, 26, 18, 20, 24, 30, 18, 20, 24, 26, 30, 22, 24, 28, 30, 28, 28, 28, 28, 30, 30, 26, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
    [0, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26, 26, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28],
    [0, 13, 22, 18, 26, 18, 24, 18, 22, 20, 24, 28, 26, 24, 20, 30, 24, 28, 28, 26, 30, 28, 30, 30, 30, 30, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
    [0, 17, 28, 22, 16, 22, 28, 26, 26, 24, 28, 24, 28, 22, 24, 24, 30, 28, 28, 26, 28, 30, 24, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
];
const BLOCKS = [
    [0, 1, 1, 1, 1, 1, 2, 2, 2, 2, 4, 4, 4, 4, 4, 6, 6, 6, 6, 7, 8, 8, 9, 9, 10, 12, 12, 12, 13, 14, 15, 16, 17, 18, 19, 19, 20, 21, 22, 24, 25],
    [0, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16, 17, 17, 18, 20, 21, 23, 25, 26, 28, 29, 31, 33, 35, 37, 38, 40, 43, 45, 47, 49],
    [0, 1, 1, 2, 2, 4, 4, 6, 6, 8, 8, 8, 10, 12, 16, 12, 17, 16, 18, 21, 20, 23, 23, 25, 27, 29, 34, 34, 35, 38, 40, 43, 45, 48, 51, 53, 56, 59, 62, 65, 68],
    [0, 1, 1, 2, 4, 4, 4, 5, 6, 8, 8, 11, 11, 16, 16, 18, 16, 19, 21, 25, 25, 25, 34, 30, 32, 35, 37, 40, 42, 45, 48, 51, 54, 57, 60, 63, 66, 70, 74, 77, 81],
];

function level(ecl) {
    const l = LEVELS[String(ecl || 'M').toUpperCase()];
    if (!l) throw new Error('QR: no error correction level ' + ecl);
    return l;
}

/** The modules a version has for data and error correction (everything but the function patterns), in bits. */
function rawModules(ver) {
    let n = (16 * ver + 128) * ver + 64;
    if (ver >= 2) {
        const align = Math.floor(ver / 7) + 2;
        n -= (25 * align - 10) * align - 55;
        if (ver >= 7) n -= 36;
    }
    return n;
}

/** Data codewords (8 bits) a version holds at a level. */
function dataCodewords(ver, ecl) {
    const l = level(ecl);
    return Math.floor(rawModules(ver) / 8) - ECC_PER_BLOCK[l.i][ver] * BLOCKS[l.i][ver];
}

/** The centres of the alignment patterns, the same list for rows and columns. */
function alignmentPositions(ver) {
    if (ver === 1) return [];
    const n = Math.floor(ver / 7) + 2, size = ver * 4 + 17;
    const step = ver === 32 ? 26 : Math.ceil((ver * 4 + 4) / (n * 2 - 2)) * 2;
    const out = [6];
    for (let pos = size - 7; out.length < n; pos -= step) out.splice(1, 0, pos);
    return out;
}

// ------------------------------------------------------------------------------------------------ Reed-Solomon over GF(256), x^8+x^4+x^3+x^2+1
function gfMul(x, y) {
    let z = 0;
    for (let i = 7; i >= 0; i--) {
        z = (z << 1) ^ ((z >>> 7) * 0x11d);
        z ^= ((y >>> i) & 1) * x;
    }
    return z & 0xff;
}

function rsDivisor(degree) {
    const r = [];
    for (let i = 0; i < degree - 1; i++) r.push(0);
    r.push(1);
    let root = 1;
    for (let i = 0; i < degree; i++) {
        for (let j = 0; j < r.length; j++) {
            r[j] = gfMul(r[j], root);
            if (j + 1 < r.length) r[j] ^= r[j + 1];
        }
        root = gfMul(root, 0x02);
    }
    return r;
}

function rsRemainder(data, divisor) {
    const r = divisor.map(() => 0);
    data.forEach((b) => {
        const f = b ^ r.shift();
        r.push(0);
        divisor.forEach((c, i) => { r[i] ^= gfMul(c, f); });
    });
    return r;
}

// ------------------------------------------------------------------------------------------------ data bits
function countBits(mode, ver) {
    const k = ver <= 9 ? 0 : ver <= 26 ? 1 : 2;
    return (mode === 'alnum' ? [9, 11, 13] : [8, 16, 16])[k];
}

/** True when every character of a string is in the alphanumeric set (digits, A-Z, space and $%*+-./:). */
function isAlnum(s) {
    for (let i = 0; i < s.length; i++) if (ALNUM.indexOf(s[i]) < 0) return false;
    return true;
}

/** The bits a text takes in a mode, header included, at a version. */
function segmentBits(text, mode, ver) {
    const n = mode === 'alnum' ? text.length : Buffer.byteLength(text, 'utf8');
    const body = mode === 'alnum' ? Math.floor(n / 2) * 11 + (n % 2) * 6 : n * 8;
    return 4 + countBits(mode, ver) + body;
}

/** The longest alphanumeric text a version holds at a level. */
function alnumCapacity(ver, ecl) {
    const bits = dataCodewords(ver, ecl) * 8 - 4 - countBits('alnum', ver);
    let n = Math.floor(bits / 11) * 2;
    if (bits - Math.floor(n / 2) * 11 >= 6) n++;
    return Math.min(n, (1 << countBits('alnum', ver)) - 1);
}

function pushBits(bits, value, len) { for (let i = len - 1; i >= 0; i--) bits.push((value >>> i) & 1); }

function dataBytes(text, mode, ver, ecl) {
    const bits = [];
    if (mode === 'alnum') {
        pushBits(bits, 0x2, 4);
        pushBits(bits, text.length, countBits(mode, ver));
        let i = 0;
        for (; i + 1 < text.length; i += 2) pushBits(bits, ALNUM.indexOf(text[i]) * 45 + ALNUM.indexOf(text[i + 1]), 11);
        if (i < text.length) pushBits(bits, ALNUM.indexOf(text[i]), 6);
    } else {
        const b = Buffer.from(text, 'utf8');
        pushBits(bits, 0x4, 4);
        pushBits(bits, b.length, countBits(mode, ver));
        for (let i = 0; i < b.length; i++) pushBits(bits, b[i], 8);
    }
    const cap = dataCodewords(ver, ecl) * 8;
    pushBits(bits, 0, Math.min(4, cap - bits.length));        // the terminator
    pushBits(bits, 0, (8 - (bits.length % 8)) % 8);
    for (let pad = 0xec; bits.length < cap; pad ^= 0xec ^ 0x11) pushBits(bits, pad, 8);
    const out = [];
    for (let i = 0; i < bits.length; i += 8) {
        let v = 0;
        for (let j = 0; j < 8; j++) v = (v << 1) | bits[i + j];
        out.push(v);
    }
    return out;
}

/** The data codewords split in blocks, each with its error correction, interleaved. */
function withEcc(data, ver, ecl) {
    const l = level(ecl);
    const nBlocks = BLOCKS[l.i][ver], eccLen = ECC_PER_BLOCK[l.i][ver];
    const raw = Math.floor(rawModules(ver) / 8);
    const nShort = nBlocks - (raw % nBlocks), shortLen = Math.floor(raw / nBlocks);
    const div = rsDivisor(eccLen);
    const blocks = [];
    for (let i = 0, k = 0; i < nBlocks; i++) {
        const dat = data.slice(k, k + shortLen - eccLen + (i < nShort ? 0 : 1));
        k += dat.length;
        const ecc = rsRemainder(dat, div);
        if (i < nShort) dat.push(0);
        blocks.push(dat.concat(ecc));
    }
    const out = [];
    for (let i = 0; i < blocks[0].length; i++) {
        for (let j = 0; j < blocks.length; j++) if (i !== shortLen - eccLen || j >= nShort) out.push(blocks[j][i]);
    }
    return out;
}

// ------------------------------------------------------------------------------------------------ the matrix
const MASKS = [
    (x, y) => (x + y) % 2 === 0,
    (x, y) => y % 2 === 0,
    (x) => x % 3 === 0,
    (x, y) => (x + y) % 3 === 0,
    (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0,
    (x, y) => (x * y) % 2 + (x * y) % 3 === 0,
    (x, y) => ((x * y) % 2 + (x * y) % 3) % 2 === 0,
    (x, y) => ((x + y) % 2 + (x * y) % 3) % 2 === 0,
];

class Matrix {
    constructor(ver) {
        this.ver = ver;
        this.size = ver * 4 + 17;
        this.m = new Uint8Array(this.size * this.size);       // 1 = dark
        this.fn = new Uint8Array(this.size * this.size);      // 1 = a function module (not data)
    }
    get(x, y) { return this.m[y * this.size + x]; }
    setFn(x, y, dark) { const i = y * this.size + x; this.m[i] = dark ? 1 : 0; this.fn[i] = 1; }
}

function drawFunctions(q) {
    const s = q.size;
    for (let i = 0; i < s; i++) { q.setFn(6, i, i % 2 === 0); q.setFn(i, 6, i % 2 === 0); }
    [[3, 3], [s - 4, 3], [3, s - 4]].forEach((c) => {
        for (let dy = -4; dy <= 4; dy++) {
            for (let dx = -4; dx <= 4; dx++) {
                const x = c[0] + dx, y = c[1] + dy, d = Math.max(Math.abs(dx), Math.abs(dy));
                if (x >= 0 && x < s && y >= 0 && y < s) q.setFn(x, y, d !== 2 && d !== 4);
            }
        }
    });
    const al = alignmentPositions(q.ver), n = al.length;
    for (let i = 0; i < n; i++) {
        for (let j = 0; j < n; j++) {
            if ((i === 0 && j === 0) || (i === 0 && j === n - 1) || (i === n - 1 && j === 0)) continue;
            for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) q.setFn(al[i] + dx, al[j] + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
        }
    }
    drawFormat(q, 0, 0);        // reserved now, written with the mask
    if (q.ver >= 7) {
        let r = q.ver;
        for (let i = 0; i < 12; i++) r = (r << 1) ^ ((r >>> 11) * 0x1f25);
        const bits = (q.ver << 12) | r;
        for (let i = 0; i < 18; i++) {
            const dark = ((bits >>> i) & 1) === 1, a = s - 11 + (i % 3), b = Math.floor(i / 3);
            q.setFn(a, b, dark);
            q.setFn(b, a, dark);
        }
    }
}

/** The 15 format bits for a level's format value and a mask. */
function formatBits(fmt, mask) {
    const data = (fmt << 3) | mask;
    let r = data;
    for (let i = 0; i < 10; i++) r = (r << 1) ^ ((r >>> 9) * 0x537);
    return ((data << 10) | r) ^ 0x5412;
}

function drawFormat(q, fmt, mask) {
    const bits = formatBits(fmt, mask), s = q.size, bit = (i) => ((bits >>> i) & 1) === 1;
    for (let i = 0; i <= 5; i++) q.setFn(8, i, bit(i));
    q.setFn(8, 7, bit(6));
    q.setFn(8, 8, bit(7));
    q.setFn(7, 8, bit(8));
    for (let i = 9; i < 15; i++) q.setFn(14 - i, 8, bit(i));
    for (let i = 0; i < 8; i++) q.setFn(s - 1 - i, 8, bit(i));
    for (let i = 8; i < 15; i++) q.setFn(8, s - 15 + i, bit(i));
    q.setFn(8, s - 8, true);        // the dark module
}

function drawData(q, cw) {
    const s = q.size;
    let i = 0;
    for (let right = s - 1; right >= 1; right -= 2) {
        if (right === 6) right = 5;
        for (let v = 0; v < s; v++) {
            for (let j = 0; j < 2; j++) {
                const x = right - j, up = ((right + 1) & 2) === 0, y = up ? s - 1 - v : v, k = y * s + x;
                if (q.fn[k]) continue;
                q.m[k] = i < cw.length * 8 ? (cw[i >>> 3] >>> (7 - (i & 7))) & 1 : 0;
                i++;
            }
        }
    }
}

function applyMask(q, mask) {
    const s = q.size, f = MASKS[mask];
    for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) { const k = y * s + x; if (!q.fn[k] && f(x, y)) q.m[k] ^= 1; }
}

/** The standard penalty of a masked matrix (runs, 2x2 blocks, finder-like patterns, the dark share); only picks the mask. */
function penalty(q) {
    const s = q.size, m = q.m;
    let p = 0, dark = 0;
    const line = (get) => {
        let run = 1;
        for (let i = 1; i <= s; i++) {
            if (i < s && get(i) === get(i - 1)) { run++; continue; }
            if (run >= 5) p += 3 + run - 5;
            run = 1;
        }
        for (let i = 0; i + 7 <= s; i++) {
            if (get(i) && !get(i + 1) && get(i + 2) && get(i + 3) && get(i + 4) && !get(i + 5) && get(i + 6)) {
                const before = i >= 4 && !get(i - 1) && !get(i - 2) && !get(i - 3) && !get(i - 4);
                const after = i + 11 <= s && !get(i + 7) && !get(i + 8) && !get(i + 9) && !get(i + 10);
                if (before || after) p += 40;
            }
        }
    };
    for (let y = 0; y < s; y++) line((x) => m[y * s + x]);
    for (let x = 0; x < s; x++) line((y) => m[y * s + x]);
    for (let y = 0; y + 1 < s; y++) {
        for (let x = 0; x + 1 < s; x++) {
            const c = m[y * s + x];
            if (c === m[y * s + x + 1] && c === m[(y + 1) * s + x] && c === m[(y + 1) * s + x + 1]) p += 3;
        }
    }
    for (let i = 0; i < m.length; i++) dark += m[i];
    p += (Math.ceil(Math.abs(dark * 20 - m.length * 10) / m.length) - 1) * 10;
    return p;
}

/**
 * Encode a text. opts: ecl ('L', 'M', 'Q', 'H'; default 'M'), minVersion / maxVersion (1-40), version (that one only), mask (0-7, else
 * the lowest penalty), mode ('alnum' or 'byte'; default alnum when every character is in its set).
 * Returns { version, size, mask, ecl, mode, get(x, y) (1 dark), modules (Uint8Array, row by row) }; throws when the text does not fit.
 */
function encode(text, opts) {
    const o = opts || {};
    const ecl = String(o.ecl || 'M').toUpperCase();
    const l = level(ecl);
    const mode = o.mode || (isAlnum(text) ? 'alnum' : 'byte');
    if (mode === 'alnum' && !isAlnum(text)) throw new Error('QR: not alphanumeric');
    const v0 = o.version || o.minVersion || 1, v1 = o.version || o.maxVersion || 40;
    let ver = 0;
    for (let v = v0; v <= v1; v++) {
        const n = mode === 'alnum' ? text.length : Buffer.byteLength(text, 'utf8');
        if (n < (1 << countBits(mode, v)) && segmentBits(text, mode, v) <= dataCodewords(v, ecl) * 8) { ver = v; break; }
    }
    if (!ver) throw new Error('QR: ' + text.length + ' characters do not fit in versions ' + v0 + '-' + v1 + ' at ' + ecl);
    const cw = withEcc(dataBytes(text, mode, ver, ecl), ver, ecl);
    const q = new Matrix(ver);
    drawFunctions(q);
    drawData(q, cw);
    let mask = o.mask;
    if (mask === undefined || mask === null) {
        let best = Infinity;
        for (let k = 0; k < 8; k++) {
            applyMask(q, k);
            drawFormat(q, l.fmt, k);
            const p = penalty(q);
            if (p < best) { best = p; mask = k; }
            applyMask(q, k);        // undone (the mask is its own inverse)
        }
    }
    applyMask(q, mask);
    drawFormat(q, l.fmt, mask);
    return { version: ver, size: q.size, mask: mask, ecl: ecl, mode: mode, modules: q.m, get: (x, y) => q.get(x, y) };
}

module.exports = { encode, alnumCapacity, dataCodewords, rawModules, alignmentPositions, formatBits, isAlnum, ALNUM };
