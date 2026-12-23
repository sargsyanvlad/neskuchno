'use strict';
/**
 * nsk_route.js (0.9.10) - the route's next turn, for the widgets' route card (shared/nsk_model.js, ROUTE_KEYS; shaders/route.glsl).
 *
 * The owner, Dec 8 2026: BMW's CarPlay turn box does not show over the panel (the KOMBI holds it back while CarPlay's map is on the
 * cluster), and a see-through window onto it would show one look's layout through another's; so each look draws the turn itself.
 *
 * Where the turn comes from (facts from other apps for this unit, MIT, read for facts only: none of their code is used): the car's guidance
 * keeps the route's next events in a list (GuidanceEventList, instance Main_Instance) that is read by ASKING for it: queryContent, a
 * question that changes nothing. A CarPlay route's turns are listed there (seen on a G21 with Apple Maps, Nov 2026; Waze sends the car no
 * turns). The owner allowed this one question (Dec 8 2026, "разрешаю queryContent"); kit/runtime/signals.js lets nothing else be asked.
 * Nothing of it has been seen on this car (firmware 07/2020): the replies' shape is logged.
 *   - asked once a second, only while a route runs (CarPlay guiding, or BMW's own guidance active: shared/nsk_signals.js), Neskuchno shows
 *     and the setting wants the card; one question at a time; after failures it waits longer (2 s to 30 s).
 *   - the first event that is a manoeuvre is the next turn; it counts for STALE_MS after its reply, then the card shows dashes (never a last
 *     turn). A direction the catalogue does not name is the "follow the route" dot, never a guessed arrow.
 *   - a reply asked before the route ended (or began) is dropped.
 *   - the card is `active` once a turn has been read this route: a route whose turns never come (Waze) leaves the widget as it is.
 *     0.9.14: and only while turns keep coming: END_MS without one (a route ended that no flag said had ended: the guidance's provider stays
 *     CAR_PLAY after a cancel) and the widgets go back to their pages until a turn comes again.
 *   - 0.9.15: the question names the kinds of events it wants (TYPES). This car (firmware 07/2020) refused the whole question for one kind its
 *     list does not know ("includedTypes: [2]: Enum 'INCLUDE_ALONG_MAIN_ROAD' not found", the owner's photos of the Log view, Dec 8 2026:
 *     6 asked, 0 replies). A kind the refusal names is left out of every later question, which is asked again at once (no wait); the log
 *     says which. The unit's own list of kinds is not read: its config's format is BMW's and not known here, the refusal names it exactly.
 *   - the log gets each new turn (what to do, never a street: its length only), the first replies' shape, errors once each.
 * Never throws. Plain Node 8.
 */

const IFACE = 'de.bmw.infotainment.navigation.guiding.GuidanceEventList', INST = 'Main_Instance', METHOD = 'queryContent';
const QUERY_MS = 1000, TIMEOUT_MS = 900, STALE_MS = 3000, END_MS = 15000;      // 0.9.14: END_MS without a turn: the card goes
const WAIT_MS = [0, 0, 2000, 5000, 10000, 30000];       // after 0, 1, 2 ... failures in a row
// the kinds of events asked for, as other apps for this unit ask (0.9.15: a kind the unit refuses is left out, see above)
const TYPES = Object.freeze(['INCLUDE_ACTIVE_MANEUVERS', 'INCLUDE_LANE_GUIDINGS', 'INCLUDE_ALONG_MAIN_ROAD', 'INCLUDE_DESTINATIONS']);
// the refusal of a kind, as this car's binding words it: "viewConfigs: [0]: viewport: includedTypes: [2]: Enum 'X' not found"
const UNKNOWN_TYPE = /includedTypes: \[\d+\]: Enum ['"]?([A-Za-z0-9_]+)['"]? not found/;
const LOG_LINES = 200, LOG_TURNS = 200, LOG_SHAPES = 6;      // 0.19.1: the turns' lines have a limit of their own, so the route's start, end and failures are logged on a long day too
const HANG_MS = 10000;        // 0.19.1: a question neither answered nor refused for so long (the kit gives it up after TIMEOUT_MS) counts as failed

const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const isNum = (v) => typeof v === 'number' && isFinite(v);

// the enums that decide what is drawn, in the catalogue's order (a firmware may send the number instead of the name)
const E = {
    turn: ['NONE', 'STRAIGHT_ON', 'LEFT', 'SLIGHT_LEFT', 'HARD_LEFT', 'RIGHT', 'SLIGHT_RIGHT', 'HARD_RIGHT', 'UTURN_RIGHT', 'UTURN_LEFT'],
    branch: [null, 'BRANCH_LEFT', 'BRANCH_RIGHT', 'HIGHWAY_IN_LEFT', 'HIGHWAY_IN_RIGHT', 'HIGHWAY_IN_STRAIGHT', 'HIGHWAY_OUT_LEFT', 'HIGHWAY_OUT_RIGHT',
        'HIGHWAY_OUT_STRAIGHT', 'FORK_LEFT', 'FORK_RIGHT', 'TRIPLE_FORK_LEFT', 'TRIPLE_FORK_RIGHT', 'TRIPLE_FORK_STRAIGHT', 'OVERPASS', 'UNDERPASS'],
    side: [null, 'LEFT', 'RIGHT'],
    main: ['LEFT', 'RIGHT'],
    carry: ['FERRY', 'CAR_TRAIN'],
    unit: ['NONE', 'KM', 'MILE_UK', 'MILE_US', 'METER', 'YARD', 'FEET'],
};
/** An enum value by its catalogue name, from a name or a number; null if it is neither. */
function named(list, v) {
    if (typeof v === 'string') return list.indexOf(v) >= 0 ? v : null;
    return isNum(v) && v >= 0 && v < list.length && v === Math.floor(v) ? list[v] : null;
}
const UNITS = { KM: 'km', MILE_UK: 'mi', MILE_US: 'mi', METER: 'm', YARD: 'yd', FEET: 'ft' };
const TO_M = { km: 1000, m: 1, mi: 1609.344, yd: 0.9144, ft: 0.3048 };

// what is drawn for each direction: the kind (shaders/route.glsl), the angle (degrees clockwise from straight on), the road not taken, the words
const TURNS = {
    STRAIGHT_ON: ['turn', 0, 0, 'STRAIGHT ON'], SLIGHT_LEFT: ['turn', -45, 0, 'BEAR LEFT'], LEFT: ['turn', -90, 0, 'TURN LEFT'], HARD_LEFT: ['turn', -135, 0, 'SHARP LEFT'],
    SLIGHT_RIGHT: ['turn', 45, 0, 'BEAR RIGHT'], RIGHT: ['turn', 90, 0, 'TURN RIGHT'], HARD_RIGHT: ['turn', 135, 0, 'SHARP RIGHT'],
    UTURN_LEFT: ['uturn', -180, 0, 'U-TURN'], UTURN_RIGHT: ['uturn', 180, 0, 'U-TURN'],
};
const BRANCHES = {
    BRANCH_LEFT: ['fork', -32, 0, 'KEEP LEFT'], BRANCH_RIGHT: ['fork', 32, 0, 'KEEP RIGHT'],
    HIGHWAY_IN_LEFT: ['turn', 0, 0, 'MERGE'], HIGHWAY_IN_RIGHT: ['turn', 0, 0, 'MERGE'], HIGHWAY_IN_STRAIGHT: ['turn', 0, 0, 'MERGE'],
    HIGHWAY_OUT_LEFT: ['fork', -36, 0, 'EXIT LEFT'], HIGHWAY_OUT_RIGHT: ['fork', 36, 0, 'EXIT RIGHT'], HIGHWAY_OUT_STRAIGHT: ['fork', 0, 32, 'KEEP STRAIGHT'],
    FORK_LEFT: ['fork', -30, 30, 'FORK LEFT'], FORK_RIGHT: ['fork', 30, -30, 'FORK RIGHT'],
    TRIPLE_FORK_LEFT: ['fork', -32, 0, 'FORK LEFT'], TRIPLE_FORK_RIGHT: ['fork', 32, 0, 'FORK RIGHT'], TRIPLE_FORK_STRAIGHT: ['fork', 0, -32, 'KEEP STRAIGHT'],
    OVERPASS: ['turn', 0, 0, 'STRAIGHT ON'], UNDERPASS: ['turn', 0, 0, 'STRAIGHT ON'],
};
// the event kinds that are not a manoeuvre: skipped, so they never stand in for the next turn
const SKIP = ['pointOfInterest', 'laneGuiding', 'trafficEvent', 'trafficFlowItem', 'routeSegmentItem', 'placeholderElement', 'tunnel', 'border', 'tollgate',
    'passiveManeuver', 'speedLimitAssist', 'speedLimit', 'speedCamera', 'speedSectionCamera', 'dangerousCurve', 'schoolZone'];

/** Text for a text layer and the log: control characters out, any space a plain one, at most 64 characters. */
function clean(v) {
    return Array.from(String(v === undefined || v === null ? '' : v).replace(/[\u0000-\u001f\u007f-\u009f�]/g, ' ')
        .replace(/[\s  -​  　]+/g, ' ').trim()).slice(0, 64).join('');
}
/** An event as { kind, body }: the union's one member that is an object (it may come wrapped in `maneuver`). */
function unionOf(e) {
    const x = isObj(e) && isObj(e.maneuver) ? e.maneuver : e;
    if (!isObj(x)) return null;
    const keys = Object.keys(x).filter((k) => isObj(x[k]));
    return keys.length === 1 ? { kind: keys[0], body: x[keys[0]] } : null;
}
/** The distance as the car writes it: { dist: '350', unit: 'm', metres } (dist null without one). */
function distOf(b) {
    const f = isObj(b.formattedDistance) ? b.formattedDistance : null, un = f ? named(E.unit, f.unit) : null, u = un ? UNITS[un] : null;
    let d = f && (typeof f.distance === 'string' || isNum(f.distance)) ? clean(f.distance) : '';
    d = d.replace(/^(\d*)\s*([½¼¾])/, (x, n, fr) => (n || '0') + { '½': '.5', '¼': '.25', '¾': '.75' }[fr]);
    if (u) d = d.replace(new RegExp('\\s*' + u + '$', 'i'), '').trim();
    if (!u || !/^\d[\d.,\s]*$/.test(d) || d.length > 8) return { dist: null, unit: null, metres: null };
    const v = parseFloat(/^\d{1,3}([, ]\d{3})+$/.test(d) ? d.replace(/[, ]/g, '') : d.replace(',', '.'));
    return { dist: d, unit: u, metres: isFinite(v) ? v * TO_M[u] : null };
}
/** The street (or the exit's name): the description's text pieces joined. */
function roadOf(b) {
    const els = isObj(b.description) && Array.isArray(b.description.elements) ? b.description.elements : [];
    return clean(els.map((x) => (isObj(x) && typeof x.text === 'string' ? x.text : '')).filter(Boolean).join(' '));
}

/**
 * One event as the card's turn: { kind (turn, uturn, roundabout, fork, flag, follow), angle, other, side, checkered, exit, say, dist, unit,
 * metres, road, raw (its kind and direction, for the log) }, or null for an event that is not a manoeuvre.
 */
function turnOf(e) {
    const u = unionOf(e);
    if (!u || SKIP.indexOf(u.kind) >= 0) return null;
    const b = u.body, d = distOf(b);
    const m = { kind: 'follow', angle: 0, other: 0, side: 'right', checkered: true, exit: null, say: 'FOLLOW THE ROUTE', dist: d.dist, unit: d.unit, metres: d.metres,
        road: roadOf(b), raw: u.kind };
    const as = (x) => { if (x) { m.kind = x[0]; m.angle = x[1]; m.other = x[2]; m.say = x[3]; } };
    if (u.kind === 'intersection') { const v = named(E.turn, b.direction); m.raw += ' ' + v; as(TURNS[v]); }
    else if (u.kind === 'branch') { const v = named(E.branch, b.branchType); m.raw += ' ' + v; as(BRANCHES[v]); }
    else if (u.kind === 'roundabout') {
        // exitNumber (a byte: 255 and such mean none), exitAngle (degrees clockwise from straight on), driveDirection: the side of the road
        // traffic keeps to (RIGHT: the roundabout is driven round anticlockwise; unknown: right)
        const n = Number(b.exitNumber), a = b.exitAngle === null || b.exitAngle === '' ? NaN : Number(b.exitAngle), sd = named(E.side, b.driveDirection);
        m.exit = isFinite(n) && n > 0 && n < 100 ? Math.round(n) : null;
        m.side = sd === 'LEFT' ? 'left' : 'right';
        m.say = 'ROUNDABOUT' + (m.exit ? ' · EXIT ' + m.exit : '');
        m.raw += ' exit ' + b.exitNumber + ' angle ' + b.exitAngle + ' side ' + b.driveDirection;
        if (isFinite(a) && a >= -360 && a <= 720) {         // -180..180; no angle: the dot
            m.kind = 'roundabout';
            m.angle = ((a % 360) + 540) % 360 - 180;
            // all the way round (an exit 160 to 180 degrees round): drawn beside the entry, on the side away from the traffic, the ring lit almost whole
            if (Math.abs(m.angle) > 160) m.angle = m.side === 'left' ? 160 : -160;
        }
    } else if (u.kind === 'alongMainRoad') {
        const v = named(E.main, b.mainRoadDirection);
        m.raw += ' ' + v;
        if (v) { m.kind = 'fork'; m.angle = v === 'LEFT' ? -25 : 25; m.say = 'KEEP ' + v; }
    } else if (u.kind === 'laneChange') {
        const v = named(E.side, b.changeSide);
        m.raw += ' ' + v;
        if (v) { m.kind = 'fork'; m.angle = v === 'LEFT' ? -25 : 25; m.say = 'MOVE ' + v; }
    } else if (u.kind === 'destinationManeuver') {
        m.kind = 'flag';
        m.checkered = b.isCheckeredFlag !== false;          // false: a stop on the way
        const n = Number(b.stopOverNumber);
        m.say = m.checkered ? 'DESTINATION' : 'STOP' + (isFinite(n) && n > 0 && n < 100 ? ' ' + Math.round(n) : '');
        m.raw += m.checkered ? '' : ' stop';
    } else if (u.kind === 'vehicleTransportation') {
        const v = named(E.carry, b.type);
        m.say = v === 'CAR_TRAIN' ? 'CAR TRAIN' : 'FERRY';
        m.raw += ' ' + v;
    } else if (!b.formattedDistance) return null;            // a kind the catalogue does not have, without a distance: not a turn
    return m;
}

/** A queryContent reply: { ok, error, turn (the first manoeuvre, or null: none ahead), kinds (the events' kinds) }. */
function decode(reply) {
    const out = { ok: false, error: null, turn: null, kinds: [] };
    if (!isObj(reply)) { out.error = 'no reply'; return out; }
    const err = reply.GuidanceEventListError;
    if (err !== undefined && err !== null && err !== 'NO_ERROR' && err !== 0) { out.error = 'error ' + clean(err); return out; }
    const v = Array.isArray(reply.viewContent) ? reply.viewContent[0] : null, evs = isObj(v) && Array.isArray(v.eventsInView) ? v.eventsInView : null;
    if (!evs) { out.error = 'no view'; return out; }
    out.ok = true;
    evs.forEach((e) => {
        const u = unionOf(e);
        out.kinds.push(u ? u.kind : '?');
        if (!out.turn) out.turn = turnOf(e);
    });
    return out;
}

/** The question: one view from the car's position, six events (turns, lanes, keep left / right, destinations), as other apps for this unit ask it;
 *  types: the kinds asked for (0.9.15: TYPES without those the unit refused). */
function request(types) {
    return { viewConfigs: [{
        viewport: { startPoint: { anchorPoint: { standardReferencePoint: 'CCP' }, offsets: [] }, maxElementCount: 6, endPoints: [],
            includedTypes: (types || TYPES).slice() },
        options: [], minimumUpdateIntervalMs: 1000, segmentItemRasterLength: 100,
    }] };
}

/** A reply's first event for the log: its members as they came, every text only as its length (never a street). */
function shapeOf(reply) {
    const v = isObj(reply) && Array.isArray(reply.viewContent) ? reply.viewContent[0] : null, e = isObj(v) && Array.isArray(v.eventsInView) ? v.eventsInView[0] : null;
    try { return JSON.stringify(e === undefined ? null : e, (k, x) => (typeof x === 'string' && k === 'text' ? '<' + x.length + ' chars>' : x)).slice(0, 360); } catch (x) { return '?'; }
}

class Route {
    /**
     * ctx: { signals (the kit's: only .query is used here, for IFACE.METHOD), log }. opts: { now: () => ms, routing: () => bool (a route runs),
     * wanted: () => bool (Neskuchno shows and the setting wants the card), why: () => string (0.9.14: what says the route runs, for the log) }.
     */
    constructor(ctx, opts) {
        const o = opts || {};
        this.signals = ctx.signals;
        this.log = ctx.log;
        this.now = o.now || Date.now;
        this.routing = o.routing || (() => false);
        this.wanted = o.wanted || (() => true);
        this.why = o.why || (() => '');
        this.on = false;              // a route runs
        this.seen = false;            // a turn has been read this route
        this.turn = null;
        this.turnAt = -Infinity;
        this.turnSeenAt = -Infinity;  // 0.9.14: the last reply that had a turn
        this.resetAt = -Infinity;     // when the route began or ended: replies asked before it are dropped
        this.asking = false;
        this.fails = 0;
        this.waitUntil = -Infinity;
        this.counts = { asked: 0, replies: 0, errors: 0 };
        this.lines = 0;
        this.turnLines = 0;
        this.askNo = 0;              // 0.19.1: the question waited for (a late answer to one given up is dropped)
        this.askAt = 0;
        this.shapes = 0;
        this.lastLine = '';
        this.lastKinds = '';
        this.errs = {};
        this.types = TYPES.slice();   // 0.9.15: the kinds of events asked for (those the unit refused left out)
        this.timer = null;
    }

    _note(m) { if (this.lines < LOG_LINES + this.turnLines) { this.lines++; try { this.log.info('route: ' + m); } catch (e) { /* no log */ } } }
    _flag(f) { try { return !!f(); } catch (e) { return false; } }

    start() {
        if (this.timer) return;
        this.timer = setInterval(() => this.tick(), QUERY_MS);
        if (this.timer.unref) this.timer.unref();
    }
    stop() { if (this.timer) clearInterval(this.timer); this.timer = null; }

    /** Once a second: follow the route's start and end, and ask for its turns while it runs and the card is wanted. */
    tick() {
        try {
            const now = this.now(), on = this._flag(this.routing);
            if (on !== this.on) {
                this.on = on; this.seen = false; this.turn = null; this.resetAt = now; this.fails = 0; this.waitUntil = -Infinity; this.turnSeenAt = -Infinity;
                let w = '';
                try { w = on ? String(this.why() || '') : ''; } catch (e) { w = ''; }
                this._note(on ? 'a route runs' + (w ? ' (' + w + ')' : '') + ': asking for its turns while Neskuchno shows' : 'the route ended');
            }
            if (on && this.seen && now - this.turnSeenAt > END_MS) {
                this.seen = false;
                if (this._flag(this.wanted)) this._note('no turn for ' + END_MS / 1000 + ' s: the widgets show their pages until a turn comes');
            }
            if (this.asking && now - this.askAt > HANG_MS) { this.asking = false; this.askNo++; this._failed(new Error('no answer for ' + HANG_MS / 1000 + ' s')); }
            if (!on || this.asking || now < this.waitUntil || !this._flag(this.wanted)) return;
            if (!this.signals || typeof this.signals.query !== 'function') {
                if (!this.errs['no query']) { this.errs['no query'] = 1; this._note('this kit cannot ask the route list (no query): no route card'); }
                return;
            }
            if (!this.types.length) return;         // 0.9.15: the unit refused every kind (said once, in _failed)
            this.asking = true;
            this.counts.asked++;
            const askedAt = now, types = this.types.slice(), no = ++this.askNo, mine = (f) => (x) => { if (no === this.askNo) f(x); };
            this.askAt = now;
            Promise.resolve().then(() => this.signals.query(IFACE, INST, METHOD, request(types), TIMEOUT_MS))
                .then(mine((r) => this._reply(r, askedAt)), mine((e) => this._failed(e)))
                .then(mine(() => { this.asking = false; }), mine(() => { this.asking = false; }));
        } catch (e) {
            this.asking = false;
            this._note('error ' + (e && e.message || e));
        }
    }

    _reply(reply, askedAt) {
        if (askedAt < this.resetAt || !this.on) return;       // asked before the route began or ended
        const now = this.now(), r = decode(reply);
        this.counts.replies++;
        this.fails = 0;
        this.waitUntil = -Infinity;
        const kinds = r.kinds.join(',');
        if (this.shapes < LOG_SHAPES && (this.shapes < 2 || kinds !== this.lastKinds)) {
            this.shapes++;
            this.lastKinds = kinds;
            this._note('reply ' + (r.ok ? 'events [' + kinds + '] first ' + shapeOf(reply) : r.error));
        }
        if (!r.ok) {
            this.turn = null;           // the turn is not known: dashes at once
            if (!this.errs[r.error]) { this.errs[r.error] = 1; this._note('the list says: ' + r.error); }
            return;
        }
        this.turn = r.turn;
        this.turnAt = now;
        if (r.turn) {
            if (!this.seen) this._note('the first turn of this route was read: the widgets show the route card');
            this.seen = true;
            this.turnSeenAt = now;
        }
        const line = r.turn ? r.turn.say + ' (' + r.turn.raw + ')' + (r.turn.road ? ', street <' + Array.from(r.turn.road).length + ' chars>' : '') : 'no turn ahead';
        if (line !== this.lastLine && this.turnLines < LOG_TURNS) { this.lastLine = line; this.turnLines++; this._note('next: ' + line + (r.turn && r.turn.dist ? ' in ' + r.turn.dist + ' ' + r.turn.unit : '')); }
    }

    _failed(e) {
        this.counts.errors++;
        const full = String(e && e.message || e), m = full.slice(0, 160);
        if (!this.errs[m]) { this.errs[m] = 1; this._note('asking failed: ' + m); }
        // 0.9.15: a kind of event the unit does not know: left out of every later question, asked again at once
        const k = UNKNOWN_TYPE.exec(full), kind = k ? k[1] : null;
        if (kind && this.types.indexOf(kind) >= 0) {
            this.types = this.types.filter((t) => t !== kind);
            this.fails = 0;
            this.waitUntil = -Infinity;
            this._note('asking without ' + kind + ': this unit\'s list does not know it; ' + (this.types.length ? 'asking for ' + this.types.join(', ') :
                'nothing left to ask: no route card'));
            return;
        }
        this.fails++;
        this.waitUntil = this.now() + WAIT_MS[Math.min(this.fails, WAIT_MS.length - 1)];
    }

    /** What the model gets: { active (a route runs and its turns have been read), turn (the next one, null while not known now) }, or null. */
    read() {
        if (!this.on) return null;
        const now = this.now(), age = now - this.turnAt;
        return { active: this.seen && now - this.turnSeenAt <= END_MS && this._flag(this.wanted), turn: age >= 0 && age <= STALE_MS ? this.turn : null };
    }

    /** For the health line. */
    status() {
        const r = this.read();
        return 'route ' + (!this.on ? 'none' : (r && r.turn ? r.turn.say + ' ' + (r.turn.dist || '-') + ' ' + (r.turn.unit || '') : 'no turn now') + (this.seen ? '' : ' (none read yet)')) +
            ', asked ' + this.counts.asked + ', replies ' + this.counts.replies + ', failed ' + this.counts.errors +
            (this.types.length < TYPES.length ? ', without ' + TYPES.filter((t) => this.types.indexOf(t) < 0).join(', ') : '');
    }
}

Route.IFACE = IFACE;
Route.INST = INST;
Route.METHOD = METHOD;
Route.STALE_MS = STALE_MS;
Route.END_MS = END_MS;
Route.decode = decode;
Route.turnOf = turnOf;
Route.request = request;
Route.TYPES = TYPES;
module.exports = Route;
