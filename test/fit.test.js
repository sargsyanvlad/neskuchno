'use strict';
// The free words on the cluster (0.19.1, shared/nsk_fit.js): a song's title and artist and a street are never cut through a letter, never have
// a hole where the font lacks a letter; and nothing any look writes has more glyphs, or is wider, than its text layer draws. Measured as
// cluster-render lays a text layer out: the font's advances times the layer's height over its line, `max` counting the glyphs with ink.
const assert = require('assert');
const { test, run } = require('./harness');
const M = require('../shared/nsk_model');
const { Fitter, FOLD } = require('../shared/nsk_fit');
const atlas = require('../shared/nsk_atlas');
const J = require('../shared/nsk_textfont');
const MF = require('../shared/nsk_textfont_m');

const F = new Fitter({ j: J, m: MF });
const SLOT = { key: 'ln2a', w: 300, h: 40, font: '', spacing: 0, max: 64 };
const tableOf = (font) => { const m = {}; font.glyphs.split(' ').forEach((g) => { const c = g.indexOf(':'); m[g.slice(0, c)] = g.slice(c + 1).split(',').map(Number); }); return m; };
const T = { j: tableOf(J), m: tableOf(MF) };
/** [width px, glyphs with ink, letters the font lacks] of a string in a slot: this file's own reading of the fonts. */
function measure(text, sl) {
    const f = sl.font === 'm' ? MF : J, t = sl.font === 'm' ? T.m : T.j, k = sl.h / f.line, lack = [];
    let w = 0, ink = 0;
    Array.from(text).forEach((c, i) => {
        const g = t[c.codePointAt(0)];
        if (i) w += sl.spacing || 0;
        if (!g) { lack.push(c); return; }
        w += g[6] * k;
        if (g[2] > 0 && g[3] > 0) ink++;
    });
    return [w, ink, lack];
}
const CAR = { rpm: 3000, speed: 95, coolant: 88, oil: 95, stage: 'D', gear: 4, program: 'S', driveMode: 4, dayNight: 1, boost: 0.4, torque: 200, fuel: 40, flow: 8.4, cons: 9.1, consUnit: 'l/100km', avgSpeed: 64, speedUnit: 'km/h',
    tripKm: 128, tripMin: 95, pUnit: 'bar', tyres: { FL: 2.4, FR: 2.4, RL: 2.6, RR: 2.6 }, tyreTemps: { FL: 30, FR: 31, RL: 32, RR: 33 }, tUnit: 'C' };
const SONGS = [['Bohemian Rhapsody', 'Queen'], ['Für Elise', 'Ludwig van Beethoven'], ['Non, je ne regrette rien', 'Édith Piaf'], ['Червона рута', 'Софія Ротару'], ['Группа крови на рукаве', 'Кино'],
    ['Symphony No. 9 in D minor, Op. 125 "Choral": IV. Finale. Presto \u2013 Allegro assai', 'Berliner Philharmoniker & Herbert von Karajan'],
    ['夜に駆ける', 'YOASOBI'], ['Donaudampfschifffahrtsgesellschaftskapitänsmütze', 'Þórr Guðmundsson'], ['WWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWW', 'MMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMM'], ['¿Dónde está?', 'Maná']];
const STREETS = ['A9', 'Straße des 17. Juni', 'Проспект Незалежності та Соборної України, 125-Б', 'Ludwig-Erhard-Allee / Bundesautobahn 8 Richtung Stuttgart-Degerloch', '東京都道318号環状七号線'];

test('letters the font lacks become their plain ones, or go; the letters it has stay as they are', () => {
    assert.strictEqual(F.fit('Bohemian Rhapsody', SLOT), 'Bohemian Rhapsody');
    assert.strictEqual(F.fit('夜に駆ける', SLOT), '', 'nothing left: the model shows a dash');
    assert.strictEqual(F.fit('夜 (Night)', SLOT), '(Night)');
    assert.strictEqual(F.fit('Lie () [ ] now', SLOT), 'Lie now', 'brackets left empty go');
    assert.strictEqual(F.fit('ＡＢＣ', SLOT), 'ABC', 'full-width Latin');
    assert.ok(Object.keys(FOLD).length > 200);
    Object.keys(FOLD).forEach((c) => {
        const m = F.letters('a' + c + 'b', SLOT);
        assert.ok(m.every((x) => T.j[x.codePointAt(0)]), c);
        assert.ok(c === '\u2026' || m.length >= 3, 'every folded letter leaves something: ' + JSON.stringify(c) + ' -> ' + m.join(''));
    });
});

test('a string too wide ends in an ellipsis, after a whole word where that keeps most of it; the marks before it go', () => {
    const long = F.fit('Symphony No. 9 in D minor, Op. 125', SLOT), z = measure(long, SLOT);
    assert.ok(/^Symphony No\. 9.*[A-Za-z0-9]\u2026$/.test(long), long);
    assert.ok(z[0] <= SLOT.w && z[0] > 0.6 * SLOT.w, long + ' ' + z[0]);
    assert.strictEqual('Symphony No. 9 in D minor, Op. 125'.charAt(long.length - 1), ' ', 'cut at a word: ' + JSON.stringify(long));
    const one = F.fit('Donaudampfschifffahrtsgesellschaft', SLOT);
    assert.ok(/^Donaudampf[a-z]*\u2026$/.test(one), one);
    const few = Object.assign({}, SLOT, { w: 4000, max: 8 });
    assert.strictEqual(F.fit('ab cd ef gh ij kl', few), 'ab cd ef\u2026', 'at most max glyphs with ink (a space has none)');
    assert.strictEqual(F.fit('ab cd ef gh', few), 'ab cd ef gh');
    assert.strictEqual(F.fit('', SLOT), '');
    for (let i = 0; i < 300; i++) F.fit('song ' + i, SLOT);
    assert.ok(F.kept.size <= 64, 'what it keeps is bounded');
});

test('a long title in every look (0.23.0): in two lines, nothing lost where they hold it, each line within its layer; a short one on its one line, larger; without the fitter as it is', () => {
    const LOOKS = { ID8: 'info', ID8M: 'id8m', CURVE: 'curve', AMBER: 'amber', HORIZON: 'hz', POKER: 'pk', WHITE: 'wd' };
    Object.keys(LOOKS).forEach((mode) => {
        const g = LOOKS[mode], k2 = M.SONG2[g], up = (t) => (mode === 'CURVE' ? t.toUpperCase() : t);
        const m = new M.NskModel(atlas.meta, { modeSource: 'manual', manualMode: mode, bcPage: g + ':media' });
        m.fit = F;
        const shown = (title) => { m.step(33, { title: title, artist: 'Nirvana' }); const i = m.info(), s = m.slots(), at = (k) => s.filter((x) => x.key === k)[0]; return { a: i.ln2a.text, b: i[k2].text, by: i.ln2b.text, sa: at('ln2a'), sb: at(k2), h: at('ln2a').h }; };
        const one = shown('Karma Police'), long = mode === 'POKER' ? 'Smells Like Teen Spirit (Remastered 2021), Live at the Reading Festival' : mode === 'ID8' ? 'Everything In Its Right Place' : 'Smells Like Teen Spirit (Remastered 2021)';
        assert.deepStrictEqual([one.a, one.b, one.by], [up('Karma Police'), '', up('Nirvana')], mode);
        const two = shown(long);
        assert.ok(two.b && two.a + ' ' + two.b === up(long) && two.by === up('Nirvana'), mode + ': ' + [two.a, two.b, two.by].join(' / '));
        assert.ok(one.h > two.h && two.h === two.sb.h, mode + ': the sizes ' + [one.h, two.h, two.sb.h]);
        assert.ok(measure(two.a, two.sa)[0] <= two.sa.w + 0.5 && measure(two.b, two.sb)[0] <= two.sb.w + 0.5, mode + ': both within their layers');
        assert.ok(two.sb.y > two.sa.y, mode + ': one under the other');
        assert.deepStrictEqual([shown('Karma Police').b, shown(null).b], ['', ''], mode + ': the next title');
        m.fit = null;
        assert.deepStrictEqual([shown(long).a, shown(long).b], [up(long), ''], mode + ': no fitter');
    });
});

test('a title over two lines (0.22.0, M\'s song): whole on the first where it fits, else broken after a whole word, the second made to fit; one long word stays on one', () => {
    const song = 'Smells Like Teen Spirit (Remastered 2021)', m = new M.NskModel(atlas.meta, { modeSource: 'manual', manualMode: 'M', bcPage: 'm:media' });
    m.fit = F;
    m.step(33, { title: song, artist: 'Nirvana' });
    const a = m.slots().filter((x) => x.key === 'ln2a')[0], w = (t) => measure(t, a)[0], info = m.info();       // the slot as M has it
    assert.deepStrictEqual(F.lines('Karma Police', a, a), ['Karma Police', '']);
    const t = F.lines(song, a, a);
    assert.deepStrictEqual([info.ln2a.text, info.val0.text, info.ln2b.text], [t[0], t[1], 'Nirvana'], 'as M shows it');
    assert.strictEqual(t[0], 'Smells Like Teen');
    assert.ok(/^Spirit .*\u2026$/.test(t[1]), t[1]);
    assert.ok(w(t[0]) <= a.w && w(t[1]) <= a.w);
    assert.deepStrictEqual(F.lines('Everything In Its Right Place', a, a).join(' '), 'Everything In Its Right Place', 'nothing lost between the lines');
    // M: whole at its size, whole a size smaller on one line, in two lines
    const shown = (x) => { m.step(33, { title: x, artist: 'x' }); const i = m.info(), s = m.slots().filter((y) => y.key === 'ln2a')[0]; return [i.ln2a.text, i.val0.text, s.h]; };
    const one0 = shown('Karma Police'), one1 = shown('\u041d\u0430\u0441 \u043d\u0435 \u0434\u043e\u0433\u043e\u043d\u044f\u0442'), two = shown('Bohemian Rhapsody');
    assert.deepStrictEqual([one0.slice(0, 2), one1.slice(0, 2), two.slice(0, 2)], [['Karma Police', ''], ['\u041d\u0430\u0441 \u043d\u0435 \u0434\u043e\u0433\u043e\u043d\u044f\u0442', ''], ['Bohemian', 'Rhapsody']]);
    assert.ok(one0[2] > one1[2] && one1[2] === two[2], 'the sizes ' + [one0[2], one1[2], two[2]]);
    const one = F.lines('Supercalifragilisticexpialidocious', a, a);
    assert.ok(/\u2026$/.test(one[0]) && one[1] === '', one.join('|'));
    assert.deepStrictEqual(F.lines('', a, a), ['', '']);
});

test('in every look and page, with a route and without: every string has its letters in its font, no more glyphs than its layer draws, and fits its width', () => {
    const bad = [];
    let songs = 0, streets = 0;
    M.MODES.forEach((mode) => {
        const probe = new M.NskModel(atlas.meta, { modeSource: 'manual', manualMode: mode });
        const group = M.PAGE_GROUP[probe.to.key];
        (M.PAGES[group] || ['']).forEach((page) => SONGS.forEach((s, n) => {
            const m = new M.NskModel(atlas.meta, { modeSource: 'manual', manualMode: mode, bcPage: page ? group + ':' + page : '' });
            m.fit = F;
            const road = STREETS[n % STREETS.length];
            const car = Object.assign({}, CAR, { title: s[0], artist: s[1] }, n % 2 ? { oil: 40 } : { stage: 'P', rpm: 800, speed: 0 },
                { route: { active: true, turn: { kind: 1, angle: 90, say: 'TURN RIGHT', dist: '350', unit: 'm', road: road, m: 350 } } });
            for (let i = 0; i < 60; i++) m.step(33, car);
            const slots = m.slots(), inf = m.info(slots);
            slots.forEach((sl) => {
                const t = inf[sl.key].text;
                if (!t) return;
                const z = measure(t, sl), what = mode + ' ' + page + ' ' + sl.key + ' ' + JSON.stringify(t);
                if (z[2].length) bad.push(what + ': no glyph for ' + z[2].join(' '));
                if (z[1] > sl.max) bad.push(what + ': ' + z[1] + ' glyphs of ' + sl.max);
                if (z[0] > sl.w + 0.5) bad.push(what + ': ' + Math.round(z[0]) + ' px in ' + sl.w);
                if (/\u2026$/.test(t)) { if (road.indexOf(t.slice(0, 5)) === 0) streets++; else songs++; }
            });
        }));
    });
    assert.ok(bad.length === 0, bad.length + ':\n  ' + bad.slice(0, 40).join('\n  '));
    assert.ok(songs > 20 && streets > 5, 'the long ones were shortened: ' + songs + ' ' + streets);
});

test('the warm-up line whole (0.19.1): its longest strings within the layer\'s glyphs in every look (16 cut TURBO COOL-DOWN after its minutes)', () => {
    M.MODES.forEach((mode) => {
        const m = new M.NskModel(atlas.meta, { modeSource: 'manual', manualMode: mode });
        const sl = m.slots().filter((x) => x.key === 'wrm')[0];
        ['TURBO COOL-DOWN  \u00b7  12:58', 'WARM-UP  \u00b7  GEARBOX TO 60 \u00b0C', 'WARM-UP  \u00b7  20 MIN LEFT', 'WARM-UP  \u00b7  OIL TO 83 \u00b0C'].forEach((t) => {
            const z = measure(t, sl);
            assert.ok(z[1] <= sl.max && z[0] <= sl.w && !z[2].length, mode + ' ' + t + ': ' + z[1] + ' of ' + sl.max + ' glyphs');
        });
    });
});

test('a title no letter of which can be drawn is a dash, its singer nothing; CURVE\'s capitals keep every letter', () => {
    const at = (mode, title, artist) => {
        const m = new M.NskModel(atlas.meta, { modeSource: 'manual', manualMode: mode, bcPage: mode === 'ID8' ? 'info:media' : '' });
        m.fit = F;
        for (let i = 0; i < 60; i++) m.step(33, Object.assign({}, CAR, { title: title, artist: artist }));
        const inf = m.info();
        return [inf.ln2a.text, inf.ln2b.text];
    };
    assert.deepStrictEqual(at('ID8', '夜に駆ける', '米津玄師'), ['\u2014', '']);
    assert.deepStrictEqual(at('ID8', 'Für Elise', 'Beethoven'), ['Für Elise', 'Beethoven']);
    const c = at('CURVE', 'Für Elise', 'Édith Piaf');
    assert.strictEqual(c[0].length, 'FÜR ELISE'.length, 'no letter lost: ' + c[0]);
    assert.ok(/^F.R ELISE$/.test(c[0]) && /^.DITH PIAF$/.test(c[1]), c.join(' / '));
});

run('fit.test.js').then((n) => process.exit(n ? 1 : 0));
