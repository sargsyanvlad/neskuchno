'use strict';
// BMW's own messages (0.24.0, shared/nsk_messages.js): the owner, Dec 29 2026: "shrinking, cutting off and so on will not do. Either read these messages
// and draw them on ours, or take them away". Only what the car says, while it says so; what we cannot say BMW's own cluster shows whole.
const assert = require('assert');
const { test, run } = require('./harness');
const H = require('./helpers');
const N = require('../shared/nsk_messages');
const { WHITELIST } = require('../shared/nsk_signals');
const { Fitter } = require('../shared/nsk_fit');
const app = require('../apps/neskuchno/app.json');

// the values as the car sends them (another owner's G20 and the unit's own interface catalogue: the members' names as they are spelled there)
const LIST = (l) => l.map((e) => ({ cCListElement: { cCIdentifer: e[0], cCShortName: e[1], cCListSymbolID: 2, cCColor: e[2], cCIndentation: 'INDENT_LEVEL_0', ricResourceID: 0 } }));
const REST = LIST([[0, '', 'GREEN']]);
const NEW = (id, name, c) => ({ cCMessageStruct: { cCIdentifier: id, cCName: name, additionalDescription: '', cCColor: c } });
const SHOWN = (n) => ({ statusNumberCheckControlMessageDisplay: n });
const MENU = (a, b, c) => ({ numberCheckControlMessage1: a, numberCheckControlMessage2: b === undefined ? 65534 : b, numberCheckControlMessage3: c === undefined ? 65534 : c });
const DOOR = (o) => Object.assign({ statusDoorSwitchDRD: 0, statusDoorSwitchPSD: 0, statusDoorSwitchDRDR: 0, statusDoorSwitchPSDR: 0, statusContactBootLid: 0, statusContactBonnet: 0 }, o || {});

function make(o) {
    const f = { t: 1e6, log: H.makeLog() };
    f.cc = new N.BmwMessages(Object.assign({ log: f.log, now: () => f.t }, o || {}));
    f.up = undefined; f.speed = 0; f.words = true;
    f.now = () => f.cc.current(f.up, f.speed, f.words);
    f.text = () => { const c = f.now(); return c === null ? null : c.aside ? 'aside ' + c.id : c.text; };
    f.wait = (ms) => { f.t += ms; return f; };
    f.said = () => f.log.lines.map((l) => (typeof l === 'string' ? l : l.join ? l.join(' ') : JSON.stringify(l))).join('\n');
    return f;
}

test('a message as another owner\'s car sent it: in the list, 40 ms later its number shown: the car\'s own words and colour, until the number goes', () => {
    const f = make();
    f.cc.feed('list', REST); f.cc.feed('shown', SHOWN(0));
    assert.strictEqual(f.now(), null, 'id 0 is no message');
    f.wait(5000).cc.feed('list', LIST([[15, 'Fahrert\u00fcr offen', 'WHITE']]));
    f.wait(40).cc.feed('shown', SHOWN(15));
    const c = f.now();
    assert.deepStrictEqual([c.id, c.text, c.tone, c.kind], [15, 'Fahrert\u00fcr offen', 'white', 'info']);
    f.wait(120000);
    assert.strictEqual(f.text(), 'Fahrert\u00fcr offen', 'as long as the cluster shows it');
    f.cc.feed('list', REST);
    assert.strictEqual(f.text(), 'Fahrert\u00fcr offen', 'the list empties first');
    f.wait(160).cc.feed('shown', SHOWN(0));
    assert.strictEqual(f.now(), null);
    // straight to another one
    f.cc.feed('list', LIST([[39, 'Motor zu hei\u00df', 'RED'], [2255, 'Kofferraum', 'WHITE']])); f.cc.feed('shown', SHOWN(2255));
    assert.strictEqual(f.text(), 'Kofferraum', 'the one the cluster shows, not the worst listed');
    f.cc.feed('shown', SHOWN(39));
    assert.deepStrictEqual([f.now().text, f.now().tone, f.now().kind], ['Motor zu hei\u00df', 'red', 'warn']);
});

test('the colours by name and by number; the words cleaned of line breaks, long ones kept', () => {
    assert.deepStrictEqual(['DEFAULT', 'RED', 'YELLOW', 'GREEN', 'ORANGE', 'WHITE', 0, 1, 2, 3, 4, 5].map(N.toneOf),
        ['white', 'red', 'yellow', 'green', 'yellow', 'white', 'white', 'red', 'yellow', 'green', 'yellow', 'white']);
    const e = N.entriesOf(LIST([[40, ' Reifen\n\u0000 pr\u00fcfen ', 2]]))[0];
    assert.deepStrictEqual([e.id, e.name, e.tone], [40, 'Reifen pr\u00fcfen', 'yellow']);
    assert.ok(N.entriesOf(LIST([[40, 'x'.repeat(150), 2]]))[0].name.length === 150);
    assert.deepStrictEqual(N.entriesOf(NEW(646, 'AdBlue Reserve.', 'WHITE')), [{ id: 646, name: 'AdBlue Reserve.', tone: 'white' }]);
});

test('a number the car shows and gives no words for: BMW\'s own cluster shows it whole; while it lasts longer, a card with the car\'s number, nothing guessed', () => {
    const f = make();
    f.cc.feed('list', REST); f.cc.feed('shown', SHOWN(926));
    assert.strictEqual(f.now(), null, 'its words may be on their way');
    f.wait(N.WORDS_MS);
    assert.strictEqual(f.text(), 'aside 926');
    f.wait(6000).cc.feed('shown', SHOWN(0));
    assert.strictEqual(f.now(), null, 'gone after its 6 s');
    f.wait(1000).cc.feed('shown', SHOWN(285)); f.wait(N.WORDS_MS); f.now(); f.wait(N.AUTO_MS - 1);
    assert.strictEqual(f.text(), 'aside 285');
    f.wait(1);
    assert.strictEqual(f.text(), 'BMW message 285', 'the message is still up: not hidden again without a word');
    f.wait(600000);
    assert.strictEqual(f.text(), 'BMW message 285');
    // the words a little late: no flash
    const g = make();
    g.cc.feed('shown', SHOWN(40)); assert.strictEqual(g.now(), null);
    g.wait(200).cc.feed('list', LIST([[40, 'Reifendruck', 'YELLOW']]));
    assert.strictEqual(g.text(), 'Reifendruck');
    // later than that: aside for a second at least
    const h = make();
    h.cc.feed('shown', SHOWN(40)); h.now(); h.wait(400); assert.strictEqual(h.text(), 'aside 40');
    h.wait(100).cc.feed('list', LIST([[40, 'Reifendruck', 'YELLOW']]));
    assert.strictEqual(h.text(), 'aside 40'); h.wait(N.ASIDE_MS);
    assert.strictEqual(h.text(), 'Reifendruck');
});

test('words our font cannot draw whole are no words: BMW\'s cluster shows them, never a card without letters', () => {
    const fit = new Fitter({ j: require('../shared/nsk_textfont'), m: require('../shared/nsk_textfont_m') }), can = (x) => fit.whole(x, {});
    assert.ok(can('Fahrert\u00fcr offen') && can('\u0412\u043d\u0435\u0448\u043d\u044f\u044f \u0442\u0435\u043c\u043f\u0435\u0440\u0430\u0442\u0443\u0440\u0430 +3 \u00b0C') && can('Druk w oponach \u0142'), 'Latin, Russian');
    assert.ok(!can('\u8f66\u95e8\u5df2\u6253\u5f00') && !can('\u00b0C \u8f66') && !can('') && !can('  '), 'a letter would be missing');
    const f = make({ can: can });
    f.cc.feed('list', LIST([[15, '\u8f66\u95e8\u5df2\u6253\u5f00', 'RED']])); f.cc.feed('shown', SHOWN(15)); f.now(); f.wait(N.WORDS_MS);
    assert.strictEqual(f.text(), 'aside 15');
    f.wait(N.AUTO_MS);
    assert.deepStrictEqual([f.now().text, f.now().tone, f.now().kind], ['BMW message 15', 'red', 'warn'], 'its number, in the car\'s colour');
});

test('remembered words: said again without the list; with a number in them (a temperature) only while they are fresh', () => {
    const f = make();
    f.cc.feed('list', LIST([[275, 'Au\u00dfentemperatur +3 \u00b0C', 'WHITE'], [40, 'Reifendruck', 'YELLOW']])); f.cc.feed('list', REST);
    f.wait(3600000).cc.feed('shown', SHOWN(40));
    assert.strictEqual(f.text(), 'Reifendruck');
    f.cc.feed('shown', SHOWN(275)); f.wait(N.WORDS_MS);
    assert.strictEqual(f.text(), 'aside 275', 'an hour later it may be +1');
});

test('the cluster\'s number not known (65535): as it was for two seconds, then only what comes in new: a stored red one is not drawn at the end of a drive', () => {
    const f = make();
    f.cc.feed('list', LIST([[42, 'Bremse', 'RED'], [15, 'T\u00fcr', 'WHITE']])); f.cc.feed('shown', SHOWN(15)); f.wait(9000);
    f.cc.feed('shown', SHOWN(65535)); f.wait(1000);
    assert.strictEqual(f.text(), 'T\u00fcr');
    f.wait(1500);
    assert.strictEqual(f.now(), null);
    f.cc.feed('list', LIST([[42, 'Bremse', 'RED'], [15, 'T\u00fcr', 'WHITE'], [40, 'Reifendruck', 'YELLOW']]));
    assert.strictEqual(f.text(), 'Reifendruck');
    // a red one that the cluster named last stays while the list has it: its number unknown, or the number's provider away
    [(g) => g.cc.feed('shown', SHOWN(65535)), (g) => { g.up = { list: true, shown: false, menu: true, doors: true }; }].forEach((lose) => {
        const g = make();
        g.cc.feed('list', REST); g.cc.feed('shown', SHOWN(0)); g.now();
        g.wait(5000).cc.feed('list', LIST([[39, 'Motor zu hei\u00df', 'RED'], [42, 'Bremse', 'RED']])); g.wait(40).cc.feed('shown', SHOWN(39)); g.now();
        g.wait(3000); lose(g);
        for (let i = 0; i < 600; i++) { assert.strictEqual(g.text(), 'Motor zu hei\u00df', 'after ' + i + ' s'); g.wait(1000); }
        g.cc.feed('list', LIST([[42, 'Bremse', 'RED']]));
        assert.strictEqual(g.now(), null, 'gone with the list');
    });
});

test('without that number, by the lists: what came in is said 20 s, a red one as long as it is listed; red before yellow before white, several of one colour in turn', () => {
    const f = make();
    f.cc.feed('list', REST);
    f.wait(1000).cc.feed('list', LIST([[39, 'Motor zu hei\u00df', 'RED']]));
    assert.strictEqual(f.text(), 'Motor zu hei\u00df');
    f.wait(30000).cc.feed('list', LIST([[39, 'Motor zu hei\u00df', 'RED'], [15, 'T\u00fcr', 'WHITE']]));
    assert.strictEqual(f.text(), 'Motor zu hei\u00df', 'the red one, not the newer white one');
    f.wait(1000).cc.feed('list', LIST([[15, 'T\u00fcr', 'WHITE']]));
    assert.strictEqual(f.text(), 'T\u00fcr', 'the red one has gone');
    f.wait(N.AUTO_MS);
    assert.strictEqual(f.now(), null);
    f.cc.feed('list', LIST([[15, 'T\u00fcr', 'WHITE'], [40, 'Reifendruck', 'YELLOW'], [142, 'Batterie', 'YELLOW']]));
    const seen = {};
    for (let i = 0; i < 8; i++) { seen[f.text()] = true; f.wait(1000); }
    assert.deepStrictEqual(Object.keys(seen).sort(), ['Batterie', 'Reifendruck']);
});

test('what the first list holds is mostly stored: a white one is not said, a red one 20 s; none where the menu\'s numbers or the cluster say that none shows', () => {
    const stored = LIST([[987, 'Fahrbereit', 'WHITE'], [42, 'Bremse', 'RED']]);
    let f = make();
    f.cc.feed('list', stored);
    assert.strictEqual(f.text(), 'Bremse');
    f.wait(N.AUTO_MS);
    assert.strictEqual(f.now(), null, 'a stored one 20 s, a red one too');
    f = make(); f.cc.feed('list', LIST([[987, 'Fahrbereit', 'WHITE']]));
    assert.strictEqual(f.now(), null);
    f = make(); f.cc.feed('menu', MENU(65534)); f.cc.feed('list', stored);
    assert.strictEqual(f.now(), null, 'the menu: none');
    f = make(); f.cc.feed('shown', SHOWN(0)); f.cc.feed('list', stored);
    assert.strictEqual(f.now(), null, 'the cluster: none');
    // but a number that has never named a message may be a dead one: it takes no new red message away
    f.wait(5000).cc.feed('list', LIST([[987, 'Fahrbereit', 'WHITE'], [42, 'Bremse', 'RED'], [39, 'Motor zu hei\u00df', 'RED']]));
    assert.strictEqual(f.text(), 'Motor zu hei\u00df');
    f.wait(600000);
    assert.strictEqual(f.text(), 'Motor zu hei\u00df', 'as long as it is listed');
    f = make(); f.cc.feed('list', stored); f.wait(60000); f.cc.hidden(); f.wait(60000); f.cc.feed('list', LIST([[987, 'Fahrbereit', 'WHITE'], [15, 'T\u00fcr', 'WHITE']]));
    assert.strictEqual(f.now(), null, 'after a Hide the next list is a first one again');
});

test('the menu\'s numbers with the list\'s words; a number that stays listed goes after 20 s; one without words: BMW\'s cluster', () => {
    const f = make();
    f.cc.feed('menu', MENU(65534)); f.cc.feed('list', REST);
    f.cc.feed('menu', MENU(40)); f.cc.feed('list', LIST([[40, 'Reifendruck', 'YELLOW'], [987, 'Fahrbereit', 'WHITE']]));
    assert.strictEqual(f.text(), 'Reifendruck');
    f.wait(N.AUTO_MS);
    assert.strictEqual(f.now(), null, 'listed all the drive (275 on another car), shown no more');
    f.cc.feed('menu', MENU(40, 285)); f.wait(500);
    assert.strictEqual(f.text(), 'aside 285');
    f.wait(N.WORDS_MS + N.AUTO_MS);
    assert.strictEqual(f.now(), null, 'nothing says that it still shows');
    f.cc.feed('menu', MENU(65535, 65535, 65535));
    assert.strictEqual(f.now(), null, 'not known');
});

test('one new message announced: the first value is the one the car holds, an old one; a later one is said, and goes with the list', () => {
    const f = make();
    f.cc.feed('fresh', NEW(646, 'AdBlue Reserve.', 'WHITE'));
    assert.strictEqual(f.now(), null);
    f.wait(1000).cc.feed('fresh', NEW(39, 'Motor zu hei\u00df', 'RED'));
    assert.strictEqual(f.text(), 'Motor zu hei\u00df');
    f.wait(100).cc.feed('list', LIST([[39, 'Motor zu hei\u00df', 'RED']]));
    assert.strictEqual(f.text(), 'Motor zu hei\u00df');
    f.wait(1000).cc.feed('list', REST);
    assert.strictEqual(f.now(), null, 'it left the list: not said for ever');
    f.wait(1000).cc.feed('fresh', NEW(646, 'AdBlue Reserve.', 'RED')); f.wait(N.AUTO_MS);
    assert.strictEqual(f.now(), null, 'an announcement alone: 20 s, whatever its colour');
    // the kit reads each value two or three times as we start to watch, and again when the provider is back: the same one read again is no news
    const g = make();
    const held = NEW(39, 'Motor zu hei\u00df', 'RED');
    g.cc.feed('shown', SHOWN(0)); g.cc.feed('list', REST); g.cc.feed('fresh', held); g.cc.feed('list', REST); g.cc.feed('fresh', held); g.cc.feed('fresh', held);
    assert.strictEqual(g.now(), null);
    g.wait(60000).cc.feed('fresh', held);
    assert.strictEqual(g.now(), null);
    g.cc.hidden(); g.cc.feed('list', REST); g.cc.feed('fresh', held); g.cc.feed('fresh', held);
    assert.strictEqual(g.now(), null, 'nor at the next Show');
});

test('a door, the tailgate, the bonnet by the car\'s switches, only where the car has no message of its own for it: a second later, 10 s, longer while the car moves', () => {
    const f = make();
    f.cc.feed('doors', DOOR(), '2');
    f.wait(5000).cc.feed('doors', DOOR({ statusDoorSwitchDRD: 1 }), '2');
    assert.strictEqual(f.now(), null, 'the car\'s own message first');
    f.wait(N.DOOR_WAIT_MS);
    const c = f.now();
    assert.deepStrictEqual([c.text, c.kind, c.tone, c.open.fl, c.open.fr], ['Driver\'s door open', 'doors', 'white', true, false]);
    f.wait(N.DOOR_MS);
    assert.strictEqual(f.now(), null, 'parked with a door open');
    f.speed = 12;
    assert.strictEqual(f.text(), 'Driver\'s door open', 'driving with it');
    f.speed = 0; f.cc.feed('doors', DOOR({ statusDoorSwitchDRD: 1, statusDoorSwitchPSDR: 1, statusContactBootLid: 1 }), '2'); f.wait(N.DOOR_WAIT_MS);
    assert.strictEqual(f.text(), '2 doors, tailgate open');
    f.cc.feed('doors', DOOR(), '2');
    assert.strictEqual(f.now(), null, 'closed: at once');
    // the car says it itself: its words, once; from then on the switches say nothing
    f.cc.feed('doors', DOOR({ statusDoorSwitchDRD: 1 }), '2'); f.cc.feed('list', LIST([[15, 'Fahrert\u00fcr offen', 'WHITE']])); f.cc.feed('shown', SHOWN(15));
    assert.strictEqual(f.text(), 'Fahrert\u00fcr offen');
    f.cc.feed('shown', SHOWN(0)); f.cc.feed('list', REST); f.wait(3000); f.speed = 30;
    assert.strictEqual(f.now(), null);
    // its number without words: the switch says which door
    const g = make();
    g.cc.feed('doors', DOOR({ statusContactBootLid: 'OFFEN' }), '1'); g.cc.feed('shown', SHOWN(19));
    assert.deepStrictEqual([g.text(), g.now().kind], ['Tailgate open', 'doors']);
    // it closes a moment before its number goes: straight back to the look
    g.wait(5000); g.now(); g.cc.feed('doors', DOOR(), '1');
    for (let i = 0; i < 15; i++) { assert.strictEqual(g.now(), null, i * 50 + ' ms'); g.wait(50); }
    g.cc.feed('shown', SHOWN(0));
    for (let i = 0; i < 40; i++) { assert.strictEqual(g.now(), null); g.wait(50); }
    // in Russian where the car's words are
    const r = make();
    r.cc.feed('list', LIST([[40, '\u0414\u0430\u0432\u043b\u0435\u043d\u0438\u0435 \u0432 \u0448\u0438\u043d\u0430\u0445', 'YELLOW']])); r.cc.feed('list', REST); r.cc.feed('doors', DOOR({ statusDoorSwitchDRD: 1, statusContactBootLid: 1 }), '2'); r.wait(1000);
    assert.strictEqual(r.text(), '\u041e\u0442\u043a\u0440\u044b\u0442\u043e: \u0434\u0432\u0435\u0440\u044c \u0432\u043e\u0434\u0438\u0442\u0435\u043b\u044f, \u0431\u0430\u0433\u0430\u0436\u043d\u0438\u043a');
});

test('BC while a message shows: the press is the message\'s; ours goes for 8 s where nothing says what the cluster shows, never a red one', () => {
    const f = make();
    assert.strictEqual(f.cc.press(), false, 'no message: a page\'s');
    f.cc.feed('list', REST); f.cc.feed('list', LIST([[40, 'Reifendruck', 'YELLOW']])); f.now();
    assert.strictEqual(f.cc.press(), true);
    assert.strictEqual(f.now(), null);
    f.wait(N.HIDE_MS);
    assert.strictEqual(f.text(), 'Reifendruck', 'back, as BMW\'s');
    f.cc.feed('list', LIST([[39, 'Motor zu hei\u00df', 'RED']])); f.now();
    assert.strictEqual(f.cc.press(), true);
    assert.strictEqual(f.text(), 'Motor zu hei\u00df');
    f.cc.feed('shown', SHOWN(39)); f.now(); f.cc.press();
    assert.strictEqual(f.text(), 'Motor zu hei\u00df', 'the cluster names it: it shows');
    f.wait(N.AUTO_MS);
    assert.strictEqual(f.text(), 'Motor zu hei\u00df');
    assert.strictEqual(f.cc.press(), false, 'one that stays: after 20 s the pages turn again, the card stays');
    f.cc.feed('shown', SHOWN(0));
    assert.strictEqual(f.now(), null);
    // a door's card: till a door opens or closes
    const g = make();
    g.cc.feed('doors', DOOR({ statusDoorSwitchDRD: 1 }), 'x'); g.now(); g.wait(N.DOOR_WAIT_MS);
    assert.strictEqual(g.text(), 'Driver\'s door open');
    assert.strictEqual(g.cc.press(), true);
    assert.strictEqual(g.now(), null);
    g.cc.feed('doors', DOOR({ statusDoorSwitchDRD: 1, statusContactBootLid: 1 }), 'x'); g.wait(N.DOOR_WAIT_MS);
    assert.strictEqual(g.text(), 'Driver\'s door, tailgate open');
});

test('without text layers: BMW\'s own cluster shows each message, 20 s at the most; a provider that went is not listened to', () => {
    const f = make();
    f.words = false;
    f.cc.feed('list', LIST([[40, 'Reifendruck', 'YELLOW']])); f.cc.feed('shown', SHOWN(40));
    assert.strictEqual(f.text(), 'aside 40');
    f.wait(N.AUTO_MS);
    assert.strictEqual(f.now(), null);
    f.words = true;
    assert.strictEqual(f.text(), 'Reifendruck');
    f.up = { list: false, shown: false, menu: false, doors: false };
    assert.strictEqual(f.now(), null);
});

test('no look see-through without an end: 20 s a message at the most, however two of them take turns; the newest one, no coming and going between them', () => {
    // no text layers, two red ones listed; the number unknown
    const f = make();
    f.words = false; f.cc.feed('list', REST); f.now();
    f.wait(1000).cc.feed('list', LIST([[39, 'Motor zu hei\u00df', 'RED'], [42, 'Bremse', 'RED']]));
    let on = 0, changes = 0, was = null;
    for (let i = 0; i < 6000; i++) { const x = f.text(); if (x) on += 100; if (!!x !== !!was) changes++; was = x; f.wait(100); }
    assert.ok(on >= N.AUTO_MS && on <= N.AUTO_MS + 500 && changes === 2, on + ' ms see-through, ' + changes + ' changes');
    // two numbers without words by turns, 6 s each
    const g = make();
    g.cc.feed('shown', SHOWN(0)); g.now(); g.wait(1000);
    on = 0;
    for (let i = 0; i < 6000; i++) { if (i % 60 === 0) g.cc.feed('shown', SHOWN(i % 120 ? 926 : 285)); if (g.now() && g.now().aside) on += 100; g.wait(100); }
    assert.ok(on <= 2 * N.AUTO_MS + 1000, on + ' ms');
    assert.strictEqual(g.text(), 'BMW message 926');
    // none for a while: the next time it is a new message, which BMW's cluster shows again
    g.cc.feed('shown', SHOWN(0)); g.now(); g.wait(1000).cc.feed('shown', SHOWN(926)); g.now(); g.wait(N.WORDS_MS);
    assert.strictEqual(g.text(), 'aside 926');
});

test('a message up before the Show has its whole time after it', () => {
    const f = make();
    f.cc.feed('shown', SHOWN(926)); f.wait(600000);
    assert.strictEqual(f.now(), null); f.wait(N.WORDS_MS);
    assert.strictEqual(f.text(), 'aside 926'); f.wait(N.AUTO_MS - 1);
    assert.strictEqual(f.text(), 'aside 926'); f.wait(1);
    assert.strictEqual(f.text(), 'BMW message 926');
    f.cc.hidden(); f.wait(5000); f.now(); f.wait(N.WORDS_MS);
    assert.strictEqual(f.text(), 'aside 926', 'and after the next Show again');
});

test('the car\'s colour counts without words too: a red message without a name comes first and is not dropped while it is listed; a stored yellow one without a name is left alone', () => {
    const f = make();
    f.cc.feed('list', REST); f.now();
    f.wait(1000).cc.feed('list', LIST([[39, '', 'RED'], [40, 'Reifendruck', 'YELLOW']])); f.now(); f.wait(N.WORDS_MS);
    assert.strictEqual(f.text(), 'aside 39');
    f.wait(N.AUTO_MS);
    assert.deepStrictEqual([f.now().text, f.now().tone, f.now().kind], ['BMW message 39', 'red', 'warn']);
    f.wait(600000);
    assert.strictEqual(f.text(), 'BMW message 39');
    f.cc.feed('list', REST);
    assert.strictEqual(f.now(), null);
    let g = make();
    g.cc.feed('list', LIST([[39, '', 'RED']])); g.now(); g.wait(N.WORDS_MS);
    assert.strictEqual(g.text(), 'aside 39', 'stored: BMW\'s own cluster for its 20 s');
    g.wait(N.AUTO_MS);
    assert.strictEqual(g.now(), null);
    g = make(); g.cc.feed('list', LIST([[40, '', 'YELLOW']])); g.now(); g.wait(N.WORDS_MS);
    assert.strictEqual(g.now(), null, 'not see-through at every Show');
});

test('a stored red message announced anew stays as long as it is listed; an old temperature is not said once the list\'s provider is away', () => {
    const f = make();
    f.cc.feed('fresh', NEW(646, 'AdBlue', 'WHITE')); f.cc.feed('list', LIST([[42, 'Bremse', 'RED']]));
    assert.strictEqual(f.text(), 'Bremse'); f.wait(N.AUTO_MS);
    assert.strictEqual(f.now(), null);
    f.wait(60000).cc.feed('fresh', NEW(42, 'Bremse', 'RED'));
    for (let i = 0; i < 300; i++) { assert.strictEqual(f.text(), 'Bremse', 'after ' + i + ' s'); f.wait(1000); }
    f.cc.feed('list', REST);
    assert.strictEqual(f.now(), null);
    const g = make();
    g.cc.feed('shown', SHOWN(0)); g.cc.feed('list', LIST([[275, 'Au\u00dfentemperatur +3 \u00b0C', 'WHITE']])); g.now();
    g.wait(1000); g.up = { list: false, shown: true, menu: true, doors: true }; g.now();
    g.wait(3600000).cc.feed('list', REST); g.up = undefined;          // back, with an empty list: that says nothing of an hour ago
    g.cc.feed('shown', SHOWN(275)); g.now(); g.wait(N.WORDS_MS);
    assert.strictEqual(g.text(), 'aside 275');
    // while the list has it its words are of now, however long ago they came, and no flash as it goes
    const h = make();
    h.cc.feed('list', REST); h.cc.feed('shown', SHOWN(0)); h.cc.feed('list', LIST([[275, 'Au\u00dfentemperatur +3 \u00b0C', 'WHITE']])); h.cc.feed('shown', SHOWN(275)); h.now();
    h.wait(300000); assert.strictEqual(h.text(), 'Au\u00dfentemperatur +3 \u00b0C');
    h.cc.feed('list', REST); assert.strictEqual(h.text(), 'Au\u00dfentemperatur +3 \u00b0C');
    h.wait(160).cc.feed('shown', SHOWN(0)); assert.strictEqual(h.now(), null);
});

test('a new red message without words is not hidden behind an older one with words: BMW\'s own cluster shows it, then both by turns, it with its number', () => {
    const f = make();
    f.cc.feed('list', REST); f.now(); f.wait(1000).cc.feed('list', LIST([[39, 'Motor', 'RED']]));
    assert.strictEqual(f.text(), 'Motor');
    f.wait(30000).cc.feed('list', LIST([[39, 'Motor', 'RED'], [42, '', 'RED']]));
    assert.strictEqual(f.text(), 'Motor', 'its words may be on their way');
    f.wait(N.WORDS_MS);
    assert.strictEqual(f.text(), 'aside 42'); f.wait(N.AUTO_MS);
    const seen = {};
    for (let i = 0; i < 60; i++) { seen[f.text()] = (seen[f.text()] || 0) + 1; f.wait(1000); }
    assert.deepStrictEqual(Object.keys(seen).sort(), ['BMW message 42', 'Motor']);
    assert.ok(seen.Motor >= 28 && seen['BMW message 42'] >= 28, JSON.stringify(seen));
});

test('the number lost after a later message: a red one it had named before is still said while it is listed', () => {
    [(g) => g.cc.feed('shown', SHOWN(65535)), (g) => { g.up = { list: true, shown: false, menu: true, doors: true }; }].forEach((lose) => {
        const f = make();
        f.cc.feed('list', LIST([[42, 'Bremse', 'RED']])); f.cc.feed('shown', SHOWN(0)); f.now();
        f.wait(1000).cc.feed('list', LIST([[42, 'Bremse', 'RED'], [39, 'Motor', 'RED']])); f.cc.feed('shown', SHOWN(39));
        assert.strictEqual(f.text(), 'Motor');
        f.wait(5000).cc.feed('list', LIST([[42, 'Bremse', 'RED'], [39, 'Motor', 'RED'], [15, 'T\u00fcr', 'WHITE']])); f.cc.feed('shown', SHOWN(15));
        assert.strictEqual(f.text(), 'T\u00fcr');
        f.wait(5000); lose(f); f.now(); f.wait(2000);
        for (let i = 0; i < 300; i++) { assert.strictEqual(f.text(), 'Motor', 'after ' + i + ' s; the stored one never'); f.wait(1000); }
    });
});

test('messages without words by turns, coming back again and again: each has its 20 s see-through once, no flash of the look between two', () => {
    const drive = (feed, s) => {
        const f = make();
        f.cc.feed('list', REST); f.now();
        const r = { aside: 0, flash: 0 };
        let gone = 0, before = false;
        for (let t = 0; t < s * 1000; t += 50) {
            feed(f, t); const c = f.now(), a = !!(c && c.aside);
            if (a) { r.aside += 50; if (before && gone && gone < 1000) r.flash++; gone = 0; before = true; } else if (!c) gone += 50; else before = false;
            f.wait(50);
        }
        return r;
    };
    // the menu's numbers alone
    let r = drive((f, t) => { if (t % 6000 === 0) f.cc.feed('menu', MENU(t % 12000 ? 926 : 285)); }, 540);
    assert.ok(r.aside <= 2 * N.AUTO_MS + 2000 && r.flash === 0, JSON.stringify(r));
    // 275 stands in the menu all drive, not known for a second now and then
    r = drive((f, t) => { if (t % 16000 === 0) f.cc.feed('menu', MENU(275)); if (t % 16000 === 15000) f.cc.feed('menu', MENU(65535, 65535, 65535)); }, 540);
    assert.ok(r.aside <= N.AUTO_MS + 2000 && r.flash === 0, JSON.stringify(r));
    // the cluster's number: four by turns, never none
    r = drive((f, t) => { if (t % 7000 === 0) f.cc.feed('shown', SHOWN([285, 926, 927, 184][(t / 7000) % 4])); }, 540);
    assert.ok(r.aside <= 4 * N.AUTO_MS + 2000 && r.flash === 0, JSON.stringify(r));
});

test('a message without words that stays up for hours: see-through once, then its number', () => {
    [[(f) => f.cc.feed('shown', SHOWN(926)), true], [(f) => f.cc.feed('list', LIST([[39, '', 'RED']])), true], [(f) => { f.cc.feed('list', LIST([[40, 'Reifendruck', 'YELLOW']])); f.cc.feed('shown', SHOWN(40)); }, false]].forEach((k) => {
        const f = make(); f.words = k[1];
        f.cc.feed('list', REST); f.cc.feed('shown', SHOWN(0)); f.now(); f.wait(1000); k[0](f);
        let aside = 0;
        for (let t = 0; t < 3 * 3600000; t += 500) { const c = f.now(); if (c && c.aside) aside += 500; f.wait(500); }
        assert.ok(aside >= N.AUTO_MS && aside <= N.AUTO_MS + 1500, aside + ' ms');
    });
});

test('a Hide and a Show: the menu\'s numbers, watched all the time, are remembered: no stored red one, nothing taken for new', () => {
    const f = make(), stored = LIST([[42, 'Bremse', 'RED']]);
    f.cc.feed('menu', MENU(65534)); f.cc.feed('list', stored); assert.strictEqual(f.now(), null);
    f.wait(20000); f.now(); f.cc.hidden(); f.wait(1000).cc.feed('list', stored);
    assert.strictEqual(f.now(), null, 'the menu has said that none shows');
    const g = make();
    g.cc.feed('menu', MENU(275)); g.wait(65000); g.now(); g.wait(1000); assert.strictEqual(g.now(), null);
    g.cc.hidden(); g.wait(1000); g.now(); g.wait(9000).cc.feed('menu', MENU(275));
    for (let i = 0; i < 60; i++) { assert.strictEqual(g.now(), null, 'it has stood there all the time'); g.wait(500); }
});

test('an announcement is not ended by a menu that has never named a message; by the list it is', () => {
    const f = make();
    f.cc.feed('menu', MENU(65534)); f.cc.feed('fresh', NEW(0, '', 'GREEN')); f.now();
    f.wait(9500).cc.feed('fresh', NEW(39, 'Motor zu hei\u00df', 'RED')); f.now();
    f.wait(500).cc.feed('menu', MENU(65534));
    assert.strictEqual(f.text(), 'Motor zu hei\u00df');
    f.wait(N.AUTO_MS - 501); assert.strictEqual(f.text(), 'Motor zu hei\u00df');
    f.wait(1); assert.strictEqual(f.now(), null);
    f.cc.feed('fresh', NEW(40, 'Reifen', 'YELLOW')); assert.strictEqual(f.text(), 'Reifen');
    f.wait(500).cc.feed('list', REST); assert.strictEqual(f.now(), null);
});

test('a thousand drives of any values whatever: never an error, never a word that is not the car\'s, no look see-through without an end, no listed red message left out', () => {
    let seed = 24;
    const rnd = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor(seed / 65536) % n; }, pick = (a) => a[rnd(a.length)];
    const ALL = [[39, 'Motor', 'RED'], [42, '', 'RED'], [43, '\u8f66', 'RED'], [40, 'Reifen', 'YELLOW'], [142, '', 'YELLOW'], [15, 'T\u00fcr', 'WHITE'], [275, 'Temperatur +3', 'WHITE'], [926, '', 'WHITE'], [646, 'AdBlue', 'GREEN']];
    const words = {}, red = {}; ALL.forEach((e) => { words[e[0]] = e[1]; red[e[0]] = e[2] === 'RED'; });
    const some = () => ALL.filter(() => rnd(4) === 0), any = () => pick([0, 0, 65535, 39, 42, 43, 40, 15, 275, 926]);
    for (let drive = 0; drive < 1000; drive++) {
        const f = make({ can: (x) => !/[\u4e00-\u9fff]/.test(x) }), view = f.cc.view, hist = [], aside = {}, uses = { shown: rnd(3) > 0, menu: rnd(3) > 0, list: rnd(4) > 0 };
        let err = null, listed = new Map(), first = true, num = null, worked = false, menu = false, menuWorked = false, t0 = f.t;
        f.cc.view = function (a, b, c) { try { return view.call(f.cc, a, b, c); } catch (e) { err = e; throw e; } };
        f.words = rnd(5) > 0; f.up = { list: true, shown: true, menu: true, doors: true };
        const where = () => 'drive ' + drive + ', ' + (f.t - t0) + ' ms: ' + hist.slice(-12).join(' | ');
        for (let i = 0; i < 40; i++) {
            const k = rnd(9);
            if (k < 3 && uses.list) {
                const l = some(), was = listed; f.cc.feed('list', LIST(l)); hist.push('list ' + l.map((e) => e[0]));
                listed = new Map(); l.forEach((e) => listed.set(e[0], was.has(e[0]) ? was.get(e[0]) : { stored: first, at: f.t })); first = false;
            } else if (k < 5 && uses.shown) { num = any(); if (num === 0) Object.keys(aside).forEach((x) => delete aside[x]); if (num > 0 && num < 65534) worked = true; f.cc.feed('shown', SHOWN(num)); hist.push('shown ' + num); }
            else if (k === 5 && uses.menu) { const m = any(); f.cc.feed('menu', m === 65535 ? MENU(m, m, m) : MENU(m || 65534)); menu = m !== 65535; if (menu && m) menuWorked = true; hist.push('menu ' + m); }
            else if (k === 6) { const e = pick(ALL); f.cc.feed('fresh', NEW(e[0], e[1], e[2])); hist.push('new ' + e[0]); }
            else if (k === 7 && rnd(3) === 0) { f.cc.hidden(); listed = new Map(); first = true; Object.keys(aside).forEach((x) => delete aside[x]); hist.push('hide'); }
            else if (k === 8) {
                f.now(); const c = f.cc.last; f.cc.press(); const d = f.now(); hist.push('BC');
                if (c && c.tone === 'red') assert.ok(d && d.id === c.id, 'BC never hides a red one; ' + where());
            }
            for (let n = pick([1, 3, 10, 60]); n > 0; n--) {
                const c = f.now();
                assert.strictEqual(err, null, where());
                if (c && c.aside) { aside[c.id] = (aside[c.id] || 0) + 250; assert.ok(aside[c.id] <= N.AUTO_MS + 1500, c.id + ' see-through for ' + aside[c.id] + ' ms; ' + where()); }
                else if (c) assert.ok(c.text === words[c.id] || c.text === 'BMW message ' + c.id, c.text + '; ' + where());
                // a number that works says which one shows; else each red one that came in
                if (!worked && !(menu && menuWorked) && f.words) listed.forEach((x, id) => {
                    if (red[id] && !x.stored && f.t - x.at > 1000) assert.ok(c && (c.aside || c.tone === 'red'), 'red ' + id + ' is listed; ' + where());
                });
                f.wait(250);
            }
        }
    }
});

test('any value whatever: never throws, says nothing', () => {
    const loop = {}; loop.a = loop;
    const bad = { get cCIdentifer() { throw new Error('no'); }, get numberCheckControlMessage1() { throw new Error('no'); }, get statusDoorSwitchDRD() { throw new Error('no'); } };
    const f = make();
    ['list', 'fresh', 'shown', 'menu', 'doors', 'other'].forEach((what) => [undefined, null, 0, -1, 65534, 65535, 1.5, NaN, '', 'x', [], {}, [[]], [null], loop, bad, true].forEach((v) => {
        assert.doesNotThrow(() => f.cc.feed(what, v, '1'), what);
        assert.doesNotThrow(() => f.now());
    }));
    assert.strictEqual(f.wait(1000).now(), null, f.said());
    assert.strictEqual(f.cc.proven(), false);
});

test('the log: each source raw as it changes, each its own number of lines, so that the doors cannot use up the messages\'', () => {
    const f = make();
    for (let i = 0; i < 200; i++) { f.wait(1000).cc.feed('doors', DOOR({ statusDoorSwitchDRD: i % 2, other: i }), '2'); f.now(); }
    const doors = f.said().split('\n').filter((l) => / doors /.test(l)).length;
    assert.ok(doors > 5 && doors <= 20, doors + ' lines of the doors');
    f.cc.feed('list', LIST([[39, 'Motor zu hei\u00df', 'RED']])); f.cc.feed('shown', SHOWN(39)); f.now();
    const s = f.said();
    assert.ok(/BMW messages: list 39 "Motor zu hei\u00df" red, raw \[\{"cCListElement"/.test(s) && /BMW messages: shown now 39, raw /.test(s) && /BMW messages: drawn: "Motor zu hei\u00df" \(39, red\)/.test(s), s.slice(-600));
    f.cc.feed('list', LIST([[39, 'Motor zu hei\u00df', 'RED']])); f.now();
    assert.strictEqual(f.said(), s, 'nothing twice');
    assert.ok(f.cc.proven() && /^messages: shown, list 1, doors \| drawn/.test(f.cc.status()), f.cc.status());
    for (let i = 0; i < 1000; i++) { f.cc.feed('list', LIST([[1 + i, 'n' + i, i % 6]])); f.cc.feed('shown', SHOWN(1 + i)); f.now(); }
    assert.ok(f.said().split('\n').length < 250, 'the log is not flooded');
});

test('read only, whitelisted, in app.json as what the car may lack; no write, no question, no setting that hides them', () => {
    const W = WHITELIST;
    assert.ok(W['de.bmw.infotainment.KombiInterface_2'].ccList && W['de.bmw.infotainment.KombiInterface_2'].newCCMessage);
    assert.ok(W['de.bmw.infotainment.vehicle.Vehicle2'].statusDisplayedCCMessage && W['de.bmw.infotainment.KombiIF'].statusMenuCCMessage);
    const dep = JSON.stringify(app);
    ['ccList', 'newCCMessage', 'statusDisplayedCCMessage', 'statusMenuCCMessage', 'CentralLockingSystemAndPanelStatus2'].forEach((f) => assert.ok(dep.indexOf('"' + f + '"') >= 0, f));
    ['requestCCMessage', 'standardCCMessage', 'extendedCCMessage', 'receiptRequestInstrument', 'requestDefaultSymbols'].forEach((f) => assert.ok(dep.indexOf(f) < 0, f));
    assert.ok(!app.settings.some((s) => /message/i.test(s.label) && /BMW/.test(s.label)), 'no setting');
});

run('messages.test.js').then((n) => process.exit(n ? 1 : 0));
