'use strict';
// The place of BMW's own messages (0.23.1, shared/nsk_messages.js): what the car's list says, and that in any doubt the place is free. The
// layers' and the words' side is in test/model.test.js, the pixels' in tools/zone_check.py, the engine's in test/engine.test.js.
const assert = require('assert');
const { test, run } = require('./harness');
const H = require('./helpers');
const { BmwMessages, listOf, HOLD_MS, STALE_MS } = require('../shared/nsk_messages');
const Signals = require('../shared/nsk_signals');
const app = require('../apps/neskuchno/app.json');

const L = (a, b, c) => ({ numberCheckControlMessage1: a, numberCheckControlMessage2: b, numberCheckControlMessage3: c });
const EMPTY = L(0, 65534, 65534);
function make(o) {
    const f = { t: 5000, log: H.makeLog(), told: 0 };
    f.cc = new BmwMessages(Object.assign({ log: f.log, now: () => f.t, seen: true, onSeen: () => { f.told++; } }, o || {}));
    f.open = (up, always) => f.cc.open(up !== false, always);
    f.said = () => f.log.lines.map((l) => (typeof l === 'string' ? l : l.join ? l.join(' ') : l.msg || JSON.stringify(l))).join('\n');
    return f;
}

test('the list: the numbers of its three places; 0 and 65534 empty, 65535 not available; what is no list is not known', () => {
    assert.deepStrictEqual(listOf(L(40, 65534, 65534)), [40]);
    assert.deepStrictEqual(listOf(L(275, 40, 0)), [275, 40]);
    assert.deepStrictEqual(listOf(EMPTY), []);
    assert.deepStrictEqual(listOf(L(65535, 65534, 65534)), [], 'one place not available, the others empty');
    assert.deepStrictEqual(listOf(L('40', 65534, 65534)), [40], 'a number as a word');
    [L(65535, 65535, 65535), null, undefined, 40, 'x', [], {}, { other: 40 }, L(null, undefined, NaN), L(-1, 'x', {})].forEach((v) => assert.strictEqual(listOf(v), null, JSON.stringify(v)));
});

test('free from the start and until this car\'s list has carried a message once; that is kept', () => {
    const f = make({ seen: false });
    assert.strictEqual(f.open(), true, 'nothing sent yet');
    f.cc.feed(EMPTY); f.t += HOLD_MS + 1;
    assert.strictEqual(f.open(), true, 'an empty list proves nothing on a car that never listed one');
    assert.strictEqual(f.told, 0);
    f.cc.feed(L(40, 65534, 65534));
    assert.strictEqual(f.open(), true, 'listed');
    f.cc.feed(L(275, 65534, 65534));
    assert.strictEqual(f.told, 1, 'said once, for the settings');
    f.cc.feed(EMPTY);
    assert.strictEqual(f.open(), true, 'just gone');
    f.t += HOLD_MS - 1;
    assert.strictEqual(f.open(), true);
    f.t += 2;
    assert.strictEqual(f.open(), false, 'the car says none is there');
});

test('free whenever the list is not known: never sent, not available, not read again, its provider away, a value nobody can read', () => {
    const f = make();
    assert.strictEqual(f.open(), true, 'never sent');
    f.cc.feed(EMPTY);
    assert.strictEqual(f.open(), false);
    assert.strictEqual(f.open(false), true, 'its provider away');
    assert.strictEqual(f.open(), false);
    f.t += STALE_MS + 1;
    assert.strictEqual(f.open(), true, 'too old');
    f.cc.feed(EMPTY);
    assert.strictEqual(f.open(), false);
    const loop = {}; loop.loop = loop;
    const bad = { get numberCheckControlMessage1() { throw new Error('no'); } };
    [L(65535, 65535, 65535), null, loop, bad].forEach((v) => {
        f.cc.feed(EMPTY); assert.strictEqual(f.open(), false);
        assert.doesNotThrow(() => f.cc.feed(v));
        assert.strictEqual(f.open(), true, 'not known');
    });
    f.cc.feed(EMPTY);
    assert.strictEqual(f.open(true, true), true, 'always, by the setting');
});

test('a message in any of the three places opens it, one that stays listed keeps it open', () => {
    [L(12, 65534, 65534), L(0, 12, 65534), L(65534, 65534, 12)].forEach((v) => {
        const f = make();
        f.cc.feed(EMPTY); assert.strictEqual(f.open(), false);
        f.cc.feed(v); assert.strictEqual(f.open(), true, JSON.stringify(v));
        for (let i = 0; i < 100; i++) { f.t += 10000; f.cc.feed(v); assert.strictEqual(f.open(), true); }
    });
});

test('the log: each new list with its raw value, each opening with why, at most so many lines; nothing twice', () => {
    const f = make();
    f.cc.feed(L(40, 65534, 65534)); f.open(); f.cc.feed(L(40, 65534, 65534)); f.open();
    f.cc.feed(EMPTY); f.t += HOLD_MS + 1; f.open();
    const s = f.said();
    assert.ok(/BMW messages: list 40, raw \{"number/.test(s) && /BMW messages: their place is free \(listed: 40\)/.test(s), s);
    assert.ok(/BMW messages: list empty, raw /.test(s) && /BMW messages: their place is closed \(none listed\)/.test(s), s);
    assert.strictEqual(s.split('list 40').length, 2, 'once');
    for (let i = 0; i < 500; i++) { f.cc.feed(L(1 + i, 65534, 65534)); f.open(); }
    assert.ok(f.said().split('\n').length < 200, 'the log is not flooded');
    assert.ok(/^messages \d+, place free$/.test(f.cc.status()), f.cc.status());
});

test('the signal: read only, in the whitelist and in app.json as one the car may lack; the setting off', () => {
    assert.ok(Signals.WHITELIST['de.bmw.infotainment.KombiIF'].statusMenuCCMessage, 'whitelisted');
    const dep = JSON.stringify(app);
    assert.ok(dep.indexOf('statusMenuCCMessage') >= 0 && app.settings.filter((s) => s.key === 'ccAlways' && s.default === false).length === 1, 'app.json: the field and the setting, off');
});

run('messages.test.js').then((n) => process.exit(n ? 1 : 0));
