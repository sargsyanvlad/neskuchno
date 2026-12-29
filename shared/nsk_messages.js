'use strict';
/**
 * nsk_messages.js - BMW's own messages (Check Control: "Outside temperature +3 °C", a tyre's fault, "Engine too hot" ...), read from the car and
 * said again on Neskuchno's look (0.24.0). BMW's cluster draws them in a box at the bottom middle, under our layers, which cut it in half. The owner, Dec 29
 * 2026, of the look making room for them (0.23.1, 0.23.2): "shrinking, cutting off and so on will not do. Either read these messages and draw them on
 * ours, or take them away."
 *
 *   - Never a message of our own making: the words, the number and the colour are the car's, shown while the car says so. The one thing in our words is a
 *     door, the tailgate or the bonnet standing open, from the car's own switches, and only while the car's list has no message of its own for it (a G20
 *     sends one, 15 for the driver's door; an app for another G05 reads the switches, as it saw none there: not settled for this car).
 *   - What is read (read only, each one a thing this car may lack; what other owners of this unit saw on their cars, facts only, MIT):
 *       list   KombiInterface_2.ccList: [{ cCIdentifer (sic), cCShortName, cCColor ... }] in the car's language, those showing and those stored;
 *              id 0 is "none" (seen on a G20 with software of 2023; the interface is in the catalogue of a unit with 07/2020's too)
 *       fresh  KombiInterface_2.newCCMessage: one new message with its name (some cars send it, some never)
 *       shown  Vehicle2.statusDisplayedCCMessage: the number of the message on the cluster NOW, 0 none, 65535 not known (a G20: right each time)
 *       menu   KombiIF.statusMenuCCMessage: up to three numbers listed, 0 / 65534 empty, 65535 not available (a G20: a pop-up's number is there
 *              exactly while it shows, but 275 stayed all drive)
 *       doors  DoorsWindowsRoofMirrors.CentralLockingSystemAndPanelStatus(2): the switches of the doors, the tailgate, the bonnet
 *   - Which one says that a message shows: `shown` once it has named one: its message, as long as it names it. Until then `menu`, else the list: what came
 *     in is shown AUTO_MS (BMW takes a temporary message off after about 20 s), a red one as long as it is listed; red before yellow before the rest. What
 *     the first list holds is mostly stored: a red or a yellow one of it is shown AUTO_MS, and only where neither number says that none shows. The number
 *     lost: as it was for LOST_MS (65535; not where its provider went away), then what comes in new, and the red ones it had named since it last said none, as long as they
 *     are listed.
 *   - No words for a message (a G20 showed 285, 926, 927, 184 so, some 6 s each), or words our font cannot draw whole: `aside`: after WORDS_MS every layer
 *     of ours goes see-through and BMW's own cluster shows it whole, AUTO_MS a message at the most, however they take turns or come back (until the cluster
 *     says that none shows, or AGAIN_MS without it); while the car names it longer (or lists it, a red one), a card with its number in its colour, nothing
 *     guessed. BMW's own cluster comes first: a wordless red one is not kept waiting behind a red card.
 *   - Nothing of it known on this car: no card, BMW's own message stays under the look, cut: the page and the log say so (`proven()`, `BMW messages: ...`).
 * Pure but for the log: plain Node 8, never throws.
 */
const EMPTY = 65534, NONE = 65535;
const AUTO_MS = 20000;            // BMW takes a temporary message off the cluster after about 20 s (its owner's manual)
const WORDS_MS = 300;             // a number's words may come a little after it (a G20: the list 30 to 60 ms before)
const ASIDE_MS = 1000;            // see-through at least so long: no flash
const AGAIN_MS = 600000;          // a message that had its time see-through gets it again after so long without
const LOST_MS = 2000;             // the number not known any more: as it was, so long
const TURN_MS = 4000;             // several of one colour: in turn
const HIDE_MS = 8000;             // BC hides a message of BMW's for about 8 s (its owner's manual)
const DOOR_WAIT_MS = 1000;        // a door: the car's own message for it first
const DOOR_MS = 10000;            // a door's card at a standstill (a G20's cluster kept its centre for the picture 8 s); while the car moves: as long as it is open
const NAMES_MAX = 200, RAW_LOGS = 20, SAY_LOGS = 80, TEXT_MAX = 160;
const MOVING = 5;                 // km/h
const RANK = { red: 0, yellow: 1, green: 2, white: 2 };

const isNum = (x) => typeof x === 'number' && isFinite(x);
const numOf = (x) => (isNum(x) && Math.floor(x) === x ? x : typeof x === 'string' && /^\d+$/.test(x) ? Number(x) : null);
const idOk = (n) => n !== null && n > 0 && n < EMPTY;

/** statusMenuCCMessage as the car sent it -> the numbers listed ([] none), or null: not known. */
function listOf(v) {
    if (!v || typeof v !== 'object') return null;
    const ns = Object.keys(v).filter((k) => /message\d*$/i.test(k)).map((k) => numOf(v[k])).filter((n) => n !== null && n >= 0 && n !== NONE);
    return ns.length ? ns.filter((n) => n > 0 && n < EMPTY) : null;
}

/** statusDisplayedCCMessage -> the number shown now (0 none), or null: not known. */
function shownOf(v) {
    if (v && typeof v === 'object') {
        const k = Object.keys(v).filter((x) => /message/i.test(x) && numOf(v[x]) !== null)[0];
        return k === undefined ? null : shownOf(v[k]);
    }
    const n = numOf(v);
    return n === null || n < 0 || n === NONE ? null : n === EMPTY ? 0 : n;
}

/** cCColor (a number or its name) -> the card's tone. */
function toneOf(c) {
    const s = String(c).toUpperCase(), n = numOf(c);
    if (n === 1 || /RED|ROT/.test(s)) return 'red';
    if (n === 2 || n === 4 || /YELLOW|ORANGE|AMBER|GELB/.test(s)) return 'yellow';
    return n === 3 || /GREEN|GRUEN/.test(s) ? 'green' : 'white';
}

/** ccList or newCCMessage, however deep the binding nests them -> [{ id, name, tone }] in the car's order; null: no list at all. */
function entriesOf(v) {
    if (!v || typeof v !== 'object') return null;
    const out = [], seen = {};
    const walk = (o, depth) => {
        if (!o || typeof o !== 'object' || depth > 6 || out.length >= NAMES_MAX) return;
        if (Array.isArray(o)) { o.forEach((x) => walk(x, depth + 1)); return; }
        const id = numOf(o.cCIdentifer !== undefined ? o.cCIdentifer : o.cCIdentifier);
        if (id !== null) {
            const name = String(o.cCShortName || o.cCName || '').replace(/[\x00-\x1f\x7f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, TEXT_MAX);
            if (idOk(id) && !seen[id]) { seen[id] = true; out.push({ id: id, name: name, tone: toneOf(o.cCColor) }); }
            return;
        }
        Object.keys(o).forEach((k) => walk(o[k], depth + 1));
    };
    walk(v, 0);
    return out;
}

// the switches: the member, what it is, its words
const PARTS = [['statusDoorSwitchDRD', 'fl', 'driver\'s door', '\u0434\u0432\u0435\u0440\u044c \u0432\u043e\u0434\u0438\u0442\u0435\u043b\u044f'],
    ['statusDoorSwitchPSD', 'fr', 'passenger door', '\u0434\u0432\u0435\u0440\u044c \u043f\u0430\u0441\u0441\u0430\u0436\u0438\u0440\u0430'], ['statusDoorSwitchDRDR', 'rl', 'rear door', '\u0437\u0430\u0434\u043d\u044f\u044f \u0434\u0432\u0435\u0440\u044c'],
    ['statusDoorSwitchPSDR', 'rr', 'rear door', '\u0437\u0430\u0434\u043d\u044f\u044f \u0434\u0432\u0435\u0440\u044c'], ['statusContactBootLid', 'boot', 'tailgate', '\u0431\u0430\u0433\u0430\u0436\u043d\u0438\u043a'], ['statusContactBonnet', 'bonnet', 'bonnet', '\u043a\u0430\u043f\u043e\u0442']];
const RU = { open: '\u041e\u0442\u043a\u0440\u044b\u0442\u043e: ', doors: ' \u0434\u0432\u0435\u0440\u0438', number: '\u0421\u043e\u043e\u0431\u0449\u0435\u043d\u0438\u0435 BMW ' };
const DOOR_IDS = [14, 15, 16, 17, 18, 19];       // the car's own messages of a door, the bonnet, the boot lid: they say it better

/** The doors' status -> { fl, fr, rl, rr, boot, bonnet: true (open) | false }, only the members with a value; null: none has one. */
function doorsOf(v) {
    if (!v || typeof v !== 'object') return null;
    const o = {};
    PARTS.forEach((p) => {
        const x = v[p[0]];
        if (x === 1 || /(^|_)(OFFEN|OPEN)$/i.test(String(x))) o[p[1]] = true;
        else if (x === 0 || /(^|_)(GESCHLOSSEN|ZU|CLOSED)$/i.test(String(x))) o[p[1]] = false;
    });
    return Object.keys(o).length ? o : null;
}
/** What stands open, in words ('' nothing): "Driver's door open", "2 doors, tailgate open"; ru: in Russian (the car's own messages are). */
function doorsText(o, ru) {
    const open = PARTS.filter((p) => o && o[p[1]]), doors = open.filter((p) => !/boot|bonnet/.test(p[1])), k = ru ? 3 : 2;
    const w = (doors.length > 1 ? [doors.length + (ru ? RU.doors : ' doors')] : doors.map((p) => p[k])).concat(open.filter((p) => doors.indexOf(p) < 0).map((p) => p[k])).join(', ');
    return !w ? '' : ru ? RU.open + w : w[0].toUpperCase() + w.slice(1) + ' open';
}

class BmwMessages {
    /** o: { log, now: () => ms, can: (text) => our font draws all of it } */
    constructor(o) {
        this.log = o.log || { info() {} };
        this.now = o.now || Date.now;
        this.can = o.can || ((text) => !!text);
        this.names = new Map();       // id -> { name, tone, at }: every message the car has named since the app started, and when last
        this.tones = new Map();       // id -> its colour, known also where the car gives no words
        this.named = new Map();       // number -> { first, last }: since when the cluster has named it, on and off, since it last said that none shows
        this.num = null;              // the number shown now (0 none, null not known), since when, and the one before
        this.numAt = 0;
        this.numWas = null;
        this.numWorks = false;        // it has named a message on this car: from then on it alone decides
        this.menuWorks = false;       // the menu's numbers have
        this.doors = {};              // the field -> its doors
        this.doorAt = -Infinity;      // the last time one opened or closed
        this.doorKey = '';
        this.doorOff = null;          // what stood open when BC hid its card
        this.ownDoor = false;         // the car has a message of its own for a door: the switches are not needed
        this.ru = false;              // the car's words are Russian
        this.raws = {};
        this.lines = {};
        this.was = null;              // the last verdict logged
        this.last = null;             // the last verdict
        this.asideAt = -Infinity;     // since when we are aside
        this.saidAt = 0;              // since when the message now shows
        this.at = 0;                  // the last current()
        this.listUp = true;           // whether the list's provider answers
        this.off = new Map();         // id -> until when BC hid it
        this.menu = null;             // statusMenuCCMessage: as list
        this.menuWas = null;          // the menu before it was not known, and since when it is not
        this.menuAt = 0;
        this.hidden();
    }

    /** Neskuchno is hidden: what is listed is not followed any more (the engine watches the list only while it shows), so the next list is a first one. The
     *  numbers and the doors are watched all the time. */
    hidden() {
        this.list = null;             // ccList: id -> { at: since when it is listed, first: it was there in the first list }; null: not sent
        this.fresh = new Map();       // newCCMessage: id -> { at: when it was announced }
        this.freshSeen = false;
        this.freshWas = '';           // its last value: read again it is no new message (each value comes two or three times when we start to watch)
        this.viewAt = null;           // since when we show
        this.asides = new Map();      // id -> { used: how long we were see-through for it, last: when }
        this.mute = [];               // the messages BMW's own cluster has to show now
        this.numWas = null;
        this.last = null;
    }

    _say(kind, line, max) {
        const n = this.lines[kind] = (this.lines[kind] || 0) + 1;
        if (n <= max) this.log.info('BMW messages: ' + line + (n === max ? ' (the last such line)' : ''));
    }
    _raw(what, v, said) {
        const all = String(JSON.stringify(v)), raw = all.slice(0, this.raws[what] === undefined ? 900 : 400);
        if (this.raws[what] === all) return;
        this.raws[what] = all;
        this._say(what, what + ' ' + said + ', raw ' + raw, RAW_LOGS);
    }
    _named(id) { if (DOOR_IDS.indexOf(id) >= 0) this.ownDoor = true; }
    _learn(e) {
        this._named(e.id);
        if (this.tones.size >= NAMES_MAX) this.tones.clear();
        this.tones.set(e.id, e.tone);
        if (!e.name) return;
        if (this.names.size >= NAMES_MAX) this.names.clear();
        this.names.set(e.id, { name: e.name, tone: e.tone, at: this.now() });
        if (/[\u0400-\u04ff]/.test(e.name)) this.ru = true;
    }
    /** The ids listed now, each with the time it came in; an announcement they lack is over (sure: not by a menu that has never named a message). */
    _since(was, ids, sure) {
        const t = this.now(), m = new Map();
        ids.forEach((id) => m.set(id, was && was.has(id) ? was.get(id) : { at: t, first: !was }));
        if (sure) this.fresh.forEach((x, id) => { if (!m.has(id) && t > x.at) this.fresh.delete(id); });
        return m;
    }

    /** What was listed till now was said till now. */
    _stamp() { const t = this.now(); if (this.listUp && this.list) this.list.forEach((x, id) => { const n = this.names.get(id); if (n) n.at = t; }); }
    /** Whether a message still has time of its own see-through: AUTO_MS in all, however often it comes back, until the cluster says that none shows. */
    _left(id) {
        const x = this.asides.get(id);
        if (x && this.now() - x.last > AGAIN_MS) { this.asides.delete(id); return true; }
        return !x || x.used < AUTO_MS;
    }

    /** One value as the car sent it. what: 'list' | 'fresh' | 'shown' | 'menu' | 'doors' (field: which of the doors' two). */
    feed(what, v, field) {
        try {
            const said = (l) => l.map((e) => e.id + ' "' + e.name + '" ' + e.tone).join(', ');
            if (what === 'list') {
                const l = entriesOf(v);
                if (!l) return;
                this._stamp();
                l.forEach((e) => this._learn(e));
                this.list = this._since(this.list, l.map((e) => e.id), true);
                this._raw('list', v, l.length ? said(l) : 'empty');
            } else if (what === 'fresh') {
                const l = entriesOf(v) || [], key = JSON.stringify(l), news = this.freshSeen && key !== this.freshWas;
                this.freshWas = key;
                // the first value is the one the car holds, an old one: its words only; so is the same one read again
                l.forEach((e) => { this._learn(e); if (news) this.fresh.set(e.id, { at: this.now() }); });
                if (this.fresh.size > NAMES_MAX) this.fresh.clear();
                this.freshSeen = true;
                this._raw('new message', v, l.length ? said(l) : 'none');
            } else if (what === 'shown') {
                const n = shownOf(v);
                if (n !== this.num) {
                    const t = this.now(), was = this.named.get(this.num);
                    if (was) was.last = t;
                    if (n === 0 || this.named.size >= NAMES_MAX) this.named.clear();
                    if (n === 0) this.asides.clear();
                    const x = n ? this.named.get(n) : null;
                    if (n && !(x && t - x.last < AUTO_MS)) this.named.set(n, { first: t, last: t });
                    this.numWas = this.num; this.num = n; this.numAt = t;
                }
                if (n) { this.numWorks = true; this._named(n); }
                this._raw('shown now', v, n === null ? 'not known' : n ? String(n) : 'none');
            } else if (what === 'menu') {
                const l = listOf(v), t = this.now();
                if (!l && this.menu) { this.menuWas = this.menu; this.menuAt = t; }
                // not known for a moment: what is there after it is not new
                this.menu = l ? this._since(this.menu || (t - this.menuAt < AUTO_MS ? this.menuWas : null), l, this.menuWorks || l.length > 0) : null;
                if (l && l.length) { this.menuWorks = true; l.forEach((id) => this._named(id)); }
                this._raw('numbers', v, l === null ? 'not known' : l.length ? l.join(', ') : 'none');
            } else if (what === 'doors') {
                const d = doorsOf(v), had = !!this.doors[field || ''];
                if (d) this.doors[field || ''] = d;
                const o = this._open(), key = JSON.stringify(o);
                if (key === this.doorKey && (had || !d)) return;
                if (key !== this.doorKey) { this.doorKey = key; this.doorAt = this.now(); this.doorOff = null; }
                this._raw('doors', v, (field || '') + ': ' + (doorsText(d) || 'closed'));
            }
        } catch (e) { /* a value we cannot read says nothing */ }
    }

    /** What stands open: the newer field's word on each part where it has one. */
    _open() { const o = {}; Object.keys(this.doors).sort().forEach((f) => { const d = this.doors[f]; Object.keys(d).forEach((k) => { o[k] = d[k]; }); }); return o; }

    /** The car's words for a number: those listed now, or those it once said (with a number in them, a temperature, only just now); null: none, or not ours to draw. */
    _card(id) {
        const n = this.names.get(id);
        if (n && ((this.listUp && this.list && this.list.has(id)) || !/\d/.test(n.name) || this.now() - n.at < AUTO_MS) && this.can(n.name)) {
            return { key: 'cc' + id, id: id, text: n.name, tone: n.tone, kind: RANK[n.tone] < 2 ? 'warn' : 'info' };
        }
        const o = !n && DOOR_IDS.indexOf(id) >= 0 ? this._open() : null, text = doorsText(o, this.ru);         // the car says that a door is open, its switch says which
        return text ? { key: 'cc' + id, id: id, text: text, tone: 'white', kind: 'doors', open: o } : null;
    }
    /** What to do about a message that shows since `at`: its card, aside, its number (`lasts`: the cluster still names it, or a red one is still listed),
     *  or null: nothing yet, nothing more. Up before we were: its time starts with us. */
    _said(id, at, lasts) {
        const from = Math.max(at, this.viewAt), c = this._card(id), age = this.now() - from, tone = this.tones.get(id) || 'white';
        this.saidAt = from;
        if (this.mute.indexOf(id) < 0) this.mute.push(id);
        if (c) return c;
        const shows = lasts || age < WORDS_MS + AUTO_MS, shut = DOOR_IDS.indexOf(id) >= 0 && this.now() - this.doorAt < DOOR_WAIT_MS;      // a door just closed: its number goes in a moment
        if (shows && this._left(id)) return (age >= WORDS_MS && !shut) || (this.last && this.last.aside) ? { aside: true, id: id } : null;         // straight from one such message to the next: no flash
        return shows ? { key: 'no' + id, id: id, text: (this.ru ? RU.number : 'BMW message ') + id, tone: tone, kind: RANK[tone] < 2 ? 'warn' : 'info' } : null;
    }

    /**
     * What to do now: null (no message of BMW's shows), a card { key, id, text, tone, kind: 'warn' | 'info' | 'doors', open } or { aside: true, id } (one
     * shows and we cannot say it). up: { list, shown, menu, doors }: whether the provider of each answers (default yes); speed: km/h or null; words: as current().
     */
    view(up, speed, words) {
        const t = this.now(), on = (k) => !up || up[k] !== false, num = on('shown') ? this.num : null, lost = this.numWorks && num === null;
        if (this.listUp && !on('list')) this._stamp();
        this.listUp = on('list');
        this.mute = [];
        const kept = lost ? (this.num === null ? this.numWas : this.num) : null, x0 = kept ? this.named.get(kept) : null;       // what it had named
        if (this.numWorks && num !== null) { if (num) return this._said(num, this.named.has(num) ? this.named.get(num).first : this.numAt, true); }
        else if (kept && on('shown') && t - this.numAt < LOST_MS) return this._said(kept, x0 ? x0.first : this.numAt, true);
        else { const x = this._listed(t, on, num === 0, kept, words); if (x) return this._said(x.id, x.at, x.stays); }
        const o = on('doors') && !this.ownDoor && this.doorOff !== this.doorKey ? this._open() : null, text = doorsText(o, this.ru), age = t - this.doorAt - DOOR_WAIT_MS;
        if (text && age >= 0 && (age < DOOR_MS || (isNum(speed) && speed >= MOVING))) {
            this.saidAt = Math.max(this.doorAt + DOOR_WAIT_MS, this.viewAt);
            return { key: 'doors ' + text, id: 0, text: text, tone: 'white', kind: 'doors', open: o };
        }
        return null;
    }
    /** Without the number shown: the message that the lists let us think shows, { id, at, stays: a red one still listed }, or null. idle: the cluster has said
     *  that none does (a number that has never named one: it may be dead, so it keeps out only what was stored). */
    _listed(t, on, idle, kept, words) {
        const L = this.list && on('list') ? this.list : null, M = this.menu && on('menu') ? this.menu : null, all = [], floor = this.numWorks ? this.numAt : -Infinity;
        const had = (id) => !!kept && this.named.has(id);         // the number, now lost, had named it (since it last said that none shows)
        const add = (id, at, listed) => {
            const tone = this.tones.get(id) || 'yellow', stays = tone === 'red' && listed;
            if ((at < floor && !(stays && had(id))) || all.some((x) => x.id === id) || (tone !== 'red' && this.off.has(id) && t < this.off.get(id))) return;
            if (t - at < AUTO_MS || stays) all.push({ id: id, at: at, stays: stays, rank: RANK[tone], words: !!this._card(id) });
        };
        // a stored one: red or yellow, a yellow one only in words (each Show would begin see-through for it)
        const stored = (id) => { const tone = this.tones.get(id); return !(M || idle) && (tone === 'red' || (tone === 'yellow' && this.names.has(id))); };
        if (M) M.forEach((x, id) => add(id, x.at, true));
        if (L && !(M && this.menuWorks)) L.forEach((x, id) => { const own = !x.first || had(id); if (own || stored(id)) add(id, x.at, own); });
        const now = M && this.menuWorks ? M : L;
        this.fresh.forEach((x, id) => add(id, x.at, !!now && now.has(id)));
        if (!all.length) return null;
        const top = Math.min.apply(null, all.map((x) => x.rank)), same = all.filter((x) => x.rank === top).sort((a, b) => b.at - a.at || a.id - b.id);
        // those BMW's own cluster has to show come first, all in one time, so that we do not come and go between them; then all by turns
        const mute = same.filter((x) => (words === false || !x.words) && this._left(x.id)), due = mute.filter((x) => t - Math.max(x.at, this.viewAt) >= WORDS_MS);
        this.mute = due.map((x) => x.id);
        if (due.length) return due[0];
        const rest = same.filter((x) => mute.indexOf(x) < 0), of = rest.length ? rest : same;
        return of[Math.floor((t - of[0].at) / TURN_MS) % of.length];
    }

    /** view(), its changes logged. words: whether we can draw any (text layers); without them BMW's own cluster shows each message, AUTO_MS at the most. */
    current(up, speed, words) {
        const t = this.now();
        let c = null;
        const was = this.last && this.last.aside;
        if (this.viewAt === null) this.viewAt = t;
        if (was) this.mute.forEach((id) => { const x = this.asides.get(id); this.asides.set(id, { used: (x ? x.used : 0) + t - this.at, last: t }); });
        this.at = t;
        try { c = this.view(up, speed, words); } catch (e) { c = null; }
        if (c && this.asides.has(c.id)) this.asides.get(c.id).last = t;             // it still shows
        if (c && !c.aside && words === false) c = (c.id ? this._left(c.id) : t - this.saidAt < AUTO_MS) ? { aside: true, id: c.id } : null;
        if (!(c && c.aside) && was && t - this.asideAt < ASIDE_MS) c = this.last;
        else if (c && c.aside && !was) this.asideAt = t;
        const say = c ? (c.aside ? 'number ' + c.id + ' shows, ' + (words === false ? 'no text layers here' : 'its words are not known') + ': BMW\'s own cluster shows it' : 'drawn: "' + c.text + '" (' + (c.id || 'a switch') + ', ' + c.tone + ')') : 'none shows';
        if (say !== this.was) { if (this.was !== null || c) this._say('verdict', say, SAY_LOGS); this.was = say; }
        this.last = c;
        return c;
    }

    /** BC pressed (on this cluster it hides BMW's message for some 8 s): true while a card shows: the press is the message's, not a page's. Where the
     *  cluster names the message it shows, our card follows it; else the card goes for as long, never a red one; a door's card till one opens or closes. A card
     *  that has stood AUTO_MS and does not go: the pages turn under it. */
    press() {
        const c = this.last;
        if (!c || c.aside) return false;
        if (!c.id) this.doorOff = this.doorKey;
        else if (!this.numWorks && c.tone !== 'red') this.off.set(c.id, this.now() + HIDE_MS);
        else if (this.now() - this.saidAt >= AUTO_MS) return false;
        this._say('verdict', 'BC pressed while "' + c.text + '" shows', SAY_LOGS);
        return true;
    }

    /** The car has named a message with words since the app started: it can say them. */
    proven() { return this.names.size > 0; }

    /** For the health line: what has come from this car, and what is drawn. */
    status() {
        const has = [this.numWorks ? 'shown' : this.num === null ? '' : 'shown (none yet)', this.list ? 'list ' + this.list.size : '', this.freshSeen ? 'new' : '', this.menu ? 'numbers ' + this.menu.size : '',
            Object.keys(this.doors).length ? 'doors' : ''].filter(Boolean);
        return 'messages: ' + (has.length ? has.join(', ') : 'nothing from the car') + (this.was && this.was !== 'none shows' ? ' | ' + this.was.slice(0, 80) : '');
    }
}

module.exports = { BmwMessages, listOf, shownOf, entriesOf, toneOf, doorsOf, doorsText, AUTO_MS, WORDS_MS, ASIDE_MS, HIDE_MS, DOOR_WAIT_MS, DOOR_MS };
