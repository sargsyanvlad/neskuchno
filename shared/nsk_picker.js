'use strict';
/**
 * nsk_picker.js - the app page's look picker (0.9.13). MIT.
 *
 * The owner (Dec 8 2026): "a menu with previews; I tap one and the cluster switches", in place of pressing Mode round the looks.
 * The page (1600 x 520, the part the car shows x 12-1588, y 38-520) is a grid of five by two (three by two until 0.10.0 brought
 * CURVE, four by two until 0.12.0, five by three from 0.16.0 until 0.19.2 took LENS out): AUTO, M, ID8 SPORT, CURVE, ID8 over
 * AMBER, HORIZON, POKER, WHITE (0.25.0) and the status card, one place (two from 0.19.3 to 0.24.0; what the page said before: SHOWING / OFF,
 * the choice, the engine's status, the signals).
 * Each look is a picture of it baked from the bench renderings (shared/nsk_thumbs.js, tools/bake_thumbs.py); AUTO's shows M and
 * ID8 SPORT side by side (it picks between them by the car's drive mode) and dims the one it does not show now.
 *
 * A tap on a picture (or the iDrive controller turned onto it and pressed) chooses that look: the same settings the Mode button
 * set (modeSource, manualMode), so the engine morphs to it while it shows and nothing else changes. Taps reach the page only where
 * the kit runs the screen (the Store's renderer, full-screen layout: kit/runtime/display.js); elsewhere (the HMI's own PNG page)
 * the Mode button stays and goes round the looks as before, and the page shows the choice.
 *
 * Pure: draws on the kit's recorder (kit/runtime/record.js) and reads / sets the settings it is given. Nothing reaches the cluster.
 */
const zlib = require('zlib');
const T = require('./nsk_thumbs');

/** The looks, in the grid's order; note: what AUTO does with each (as the model's AUTO: Sport and Sport+ M, the other modes ID8 SPORT). */
const LOOKS = [
    { id: 'AUTO', name: 'AUTO', note: 'M or ID8 SPORT' },
    { id: 'M', name: 'M', note: 'AUTO: Sport, Sport+' },
    { id: 'ID8M', name: 'ID8 SPORT', note: 'AUTO: the other modes' },
    { id: 'CURVE', name: 'CURVE', note: 'by hand' },
    { id: 'ID8', name: 'ID8', note: 'by hand' },
    { id: 'AMBER', name: 'AMBER', note: 'by hand' },
    { id: 'HORIZON', name: 'HORIZON', note: 'by hand' },
    { id: 'POKER', name: 'POKER', note: 'by hand' },
    { id: 'WHITE', name: 'WHITE', note: 'by hand' },
];
/** The Mode button's round (as since 0.9.5; CURVE last since 0.10.0, AMBER after it since 0.12.0, HORIZON
 *  after AMBER since 0.15.0, POKER after HORIZON since 0.16.0, WHITE after POKER since 0.25.0), where taps do not reach the page. */
const CYCLE = ['AUTO', 'M', 'ID8', 'ID8M', 'CURVE', 'AMBER', 'HORIZON', 'POKER', 'WHITE'];
const NAMES = {};
LOOKS.forEach((l) => { NAMES[l.id] = l.name; });

// geometry, in the page's logical px
const SHOWN = { x: 12, y: 38, w: 1576, h: 482 };          // the part of the page the car shows (the kit's full-screen layout)
const TW = T.W, TH = T.H;                                 // a picture
const LABEL_H = 40;                                       // the name and the note under it
const GAP_X = 16, GAP_Y = 18;                          // (GAP_X 24 until 0.12.0's fifth column; GAP_Y 12 with 0.16.0's third row)
const COLS = 5, ROWS = 2;                                 // five by two: nine looks and the status card (0.16.0 to 0.19.1: ten looks, a third row for the card; 0.19.3 to 0.24.0: eight)
// the grid in the middle of the part shown
const X0 = Math.round((1600 - (COLS * TW + (COLS - 1) * GAP_X)) / 2), Y0 = Math.round(SHOWN.y + (SHOWN.h - ROWS * (TH + LABEL_H) - (ROWS - 1) * GAP_Y) / 2);
const IMG0 = 9101;                                        // the kit's pixel image ids: 9101 + the look's place in LOOKS

const C = {
    page: '#05070b', card: '#0b0e14', edge: '#1a212c', sel: '#4aa8ff', on: '#4fe08a', fail: '#ff9a3c',
    name: '#c8d0dc', nameSel: '#ffffff', note: '#6f7b8c', noteSel: '#8fc3ff', text: '#e8eefc', dim: '#9aa7b8',
};

/** The cell of grid place i (0-9): its picture's rect; the label row is under it. */
function cell(i) {
    const col = i % COLS, row = Math.floor(i / COLS);
    return { x: X0 + col * (TW + GAP_X), y: Y0 + row * (TH + LABEL_H + GAP_Y), w: TW, h: TH };
}
/** The status card: the grid's places after the looks', to its end, as tall as a picture with its label. */
function statusCard() { const c = cell(LOOKS.length), e = cell(ROWS * COLS - 1); return { x: c.x, y: c.y, w: e.x + TW - c.x, h: TH + LABEL_H }; }

/** The look chosen in the settings: AUTO, or the manual look (a saved look that went is M, as the model shows it). */
function current(settings) {
    if (settings.get('modeSource') !== 'manual') return 'AUTO';
    const m = String(settings.get('manualMode'));
    return NAMES[m] && m !== 'AUTO' ? m : 'M';
}

/** Choose look id: AUTO follows the car; any other is the manual choice. As the Mode button: the manual look first, then the source. */
function choose(settings, id) {
    if (!NAMES[id]) return false;
    if (id === 'AUTO') settings.set('modeSource', 'auto');
    else { settings.set('manualMode', id); settings.set('modeSource', 'manual'); }
    return true;
}

/** The Mode button: the next look in CYCLE. */
function next(settings) {
    const i = CYCLE.indexOf(current(settings));
    const n = CYCLE[(i + 1) % CYCLE.length];
    choose(settings, n);
    return n;
}

/** The engine's status as the card says it, without what the card says already (its word, the look): a fail-safe is its reason and what to do next. */
function statusWords(s, failed, on) {
    s = String(s || '');
    if (failed) {
        const auto = / \(It shows by itself [^)]*\)$/.test(s);
        s = s.replace(/^OFF \(fail-safe\): /, '').replace(/ \(It shows by itself [^)]*\)$/, '').replace(/ BMW's own cluster is showing\./, '');
        if (auto) s = s.replace(/Press Show to try again\.$/, 'It shows by itself when the car is ready.');
        return s.charAt(0).toUpperCase() + s.slice(1);
    }
    return on ? s.replace(/^SHOWING \S+ \((manual|follows the car)\)( \| )?/, '') : s;
}

/** What the page shows, from the engine (or null: it did not start) and the settings. note: the last Show's answer. */
function state(eng, settings, note) {
    const on = !!eng && eng.state === 'on';
    const failed = !!eng && eng.state === 'failed';
    const sel = current(settings);
    let pick = null, autoPick = null;
    try { if (eng) pick = eng.model.chosenMode(); } catch (e) { pick = null; }
    // what AUTO shows now: the model's own choice while AUTO is chosen; else what the car's drive mode would pick (null: not known),
    // M where the service has no text layers (as chosenMode)
    if (sel === 'AUTO') autoPick = pick;
    else {
        try {
            autoPick = eng ? require('./nsk_model').modeFromDrive(eng.model.in.driveMode) : null;
            if (autoPick && autoPick !== 'M' && eng.model.textLayers === false) autoPick = 'M';
        } catch (e) { autoPick = null; }
    }
    const word = !eng ? 'NOT RUNNING' : on ? 'SHOWING' : eng.state === 'connecting' ? 'CONNECTING' : failed ? 'OFF (fail-safe)' : 'OFF';
    const name = (m) => NAMES[m] || String(m);
    // (no arrow: the kit's fonts have none to draw)
    let choice = sel === 'AUTO' ? 'AUTO' + (pick ? ': now ' + name(pick) : '') + ' · follows the car' : name(sel) + ' · my choice';
    // a look that needs the text layers shows M without them (the model's chosenMode): say so
    if (sel !== 'AUTO' && pick && pick !== sel) choice = name(sel) + ' · shows ' + name(pick) + ' (no text layers)';
    if (failed) choice = sel === 'AUTO' ? 'AUTO · follows the car' : name(sel) + ' · my choice';       // one line: the reason needs the room
    let status = '', signals = '';
    // (0.19.1: the last Show's answer only while it is still the engine's own reason: a fail-safe after a Show says why on the page)
    try { status = eng ? (note && !on && eng.reason === note ? note : eng.status()) : 'The engine did not start (see the log)'; } catch (e) { status = ''; }
    try { signals = eng ? eng.signalsLine() : ''; } catch (e) { signals = ''; }
    return {
        sel, pick, autoPick, on: on ? (eng.model && eng.model.mode) || pick : null,
        word, wordCol: on ? C.on : failed ? C.fail : C.dim,
        choice, failed, status: statusWords(status, failed, on), signals: String(signals || ''),
    };
}

/* ---------- the pictures ---------- */
let pics = null;
/** Each look's picture as opaque RGBA, made once (about 1.8 MB in all); null for one that does not decode. */
function pictures() {
    if (pics) return pics;
    pics = {};
    LOOKS.forEach((l) => {
        try {
            const p = T.PICS[l.id];
            const pal = Buffer.from(p.pal, 'base64'), idx = zlib.inflateSync(Buffer.from(p.px, 'base64'));
            if (idx.length !== TW * TH) throw new Error('size');
            const d = new Uint8Array(TW * TH * 4);
            for (let i = 0, o = 0; i < idx.length; i++, o += 4) {
                const k = idx[i] * 3;
                d[o] = pal[k]; d[o + 1] = pal[k + 1]; d[o + 2] = pal[k + 2]; d[o + 3] = 255;
            }
            pics[l.id] = d;
        } catch (e) { pics[l.id] = null; }
    });
    return pics;
}
let registered = null;
/** Hand the pictures to the kit's pixel images (record.js setImage) once. */
function register(setImage) {
    if (!setImage || registered === setImage) return;
    const p = pictures();
    LOOKS.forEach((l, i) => { if (p[l.id]) setImage(IMG0 + i, TW, TH, p[l.id]); });
    registered = setImage;
}

/* ---------- drawing ---------- */
/** s cut to maxW px at size (an ellipsis where it was cut). */
function fit(cv, s, size, maxW, font) {
    const o = { literal: true, font };
    if (cv.textWidth(s, size, o) <= maxW) return s;
    let lo = 0, hi = s.length;
    while (lo < hi) { const m = (lo + hi + 1) >> 1; if (cv.textWidth(s.slice(0, m) + '…', size, o) <= maxW) lo = m; else hi = m - 1; }
    return s.slice(0, lo).replace(/\s+$/, '') + '…';
}
/** s in lines of at most maxW px, at most n of them (the last cut with an ellipsis). */
function wrap(cv, s, size, maxW, n, font) {
    const o = { literal: true, font };
    const words = String(s).split(/\s+/).filter(Boolean), lines = [];
    let cur = '';
    for (let i = 0; i < words.length; i++) {
        const w = cur ? cur + ' ' + words[i] : words[i];
        if (cv.textWidth(w, size, o) <= maxW || !cur) { cur = w; continue; }
        lines.push(cur); cur = words[i];
        if (lines.length === n) { lines[n - 1] = fit(cv, lines[n - 1] + ' ' + words.slice(i).join(' '), size, maxW, font); return lines; }
    }
    if (cur) lines.push(cur);
    return lines.map((l) => fit(cv, l, size, maxW, font));
}

/** AUTO's picture: the drive modes over its two halves; the one AUTO does not show now dimmed. */
function drawAuto(cv, c, st) {
    const P = T.AUTO_PARTS;
    cv.text('Follows the car\'s drive mode', c.x + 10, c.y + 22, 16, C.text, { literal: true });
    [['M', 'SPORT · SPORT+'], ['ID8M', 'ALL OTHER MODES']].forEach((h, k) => {
        const p = P[k], x = c.x + p[0], y = c.y + p[1];
        const now = st.autoPick === h[0], other = st.autoPick === 'M' || st.autoPick === 'ID8M';
        if (now) cv.circle(x + 5, y - 12, 4, C.on);
        cv.text(fit(cv, h[1], 15, p[2] - (now ? 14 : 0), 'label'), x + (now ? 14 : 0), y - 7, 15, now ? C.text : C.note, { literal: true });
        if (other && !now) cv.fillRect(x, y, p[2], p[3], [0, 0, 0, 158]);
    });
    // AUTO chosen and the drive mode not known yet: it shows the manual look meanwhile (the model's chosenMode)
    if (st.sel === 'AUTO' && st.autoPick && st.autoPick !== 'M' && st.autoPick !== 'ID8M') {
        cv.text(fit(cv, 'now ' + (NAMES[st.autoPick] || st.autoPick) + ': the drive mode is not known yet', 13, TW - 20, 'label'), c.x + 10, c.y + TH - 3, 13, C.dim, { literal: true });
    }
}

/** The label's sizes: the name and the note (0.12.0: 22 and 16, the pictures 296 px wide; 26 and 18 before). */
const LBL = { name: 22, note: 16 };
/** One look's place: the picture (its name under it where the picture can't be drawn), the frame when chosen, the label, the target. */
function drawLook(cv, i, st, choose) {
    const l = LOOKS[i], c = cell(i), sel = st.sel === l.id;
    cv.fillRect(c.x, c.y, c.w, c.h, C.card);
    cv.text(l.name, c.x + c.w / 2, c.y + c.h / 2 + 14, 40, '#2a3442', { literal: true, font: 'bold', align: 'center' });
    if (registered) cv.image(IMG0 + i, c.x, c.y, c.w, c.h);
    if (l.id === 'AUTO') drawAuto(cv, c, st);
    if (sel) cv.strokeRoundRect(c.x - 5, c.y - 5, c.w + 10, c.h + 10, 10, 3, C.sel);
    else cv.strokeRoundRect(c.x - 1, c.y - 1, c.w + 2, c.h + 2, 4, 1, C.edge);
    // the look on the cluster now
    if (st.on === l.id) {
        cv.roundRect(c.x + c.w - 92, c.y + 8, 84, 28, 14, [5, 7, 11, 224]);
        cv.circle(c.x + c.w - 74, c.y + 22, 6, C.on);
        cv.text('ON', c.x + c.w - 60, c.y + 29, 20, C.on, { literal: true, font: 'bold' });
    }
    const by = c.y + c.h + 30;
    const nw = cv.text((sel ? '✓ ' : '') + l.name, c.x + 2, by, LBL.name, sel ? C.nameSel : C.name, { literal: true, font: 'bold' });
    cv.text(fit(cv, l.note, LBL.note, c.w - nw - 20, 'label'), c.x + c.w - 2, by, LBL.note, sel ? C.noteSel : C.note, { literal: true, align: 'right' });
    if (choose && cv.target) cv.target(c.x - 6, c.y - 6, c.w + 12, c.h + LABEL_H + 8, () => choose(l.id), 'look:' + l.id, 12);
}

/** The status card (one place since 0.25.0): the state, the choice (up to two lines), the engine's status and under it the signals in one line
 *  (what the page said before 0.9.13), the status in as many lines as there is room for, over the signals' (a fail-safe's reason takes theirs too).
 *  Baselines: y0 + dc per choice line + 2 + ds per status line. */
const ST = { word: 32, choice: 17, status: 15, signals: 14, wy: 38, y0: 62, dc: 21, ds: 18 };
function drawStatus(cv, st) {
    const b = statusCard(), x = b.x + 16, w = b.w - 32;
    cv.roundRect(b.x, b.y, b.w, b.h, 12, C.card);
    cv.strokeRoundRect(b.x, b.y, b.w, b.h, 12, 1, C.edge);
    cv.text(fit(cv, st.word, ST.word, w, 'bold'), x, b.y + ST.wy, ST.word, st.wordCol, { literal: true, font: 'bold' });
    let y = b.y + ST.y0;
    wrap(cv, st.choice, ST.choice, w, 2, 'label').forEach((l) => { cv.text(l, x, y, ST.choice, C.text, { literal: true }); y += ST.dc; });
    y += 2;
    const room = Math.floor((b.y + b.h - 4 - y) / ST.ds) + 1, sig = st.failed ? '' : st.signals;
    wrap(cv, st.status, ST.status, w, room - (sig ? 1 : 0), 'label').forEach((l) => { cv.text(l, x, y, ST.status, C.dim, { literal: true }); y += ST.ds; });
    if (sig) cv.text(fit(cv, sig, ST.signals, w, 'label'), x, y, ST.signals, C.note, { literal: true });
}

/**
 * Draw the page on cv (the kit's recorder, 1600 x 520). opts.choose(id): run by a look's tap; opts.setImage: record.js setImage
 * (the pictures; without it each look shows its name only).
 */
function draw(cv, st, opts) {
    opts = opts || {};
    register(opts.setImage);
    cv.clear(C.page);
    for (let i = 0; i < LOOKS.length; i++) drawLook(cv, i, st, opts.choose);
    drawStatus(cv, st);
    return cv;
}

module.exports = { LOOKS, CYCLE, SHOWN, LABEL_H, IMG0, ST, LBL, cell, statusCard, current, choose, next, state, statusWords, draw, drawStatus, pictures, wrap, fit };
