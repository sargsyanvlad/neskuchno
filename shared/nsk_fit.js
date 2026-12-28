'use strict';
/**
 * nsk_fit.js - the free words on the cluster (a song's title and artist, a street), made to fit (0.19.1). The service draws a text layer's
 * string as it is: a letter its font lacks is a blank (U-umlaut in 'FUR ELISE' of CURVE's capitals, Ukrainian's yi), and what is wider than
 * the layer is cut through the middle of a letter, at both ends where it is centred. Here:
 *   - a letter the font lacks becomes its plain one (FOLD), or goes; nothing left: '' (the model shows a dash);
 *   - a string too wide for its layer, or with more glyphs than it draws (`max` counts those with ink), ends in an ellipsis, after a whole
 *     word where that keeps most of it (or goes on in a second line: lines()).
 * Pure: the fonts' tables in (nsk_textfont.js, nsk_textfont_m.js), strings out; measured as cluster-render lays a layer out (the advances
 * times the layer's height over the font's line). The engine gives it to the model (model.fit); without it the strings stay as they are.
 * Plain Node 8: no optional chaining, no ??, no object spread; no String.normalize needed (a build without ICU leaves a string as it is).
 */
const FOLD = {};
const same = (to, from) => Array.from(from).forEach((c) => { FOLD[c] = to; });
[['A', 'ÀÁÂÃÄÅĀĂĄǍ'], ['a', 'àáâãäåāăąǎ'], ['C', 'ÇĆĈĊČ'], ['c', 'çćĉċč'], ['D', 'ĎĐÐ'], ['d', 'ďđð'], ['E', 'ÈÉÊËĒĔĖĘĚ'], ['e', 'èéêëēĕėęě'],
    ['G', 'ĜĞĠĢ'], ['g', 'ĝğġģ'], ['H', 'ĤĦ'], ['h', 'ĥħ'], ['I', 'ÌÍÎÏĨĪĬĮİІЇ'], ['i', 'ìíîïĩīĭįıії'], ['J', 'ĴЈ'], ['j', 'ĵј'], ['K', 'Ķ'], ['k', 'ķ'],
    ['L', 'ĹĻĽŁ'], ['l', 'ĺļľł'], ['N', 'ÑŃŅŇ'], ['n', 'ñńņň'], ['O', 'ÒÓÔÕÖØŌŎŐƠ'], ['o', 'òóôõöøōŏőơ'], ['R', 'ŔŖŘ'], ['r', 'ŕŗř'],
    ['S', 'ŚŜŞŠȘ'], ['s', 'śŝşšș'], ['T', 'ŢŤȚ'], ['t', 'ţťț'], ['U', 'ÙÚÛÜŨŪŬŮŰŲƯ'], ['u', 'ùúûüũūŭůűųư'], ['W', 'Ŵ'], ['w', 'ŵ'], ['Y', 'ÝŶŸ'], ['y', 'ýŷÿ'],
    ['Z', 'ŹŻŽ'], ['z', 'źżž'], ['AE', 'Æ'], ['ae', 'æ'], ['OE', 'Œ'], ['oe', 'œ'], ['ss', 'ß'], ['TH', 'Þ'], ['th', 'þ'],
    ['Е', 'ЁЄ'], ['е', 'ёє'], ['Г', 'Ґ'], ['г', 'ґ'], ['У', 'Ў'], ['у', 'ў'], ['И', 'Й'], ['и', 'й'],
    ['\'', '‘’‚‛′`´ʼ'], ['"', '“”„‟″«»'], ['-', '‐‑‒–—−'], ['·', '•‧・'], ['x', '×'], [' ', '\u00a0\u2002\u2003\u2009\u202f\u3000'], ['...', '…']].forEach((p) => same(p[0], p[1]));
const ELLIPSIS = '…';

/** A font's table (nsk_textfont.js: "code:x,y,w,h,ox,oy,adv ...") -> { line, of(char) -> { adv, ink } | undefined }. */
function table(font) {
    const m = new Map();
    font.glyphs.split(' ').forEach((g) => {
        const c = g.indexOf(':'), v = g.slice(c + 1).split(',').map(Number);
        m.set(Number(g.slice(0, c)), { adv: v[6], ink: v[2] > 0 && v[3] > 0, top: v[5], bot: v[5] + v[3] });
    });
    return { line: font.line, of: (ch) => m.get(ch.codePointAt(0)) };
}

class Fitter {
    /** fonts: { j: the info block's font, m: the M font } (a slot's `font` is 'm' or nothing). */
    constructor(fonts) {
        this.j = table(fonts.j);
        this.m = table(fonts.m);
        this.kept = new Map();       // what was asked -> the answer (a song stays for minutes)
    }

    /** The characters of a string its font can draw. */
    letters(text, sl) {
        const F = sl.font === 'm' ? this.m : this.j, out = [];
        let s = String(text);
        try { s = s.normalize('NFC'); } catch (e) { /* no ICU: as it came */ }
        Array.from(s).forEach((ch) => {
            if (F.of(ch)) { out.push(ch); return; }
            const c = ch.codePointAt(0), to = c >= 0xFF01 && c <= 0xFF5E ? String.fromCharCode(c - 0xFEE0) : Object.prototype.hasOwnProperty.call(FOLD, ch) ? FOLD[ch] : '';
            Array.from(to).forEach((x) => { if (F.of(x)) out.push(x); });
        });
        return Array.from(out.join('').replace(/\(\s*\)|\[\s*\]/g, '').replace(/\s+/g, ' ').trim());
    }

    /** The width (px) and the glyphs with ink of characters in a slot. */
    size(chars, sl) {
        const F = sl.font === 'm' ? this.m : this.j, k = sl.h / F.line;
        let w = 0, ink = 0;
        chars.forEach((ch, i) => { const g = F.of(ch); if (i) w += sl.spacing || 0; if (g) { w += g.adv * k; if (g.ink) ink++; } });
        return { w: w, ink: ink };
    }

    /** 0.23.1: where a slot's string is drawn, [x0, y0, x1, y1] (its glyph boxes, a pixel or two over the ink; cut at the layer's edges). */
    box(text, sl) {
        const F = sl.font === 'm' ? this.m : this.j, k = sl.h / F.line, chars = Array.from(String(text)), w = this.size(chars, sl).w;
        const x = sl.align === 'left' ? sl.x : sl.align === 'center' ? sl.x + (sl.w - w) / 2 : sl.x + sl.w - w;
        let top = F.line, bot = 0;
        chars.forEach((ch) => { const g = F.of(ch); if (g && g.ink) { top = Math.min(top, g.top); bot = Math.max(bot, g.bot); } });
        return [Math.max(x, sl.x), sl.y + top * k, Math.min(x + w, sl.x + sl.w), sl.y + bot * k];
    }

    /** `text` as the slot (a text layer: w, h, font, spacing, max) can show it; '' when none of its letters can be drawn. */
    fit(text, sl) {
        if (!text) return '';
        const key = [sl.font || 'j', sl.w, sl.h, sl.max, sl.spacing || 0, text].join('|');
        let r = this.kept.get(key);
        if (r === undefined) {
            if (this.kept.size >= 64) this.kept.clear();
            r = this._fit(text, sl);
            this.kept.set(key, r);
        }
        return r;
    }

    /** `text` over two slots (0.22.0, M's song): [what the first shows, what goes on in the second], broken after a whole word, the second made to
     *  fit; the second '' where the first shows it whole, or where there is no word to break after (one long word: the first made to fit). */
    lines(text, a, b) {
        const all = this.letters(text, a), ok = (n) => { const z = this.size(all.slice(0, n), a); return z.w <= a.w && z.ink <= a.max; };
        if (ok(all.length)) return [all.join(''), ''];
        let n = 0;
        all.forEach((ch, j) => { if (ch === ' ' && ok(j)) n = j; });
        return n ? [all.slice(0, n).join(''), this.fit(all.slice(n + 1).join(''), b)] : [this.fit(text, a), ''];
    }

    /** 0.24.0, a message of BMW's: `text` in parts that each fit the slot, broken after whole words, an ellipsis where it goes on; nothing of it left out. */
    parts(text, sl) {
        const end = this.letters(ELLIPSIS, sl), out = [], ok = (chars) => { const z = this.size(chars, sl); return z.w <= sl.w && z.ink <= sl.max; };
        let all = this.letters(text, sl);
        while (all.length > 1 && !ok(all)) {
            let n = all.length - 1;
            while (n > 1 && !ok(all.slice(0, n).concat(end))) n--;
            const sp = all[n] === ' ' ? n : all.lastIndexOf(' ', n - 1);
            if (sp > 0) n = sp;
            out.push(all.slice(0, n).join('') + end.join(''));
            all = all.slice(all[n] === ' ' ? n + 1 : n);
        }
        return out.concat(all.join(''));
    }

    /** 0.24.0: the font has a letter, its own or a plain one, for every one of the text's (nothing would go missing from it). */
    whole(text, sl) {
        const all = Array.from(String(text || '')).filter((ch) => !/[\s\u00ad\u200b-\u200f\ufeff]/.test(ch));
        return all.length > 0 && all.every((ch) => this.letters(ch, sl).length > 0);
    }

    _fit(text, sl) {
        const all = this.letters(text, sl), ok = (chars) => { const z = this.size(chars, sl); return z.w <= sl.w && z.ink <= sl.max; };
        if (ok(all)) return all.join('');
        const end = this.letters(ELLIPSIS, sl);
        let n = all.length;
        while (n > 0 && !ok(all.slice(0, n).concat(end))) n--;
        // after a whole word, where at least 6 tenths of what fits stay
        if (n < all.length && all[n] !== ' ') { const sp = all.lastIndexOf(' ', n - 1); if (sp >= 0.6 * n) n = sp; }
        const head = all.slice(0, n).join('').replace(/[\s,.;:&(/\[·-]+$/, '');
        return head ? head + end.join('') : '';
    }
}

module.exports = { Fitter, FOLD };
