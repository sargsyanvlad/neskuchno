'use strict';
// The app page's look picker (0.9.13, shared/nsk_picker.js): a picture of each look in a grid inside the part of the page the car shows,
// nothing on anything else, a tap (a target) chooses the look in the settings the Mode button set, the status in the grid's last place.
const assert = require('assert');
const { test, run } = require('./harness');
const { APP } = require('./helpers');
const rec = require('../kit/runtime/record');
const { Canvas } = require('../kit/runtime/canvas');
const Picker = require('../shared/nsk_picker');
const T = require('../shared/nsk_thumbs');
const Model = require('../shared/nsk_model');

function settings(init) {
    const v = Object.assign({ modeSource: 'auto', manualMode: 'M' }, init || {}), log = [];
    return { get: (k) => v[k], set: (k, x) => { v[k] = x; log.push(k + '=' + x); }, v, log };
}
function fakeEng(o) {
    o = o || {};
    return {
        state: o.state || 'off', reason: o.reason,
        model: { mode: o.mode || 'M', chosenMode: () => o.pick || 'M', in: { driveMode: o.drive }, textLayers: o.text !== false },
        status: () => o.status || 'cluster-render 0.8.18, text 1',
        signalsLine: () => 'signals: rpm 800, speed 0',
    };
}
const inside = (r, s) => r.x >= s.x && r.y >= s.y && r.x + r.w <= s.x + s.w && r.y + r.h <= s.y + s.h;
const overlap = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
function drawn(st, choose) {
    const r = new rec.Recorder(1600, 520);
    Picker.draw(r, st, { choose: choose || (() => {}), setImage: rec.setImage });
    const cv = new Canvas(1600, 520);
    rec.play(r.words(), cv);
    return { r, cv, px: (x, y) => Array.from(cv.d.slice((y * 1600 + x) * 4, (y * 1600 + x) * 4 + 3)) };
}

test('the looks are the model\'s and the settings\' (and AUTO); the Mode button\'s round is as before', () => {
    const ids = Picker.LOOKS.map((l) => l.id);
    assert.strictEqual(ids[0], 'AUTO');
    assert.deepStrictEqual(ids.slice(1).sort(), Model.MODES.slice().sort());
    const opt = APP.settings.find((s) => s.key === 'manualMode').options.map((o) => o[0]);
    assert.deepStrictEqual(opt.slice().sort(), Model.MODES.slice().sort());
    assert.deepStrictEqual(Picker.CYCLE, ['AUTO', 'M', 'ID8', 'ID8M', 'CURVE', 'AMBER', 'HORIZON', 'POKER', 'WHITE']);     // 0.10.0: CURVE last; 0.12.0: AMBER after it; 0.15.0: HORIZON after AMBER; 0.16.0: POKER; 0.25.0: WHITE
    assert.ok(APP.shared.indexOf('nsk_picker.js') >= 0 && APP.shared.indexOf('nsk_thumbs.js') >= 0, 'both ship');
});

test('the grid is inside the part of the page the car shows (x 12-1588, y 38-520) and nothing sits on anything else', () => {
    const S = Picker.SHOWN;
    assert.deepStrictEqual(S, { x: 12, y: 38, w: 1576, h: 482 });
    const boxes = [];
    for (let i = 0; i < Picker.LOOKS.length; i++) {
        const c = Picker.cell(i);
        const framed = { x: c.x - 6, y: c.y - 6, w: c.w + 12, h: c.h + Picker.LABEL_H + 8 };        // the chosen frame and the target round it
        assert.ok(inside(framed, S), Picker.LOOKS[i].id + ' ' + JSON.stringify(framed));
        boxes.push({ k: Picker.LOOKS[i].id, b: framed });
    }
    const st = Picker.statusCard();
    assert.ok(inside(st, S), 'the status card');
    boxes.push({ k: 'status', b: st });
    boxes.forEach((a, i) => boxes.slice(i + 1).forEach((b) => assert.ok(!overlap(a.b, b.b), a.k + ' on ' + b.k)));
});

test('each look\'s picture decodes to W x H, opaque, and shows something (not the page\'s dark); AUTO\'s two parts are inside it', () => {
    const p = Picker.pictures();
    assert.deepStrictEqual(Object.keys(p).sort(), Picker.LOOKS.map((l) => l.id).sort());
    Object.keys(p).forEach((k) => {
        const d = p[k];
        assert.ok(d && d.length === T.W * T.H * 4, k);
        let lit = 0;
        for (let i = 0; i < d.length; i += 4) { assert.strictEqual(d[i + 3], 255, k + ' opaque'); if (d[i] + d[i + 1] + d[i + 2] > 240) lit++; }
        assert.ok(lit > 400, k + ': ' + lit + ' bright pixels');
    });
    T.AUTO_PARTS.forEach((q) => assert.ok(q[0] >= 0 && q[1] >= 40 && q[0] + q[2] <= T.W && q[1] + q[3] <= T.H, JSON.stringify(q)));
    assert.ok(Math.abs(T.W / T.H - 1920 / 720) < 0.02, 'the panel\'s shape');
});

test('choosing: AUTO follows the car, any other look is the manual choice (the manual look first); a saved look that went is M', () => {
    const s = settings();
    assert.strictEqual(Picker.current(s), 'AUTO');
    assert.ok(Picker.choose(s, 'ID8'));
    assert.deepStrictEqual(s.log, ['manualMode=ID8', 'modeSource=manual']);
    assert.strictEqual(Picker.current(s), 'ID8');
    assert.ok(Picker.choose(s, 'AUTO'));
    assert.strictEqual(s.v.modeSource, 'auto');
    assert.strictEqual(s.v.manualMode, 'ID8', 'AUTO keeps the manual look (shown while the drive mode is not known)');
    assert.ok(!Picker.choose(s, 'COMFORT') && !Picker.choose(s, 'FIVE') && !Picker.choose(s, 'LENS') && !Picker.choose(s, 'RING'), 'no look that went');
    assert.strictEqual(Picker.current(settings({ modeSource: 'manual', manualMode: 'SPORT' })), 'M');
    assert.strictEqual(Picker.current(settings({ modeSource: 'manual', manualMode: 'LENS' })), 'M', '0.19.2: LENS went');
    assert.strictEqual(Picker.current(settings({ modeSource: 'manual', manualMode: 'RING' })), 'M', '0.19.3: WHITE RING went');
    const seen = [];
    for (let i = 0; i < 9; i++) seen.push(Picker.next(s));
    assert.deepStrictEqual(seen, ['M', 'ID8', 'ID8M', 'CURVE', 'AMBER', 'HORIZON', 'POKER', 'WHITE', 'AUTO'], 'the Mode button');
});

const OFF = (reason) => 'OFF (fail-safe): ' + reason + '. BMW\'s own cluster is showing. Press Show to try again.';       // as the engine's status()
test('the state: the words of the status card, the look on the cluster, what AUTO picks', () => {
    let st = Picker.state(fakeEng({ state: 'on', mode: 'M', pick: 'M', drive: 'SPORT' }), settings());
    assert.strictEqual(st.word, 'SHOWING');
    assert.strictEqual(st.on, 'M');
    assert.strictEqual(st.autoPick, 'M');
    assert.ok(/^AUTO: now M/.test(st.choice), st.choice);
    // a manual look: AUTO's place shows what the drive mode would pick
    st = Picker.state(fakeEng({ state: 'off', pick: 'HORIZON', drive: 'COMFORT' }), settings({ modeSource: 'manual', manualMode: 'HORIZON' }));
    assert.strictEqual(st.word, 'OFF');
    assert.strictEqual(st.on, null);
    assert.strictEqual(st.sel, 'HORIZON');
    assert.strictEqual(st.autoPick, 'ID8M');
    assert.strictEqual(st.choice, 'HORIZON · my choice');
    assert.strictEqual(Picker.state(fakeEng({ drive: undefined }), settings({ modeSource: 'manual', manualMode: 'ID8' })).autoPick, null, 'the drive mode not known');
    // no text layers: the look shows M, and AUTO would too
    st = Picker.state(fakeEng({ state: 'on', mode: 'M', pick: 'M', drive: 'COMFORT', text: false }), settings({ modeSource: 'manual', manualMode: 'ID8' }));
    assert.ok(/shows M \(no text layers\)/.test(st.choice), st.choice);
    assert.strictEqual(st.autoPick, 'M');
    assert.strictEqual(Picker.state(fakeEng({ state: 'failed' }), settings()).word, 'OFF (fail-safe)');
    assert.strictEqual(Picker.state(null, settings()).word, 'NOT RUNNING');
    assert.ok(/did not start/.test(Picker.state(null, settings()).status));
    const no = 'Refused: the car is switching off';
    assert.strictEqual(Picker.state(fakeEng({ state: 'off', reason: no }), settings(), no).status, no, 'Show\'s answer');
    // 0.19.1: a fail-safe after a Show: the reason, not that Show's old answer (it hid every reason until 0.19.0)
    const why = 'OFF (fail-safe): layer isrev error';
    assert.strictEqual(Picker.state(fakeEng({ state: 'failed', reason: 'layer isrev error', status: why }), settings(), 'Connecting to cluster-render').status, 'Layer isrev error');
    // 0.25.0: the card's one place says nothing twice: a fail-safe its reason and what to do, a Show what is not as it should be
    const f = OFF('the connection to cluster-render was lost');
    assert.strictEqual(Picker.statusWords(f, true, false), 'The connection to cluster-render was lost. Press Show to try again.');
    assert.strictEqual(Picker.statusWords(f + ' (It shows by itself when the car is ready.)', true, false), 'The connection to cluster-render was lost. It shows by itself when the car is ready.');
    assert.strictEqual(Picker.statusWords('SHOWING ID8M (follows the car) | no data: rpm, speed | deadman unavailable', false, true), 'no data: rpm, speed | deadman unavailable');
    assert.strictEqual(Picker.statusWords('SHOWING M (manual)', false, true), '');
    assert.strictEqual(Picker.statusWords(no, false, false), no);
});

test('the page: a target per look (a tap chooses it), the chosen look framed, the pictures drawn, the status in words', () => {
    const got = [];
    const st = Picker.state(fakeEng({ state: 'on', mode: 'M', pick: 'M', drive: 'SPORT' }), settings());
    const d = drawn(st, (id) => got.push(id));
    assert.deepStrictEqual(d.r.targets.map((t) => t.key), Picker.LOOKS.map((l) => 'look:' + l.id));
    d.r.targets.forEach((t) => t.run());
    assert.deepStrictEqual(got, Picker.LOOKS.map((l) => l.id));
    const SEL = [0x4a, 0xa8, 0xff];
    const frameAt = (i) => { const c = Picker.cell(i); return d.px(c.x - 4, c.y + Math.round(c.h / 2)); };
    assert.deepStrictEqual(frameAt(0), SEL, 'AUTO chosen');
    for (let i = 1; i < Picker.LOOKS.length; i++) assert.notDeepStrictEqual(frameAt(i), SEL, Picker.LOOKS[i].id + ' not framed');
    // M's picture as decoded, pixel for pixel (the software path draws it at its size)
    const c = Picker.cell(1), pic = Picker.pictures().M;
    for (const q of [[60, 60], [240, 100], [280, 40]]) {          // inside the 296 x 111 picture (0.12.0)
        const k = (q[1] * T.W + q[0]) * 4;
        assert.deepStrictEqual(d.px(c.x + q[0], c.y + q[1]), [pic[k], pic[k + 1], pic[k + 2]], 'M\'s picture at ' + q);
    }
    // AUTO picks M: ID8 SPORT's half dimmed, M's not
    const a = Picker.cell(0), P = T.AUTO_PARTS, ap = Picker.pictures().AUTO;
    const lum = (v) => v[0] + v[1] + v[2];
    let mine = 0, other = 0, mineSrc = 0, otherSrc = 0;
    for (let y = 4; y < P[0][3] - 4; y += 3) for (let x = 4; x < P[0][2] - 4; x += 3) {
        mine += lum(d.px(a.x + P[0][0] + x, a.y + P[0][1] + y)); other += lum(d.px(a.x + P[1][0] + x, a.y + P[1][1] + y));
        const k0 = ((P[0][1] + y) * T.W + P[0][0] + x) * 4, k1 = ((P[1][1] + y) * T.W + P[1][0] + x) * 4;
        mineSrc += ap[k0] + ap[k0 + 1] + ap[k0 + 2]; otherSrc += ap[k1] + ap[k1 + 1] + ap[k1 + 2];
    }
    assert.strictEqual(mine, mineSrc, 'M\'s half as baked');
    assert.ok(other < otherSrc * 0.5, 'ID8 SPORT\'s half dimmed: ' + other + ' of ' + otherSrc);
    // the status card: SHOWING in green
    const b = Picker.statusCard();
    let green = 0;
    for (let y = b.y + 8; y < b.y + 50; y++) for (let x = b.x + 16; x < b.x + b.w - 16; x++) { const p = d.px(x, y); if (p[1] > 180 && p[0] < 120) green++; }
    assert.ok(green > 300, 'SHOWING: ' + green);
});

test('the words fit: each name with its note in its place, the status card\'s lines in the card', () => {
    const r = new rec.Recorder(1600, 520);
    Picker.LOOKS.forEach((l) => {
        const w = r.textWidth('✓ ' + l.name, Picker.LBL.name, { literal: true, font: 'bold' }) + 20 + r.textWidth(l.note, Picker.LBL.note, { literal: true });
        assert.ok(w <= T.W - 4, l.id + ': ' + Math.round(w) + ' px');
    });
    const long = 'cluster-render 0.8.18, text 1: 64 layers live, 2 fonts; give-way on; KOMBI slots read twice a second; assisted view in slot 0x111 shown; ' +
        'BMW\'s pop-up in slot 0x201 shown, the layers see-through until it goes; the route card asks the guidance list once a second while a route runs; ' +
        'the BC button turns the widget, the pages saved; the switch-off guard reads the vehicle state; every refusal drops all layers and stays off; ' +
        'stale or missing data shows dashes, never a last value; the speed is the car\'s own to the whole km/h; nothing is painted over BMW\'s strip';      // (0.16.0: the card a row wide)
    const w = Picker.statusCard().w - 32, S = Picker.ST;
    const lines = Picker.wrap(r, long, S.status, w, 2, 'label');
    assert.strictEqual(lines.length, 2);
    lines.forEach((l) => assert.ok(r.textWidth(l, S.status, { literal: true }) <= w, l));
    assert.ok(/…$/.test(lines[1]), 'cut with an ellipsis');
    // 0.25.0, the card one place wide: what it draws, line by line, inside it; every fail-safe's reason whole (four lines in place of the signals')
    const card = (o, s) => {
        const got = [], cv = { text: (t, x, y) => { got.push([t, y]); return r.textWidth(t, 15, {}); }, textWidth: (t, z, q) => r.textWidth(t, z, q) };
        ['roundRect', 'strokeRoundRect'].forEach((k) => { cv[k] = () => {}; });
        Picker.drawStatus(cv, Picker.state(fakeEng(o), s || settings()));
        got.forEach((g) => assert.ok(g[1] <= Picker.statusCard().y + Picker.statusCard().h - 4, g[0]));
        return got.map((g) => g[0]);
    };
    ['cluster-render stopped answering (15 s without a status reply)', 'the connection to cluster-render was lost', 'cluster-render did not answer within 8 s (not installed or not running?)',
        'the car is switching off (vehicle state 3 (STANDBY))', 'the car is not ready for a new layer any more (vehicle state 3 (STANDBY))', 'hello: the service sent no hello we could read',
        'hello: protocol 2, Neskuchno speaks protocol 1', 'hello: backend is "id8", Neskuchno is made for iDrive 7 (id7)', 'the KOMBI\'s display went away under Neskuchno\'s layers (target panel unavailable)',
        'the panel target is disabled by cluster-render', 'cluster-render keeps Neskuchno off the display until the next ignition cycle (quarantine)', 'the assets were refused by the client',
        'the info block\'s mCoolV text layer was refused by the client', 'the M look\'s font was refused by the client'].forEach((why) => {
        ['', ' (It shows by itself when the car is ready.)'].forEach((auto) => ['AUTO', 'HORIZON'].forEach((sel) => {
            const got = card({ state: 'failed', reason: why, status: OFF(why) + auto, pick: 'ID8M' }, settings(sel === 'AUTO' ? {} : { modeSource: 'manual', manualMode: sel }));
            assert.ok(got.length >= 3 && got.length <= 6 && !got.some((t) => /…/.test(t)), JSON.stringify(got));
            assert.strictEqual(got.slice(2).join(' '), Picker.statusWords(OFF(why) + auto, true, false), 'whole, nothing else under it');
        }));
    });
    // 0.25.1: what the page says before the look is there, whole too
    [['connecting', 'Connected; asking how long the cluster\'s display has been up'], ['connecting', 'Waiting for the cluster\'s display (not up yet)'],
        ['connecting', 'Waiting for the cluster\'s display (up 12 s, 30 s needed)'], ['off', 'Shows by itself 30 s after the engine starts (setting), or press Show'],
        ['on', 'SHOWING HORIZON (manual) | its layers are coming (BMW\'s own cluster until the look is whole)']].forEach((x) => {
        const got = card({ state: x[0], reason: x[1], status: x[1], mode: 'HORIZON', pick: 'ID8M' }, settings({ modeSource: 'manual', manualMode: 'HORIZON' }));
        assert.ok(!got.some((t) => /…/.test(t)), JSON.stringify(got));
        assert.ok(got.join(' ').indexOf(Picker.statusWords(x[1], false, x[0] === 'on')) >= 0, JSON.stringify(got));
    });
    const live = card({ state: 'on', mode: 'M', pick: 'M', status: 'SHOWING M (follows the car) | no data: rpm, speed | deadman unavailable' });
    assert.deepStrictEqual(live, ['SHOWING', 'AUTO: now M · follows the car', 'no data: rpm, speed | deadman unavailable', 'signals: rpm 800, speed 0'], 'the signals last');
    // the longest choice in two lines, the card's lines (word, choice, status, signals) inside it
    const choice = Picker.wrap(r, 'ID8 SPORT · shows M (no text layers)', S.choice, w, 2, 'label');
    assert.ok(choice.length <= 2 && !/…$/.test(choice[choice.length - 1]), JSON.stringify(choice));
    assert.ok(S.y0 + 2 * S.dc + 2 + 2 * S.ds + 4 <= Picker.statusCard().h, 'the lines fit the card\'s height');
    assert.ok(S.wy + 8 <= S.y0 && S.wy >= S.word, 'the word in the card, over the choice');
    assert.strictEqual(Picker.fit(r, 'OFF', 44, 400, 'bold'), 'OFF');
});

test('the pictures go to the kit\'s pixel images once (ids 9101-9110) and every frame draws them by id', () => {
    const calls = [];
    const spy = (id, w, h, d) => { calls.push(id + ':' + w + 'x' + h); return rec.setImage(id, w, h, d); };
    const st = Picker.state(null, settings());
    const r = new rec.Recorder(1600, 520);
    Picker.draw(r, st, { setImage: spy });
    Picker.draw(r.reset(), st, { setImage: spy });
    assert.deepStrictEqual(calls, Picker.LOOKS.map((l, i) => (Picker.IMG0 + i) + ':' + T.W + 'x' + T.H), 'once');
    assert.deepStrictEqual(Array.from(r.images).sort(), Picker.LOOKS.map((l, i) => Picker.IMG0 + i));
    assert.strictEqual(r.targets.length, 0, 'no choose: no targets');
});

run('picker.test.js').then((n) => process.exit(n ? 1 : 0));
