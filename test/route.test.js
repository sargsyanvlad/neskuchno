'use strict';
// 0.9.10, the route card: shared/nsk_route.js (the route's next turn, asked of the car's guidance list) and the model's route card in every look.
const assert = require('assert');
const { test, run } = require('./harness');
const Route = require('../shared/nsk_route');
const M = require('../shared/nsk_model');
const atlas = require('../shared/nsk_atlas');

const ev = (kind, body) => ({ [kind]: body });
const dist = (d, u) => ({ formattedDistance: { distance: d, unit: u } });
const road = (...t) => ({ description: { elements: t.map((x) => ({ text: x })) } });
const reply = (...events) => ({ GuidanceEventListError: 'NO_ERROR', viewContent: [{ eventsInView: events }] });
const T = (e) => Route.turnOf(e);

test('turnOf: a turn, its words, the distance as the car writes it with its unit, the street; enums by name or number; wrapped in maneuver', () => {
    const t = T(ev('intersection', Object.assign({ direction: 'RIGHT' }, dist('350', 'METER'), road('Tverskaya', 'St'))));
    assert.deepStrictEqual([t.kind, t.angle, t.say, t.dist, t.unit, t.metres, t.road], ['turn', 90, 'TURN RIGHT', '350', 'm', 350, 'Tverskaya St']);
    const n = T({ maneuver: ev('intersection', Object.assign({ direction: 2 }, dist(1.2, 1))) });         // LEFT, KM
    assert.deepStrictEqual([n.kind, n.angle, n.say, n.dist, n.unit, n.metres], ['turn', -90, 'TURN LEFT', '1.2', 'km', 1200]);
    assert.deepStrictEqual(['SLIGHT_LEFT', 'HARD_RIGHT', 'STRAIGHT_ON'].map((d) => T(ev('intersection', { direction: d })).angle), [-45, 135, 0]);
    const u = T(ev('intersection', { direction: 'UTURN_LEFT' }));
    assert.deepStrictEqual([u.kind, u.angle, u.say], ['uturn', -180, 'U-TURN']);
    // a direction the catalogue does not name: the dot, never a guessed arrow
    ['NONE', 'SIDEWAYS', 99, null].forEach((d) => assert.strictEqual(T(ev('intersection', { direction: d })).kind, 'follow', String(d)));
});

test('turnOf: roundabouts (the exit, its angle -180..180, the traffic side), forks and exits, keep / move, the destination and a stop, ferries', () => {
    const r = T(ev('roundabout', Object.assign({ exitNumber: 3, exitAngle: 270, driveDirection: 'RIGHT' }, dist('1.2', 'KM'))));
    assert.deepStrictEqual([r.kind, r.angle, r.side, r.exit, r.say], ['roundabout', -90, 'right', 3, 'ROUNDABOUT · EXIT 3']);
    assert.strictEqual(T(ev('roundabout', { exitNumber: 1, exitAngle: 90, driveDirection: 2 })).angle, 90);
    // all the way round: drawn beside the entry, away from the traffic
    assert.strictEqual(T(ev('roundabout', { exitNumber: 4, exitAngle: 180, driveDirection: 'RIGHT' })).angle, -160);
    assert.strictEqual(T(ev('roundabout', { exitNumber: 4, exitAngle: 180, driveDirection: 'LEFT' })).angle, 160);
    const l = T(ev('roundabout', { exitNumber: 255, exitAngle: 45, driveDirection: 'LEFT' }));
    assert.deepStrictEqual([l.side, l.exit, l.say], ['left', null, 'ROUNDABOUT']);
    assert.strictEqual(T(ev('roundabout', { exitNumber: 2 })).kind, 'follow', 'no angle: the dot');
    assert.deepStrictEqual(['FORK_LEFT', 'HIGHWAY_OUT_RIGHT', 'BRANCH_LEFT', 'HIGHWAY_IN_RIGHT'].map((b) => { const x = T(ev('branch', { branchType: b })); return [x.kind, x.angle, x.say]; }),
        [['fork', -30, 'FORK LEFT'], ['fork', 36, 'EXIT RIGHT'], ['fork', -32, 'KEEP LEFT'], ['turn', 0, 'MERGE']]);
    assert.deepStrictEqual([T(ev('alongMainRoad', { mainRoadDirection: 'RIGHT' })).say, T(ev('laneChange', { changeSide: 'LEFT' })).say], ['KEEP RIGHT', 'MOVE LEFT']);
    const f = T(ev('destinationManeuver', dist('150', 'METER')));
    assert.deepStrictEqual([f.kind, f.checkered, f.say], ['flag', true, 'DESTINATION']);
    const s = T(ev('destinationManeuver', { isCheckeredFlag: false, stopOverNumber: 2 }));
    assert.deepStrictEqual([s.kind, s.checkered, s.say], ['flag', false, 'STOP 2']);
    assert.strictEqual(T(ev('vehicleTransportation', { type: 'CAR_TRAIN' })).say, 'CAR TRAIN');
});

test('distances: as the car writes them (comma decimals, fractions, thousands, the unit inside), never a guess', () => {
    const d = (x, u) => { const t = T(ev('intersection', Object.assign({ direction: 'LEFT' }, dist(x, u)))); return [t.dist, t.unit, t.metres === null ? null : Math.round(t.metres)]; };
    assert.deepStrictEqual(d('1,2', 'KM'), ['1,2', 'km', 1200]);
    assert.deepStrictEqual(d('½', 'MILE_US'), ['0.5', 'mi', 805]);
    assert.deepStrictEqual(d('1 500', 'METER'), ['1 500', 'm', 1500]);
    assert.deepStrictEqual(d('350 m', 'METER'), ['350', 'm', 350]);
    assert.deepStrictEqual(d('900', 'FEET'), ['900', 'ft', 274]);
    [['soon', 'METER'], ['350', 'NONE'], ['350', 'PARSEC'], ['123456789', 'METER'], ['', 'KM']].forEach((x) => assert.deepStrictEqual(d(x[0], x[1]), [null, null, null], x.join(' ')));
    const t = T(ev('intersection', { direction: 'LEFT', description: { elements: [{ text: 'a\u0000b\nc' }, { text: 'x'.repeat(90) }] } }));
    assert.strictEqual(t.road.length, 64, 'a street is cut to 64');
    assert.ok(/^a b c x+$/.test(t.road), t.road);
});

test('decode: the first manoeuvre is the next turn (lanes, cameras and other events skipped); errors and odd replies are no turn', () => {
    const r = Route.decode(reply(ev('laneGuiding', {}), ev('speedCamera', dist('100', 'METER')), ev('intersection', Object.assign({ direction: 'RIGHT' }, dist('80', 'METER'))),
        ev('destinationManeuver', {})));
    assert.ok(r.ok);
    assert.deepStrictEqual(r.kinds, ['laneGuiding', 'speedCamera', 'intersection', 'destinationManeuver']);
    assert.strictEqual(r.turn.say, 'TURN RIGHT');
    assert.strictEqual(Route.decode(reply()).turn, null, 'nothing ahead');
    assert.strictEqual(Route.decode(reply(ev('somethingNew', {}))).turn, null, 'an unknown kind without a distance: no turn');
    assert.strictEqual(Route.decode(reply(ev('somethingNew', dist('5', 'KM')))).turn.kind, 'follow', 'with a distance: the dot');
    assert.ok(Route.decode(Object.assign(reply(), { GuidanceEventListError: 0 })).ok);
    assert.deepStrictEqual([Route.decode({ GuidanceEventListError: 'NOT_AVAILABLE', viewContent: [] }).error, Route.decode({}).error, Route.decode(null).error,
        Route.decode('x').error], ['error NOT_AVAILABLE', 'no view', 'no reply', 'no reply']);
    const q = Route.request().viewConfigs[0];
    assert.strictEqual(q.viewport.anchorPoint, undefined);
    assert.deepStrictEqual([q.viewport.startPoint.anchorPoint.standardReferencePoint, q.viewport.maxElementCount, q.minimumUpdateIntervalMs], ['CCP', 6, 1000]);
});

/** A Route on a fake clock with fake signals: x.ask() resolves the open question with a reply (or x.fail()). */
function route(o) {
    const clock = { t: 500000 }, lines = [], asked = [];
    const s = { routing: true, wanted: true };
    let open = null;
    const signals = (o && o.noQuery) ? {} : {
        query: (iface, inst, method, params, ms) => { asked.push([iface, inst, method, params, ms]); return new Promise((res, rej) => { open = { res, rej }; }); },
    };
    const r = new Route({ signals: signals, log: { info: (m) => lines.push(m) } }, { now: () => clock.t, routing: () => s.routing, wanted: () => s.wanted });
    const flush = () => new Promise((res) => setImmediate(res));
    return {
        r, clock, lines, asked, s,
        tick: async (dt) => { clock.t += dt || 1000; r.tick(); await flush(); },
        ask: async (x) => { const o2 = open; open = null; o2.res(x); await flush(); await flush(); },
        fail: async (e) => { const o2 = open; open = null; o2.rej(e || new Error('timeout')); await flush(); await flush(); },
    };
}

test('Route: asks only while a route runs and the card is wanted, one question at a time, the one question', async () => {
    const x = route();
    x.s.routing = false;
    await x.tick();
    assert.strictEqual(x.asked.length, 0);
    assert.strictEqual(x.r.read(), null, 'no route: nothing');
    x.s.routing = true; x.s.wanted = false;
    await x.tick();
    assert.strictEqual(x.asked.length, 0, 'not wanted (Neskuchno hidden, the setting off)');
    x.s.wanted = true;
    await x.tick();
    assert.strictEqual(x.asked.length, 1);
    assert.deepStrictEqual(x.asked[0].slice(0, 3), ['de.bmw.infotainment.navigation.guiding.GuidanceEventList', 'Main_Instance', 'queryContent']);
    assert.deepStrictEqual(x.asked[0][3], Route.request());
    assert.ok(x.asked[0][4] < 1000, 'answered within the second');
    await x.tick(); await x.tick();
    assert.strictEqual(x.asked.length, 1, 'no second question while one is open');
    assert.deepStrictEqual(x.r.read(), { active: false, turn: null }, 'no turn read yet: the widget stays as it is');
    await x.ask(reply(ev('intersection', Object.assign({ direction: 'RIGHT' }, dist('350', 'METER')))));
    assert.strictEqual(x.r.read().active, true);
    assert.strictEqual(x.r.read().turn.say, 'TURN RIGHT');
    await x.tick();
    assert.strictEqual(x.asked.length, 2, 'the next second, the next question');
    assert.ok(/route TURN RIGHT 350 m, asked 2, replies 1, failed 0/.test(x.r.status()), x.r.status());
});

test('Route: a turn counts for 3 s, then dashes (never a last turn); an error reply is no turn at once; the card stays for the route', async () => {
    const x = route();
    await x.tick();
    await x.ask(reply(ev('intersection', { direction: 'LEFT' })));
    x.clock.t += Route.STALE_MS;
    assert.strictEqual(x.r.read().turn.say, 'TURN LEFT');
    x.clock.t += 1;
    assert.deepStrictEqual(x.r.read(), { active: true, turn: null });
    await x.tick();
    await x.ask(reply(ev('intersection', { direction: 'LEFT' })));
    assert.ok(x.r.read().turn);
    await x.tick();
    await x.ask({ GuidanceEventListError: 'NOT_AVAILABLE' });
    assert.deepStrictEqual(x.r.read(), { active: true, turn: null });
    await x.tick();
    await x.ask({ GuidanceEventListError: 'NOT_AVAILABLE' });
    assert.strictEqual(x.lines.filter((l) => /the list says: error NOT_AVAILABLE/.test(l)).length, 1, 'an error logged once');
});

test('Route: the route ends: nothing; a reply asked before it ended (or began) is dropped; a new route starts unseen', async () => {
    const x = route();
    await x.tick();
    x.s.routing = false;
    await x.tick();
    await x.ask(reply(ev('intersection', { direction: 'RIGHT' })));
    assert.strictEqual(x.r.read(), null);
    x.s.routing = true;
    await x.tick();
    assert.deepStrictEqual(x.r.read(), { active: false, turn: null }, 'the old reply did not count');
    assert.ok(x.lines.some((l) => /route ended/.test(l)) && x.lines.filter((l) => /a route runs/.test(l)).length === 2);
});

test('Route: failures wait longer (2 s, 5 s ... 30 s), a reply resets it; a kit without query() is said once, never thrown', async () => {
    const x = route();
    await x.tick();
    await x.fail(new Error('timeout'));
    await x.tick(1000);
    assert.strictEqual(x.asked.length, 2, 'after one failure: at once');
    await x.fail(new Error('timeout'));
    await x.tick(1000);
    assert.strictEqual(x.asked.length, 2, 'after two: 2 s');
    await x.tick(1000);
    assert.strictEqual(x.asked.length, 3);
    await x.fail(new Error('timeout'));
    await x.tick(4000);
    assert.strictEqual(x.asked.length, 3, 'after three: 5 s');
    await x.tick(1000);
    assert.strictEqual(x.asked.length, 4);
    await x.ask(reply());
    await x.tick(1000);
    assert.strictEqual(x.asked.length, 5, 'a reply: once a second again');
    assert.strictEqual(x.lines.filter((l) => /asking failed: timeout/.test(l)).length, 1);
    const y = route({ noQuery: true });
    await y.tick(); await y.tick();
    assert.strictEqual(y.lines.filter((l) => /no query/.test(l)).length, 1);
    assert.deepStrictEqual(y.r.read(), { active: false, turn: null });
});

test('Route: the log has what to do and the replies\' shape, never a street (its length only)', async () => {
    const x = route();
    await x.tick();
    await x.ask(reply(ev('intersection', Object.assign({ direction: 'RIGHT' }, dist('350', 'METER'), road('Secret Lane 5')))));
    const all = x.lines.join('\n');
    assert.ok(!/Secret/.test(all), all);
    assert.ok(/next: TURN RIGHT \(intersection RIGHT\), street <13 chars> in 350 m/.test(all), all);
    assert.ok(/reply events \[intersection\] first \{"intersection":\{"direction":"RIGHT".*"text":"<13 chars>"/.test(all), all);
    assert.ok(x.lines.every((l) => /^route: /.test(l)));
});

test('Route (0.9.15): a kind of event the unit refuses (this car: INCLUDE_ALONG_MAIN_ROAD) is left out and asked again at once; the card comes', async () => {
    const x = route();
    const refuse = (k, i) => new Error('viewConfigs: [0]: viewport: includedTypes: [' + i + ']: Enum \'' + k + '\' not found');
    const types = (n) => x.asked[n][3].viewConfigs[0].viewport.includedTypes;
    await x.tick();
    assert.deepStrictEqual(types(0), Route.TYPES.slice(), 'the first question asks for every kind');
    await x.fail(refuse('INCLUDE_ALONG_MAIN_ROAD', 2));           // the error on the owner's photos of the Log view, Dec 8 2026
    await x.tick(1000);
    assert.strictEqual(x.asked.length, 2, 'asked again at once, no wait');
    assert.deepStrictEqual(types(1), ['INCLUDE_ACTIVE_MANEUVERS', 'INCLUDE_LANE_GUIDINGS', 'INCLUDE_DESTINATIONS']);
    assert.ok(x.lines.some((l) => /^route: asking without INCLUDE_ALONG_MAIN_ROAD: this unit's list does not know it; asking for INCLUDE_ACTIVE_MANEUVERS, INCLUDE_LANE_GUIDINGS, INCLUDE_DESTINATIONS$/.test(l)), x.lines.join('\n'));
    // a second kind it lacks: left out too, still no wait
    await x.fail(refuse('INCLUDE_DESTINATIONS', 2));
    await x.tick(1000);
    assert.deepStrictEqual(types(2), ['INCLUDE_ACTIVE_MANEUVERS', 'INCLUDE_LANE_GUIDINGS']);
    await x.ask(reply(ev('intersection', Object.assign({ direction: 'LEFT' }, dist('300', 'METER')))));
    assert.deepStrictEqual([x.r.read().active, x.r.read().turn.say], [true, 'TURN LEFT'], 'the card comes');
    await x.tick(1000);
    assert.deepStrictEqual(types(3), ['INCLUDE_ACTIVE_MANEUVERS', 'INCLUDE_LANE_GUIDINGS'], 'every later question without them');
    assert.ok(/failed 2, without INCLUDE_ALONG_MAIN_ROAD, INCLUDE_DESTINATIONS$/.test(x.r.status()), x.r.status());
    // the same refusal again (a kind already left out) is an ordinary failure, and failures wait as before
    await x.fail(refuse('INCLUDE_ALONG_MAIN_ROAD', 2));
    await x.tick(1000);
    assert.strictEqual(x.asked.length, 5, 'one failure: at once');
    await x.fail(new Error('timeout'));
    await x.tick(1000);
    assert.strictEqual(x.asked.length, 5, 'two in a row: 2 s');
    await x.tick(1000);
    assert.strictEqual(x.asked.length, 6);
    // a unit that knows none of them: said once, then nothing is asked
    const y = route();
    for (let i = 0; i < Route.TYPES.length; i++) { await y.tick(1000); await y.fail(refuse(y.asked[i][3].viewConfigs[0].viewport.includedTypes[0], 0)); }
    await y.tick(1000); await y.tick(1000);
    assert.strictEqual(y.asked.length, Route.TYPES.length, 'nothing left: no more questions');
    assert.ok(y.lines.some((l) => /nothing left to ask: no route card$/.test(l)));
    assert.deepStrictEqual(Route.request().viewConfigs[0].viewport.includedTypes, Route.TYPES.slice(), 'the default question is unchanged');
});

test('Route (0.9.14): no turn for 15 s and the card goes (a route no flag ended); a turn again brings it back; the start says what said so', async () => {
    const x = route();
    x.r.why = () => 'provider CAR_PLAY';
    x.s.routing = false;
    await x.tick();
    x.s.routing = true;
    await x.tick();
    assert.ok(x.lines.some((l) => /^route: a route runs \(provider CAR_PLAY\): asking/.test(l)), x.lines.join('\n'));
    await x.ask(reply(ev('intersection', { direction: 'LEFT' })));
    assert.strictEqual(x.r.read().active, true);
    for (let i = 0; i < 15; i++) { await x.tick(); await x.ask(reply()); }
    assert.strictEqual(x.r.read().active, true, '15 s without a turn: still the card (dashes)');
    await x.tick(); await x.ask(reply());
    assert.deepStrictEqual(x.r.read(), { active: false, turn: null }, 'over 15 s: the widgets\' pages');
    assert.strictEqual(x.lines.filter((l) => /^route: no turn for 15 s/.test(l)).length, 1);
    await x.tick();
    await x.ask(reply(ev('intersection', { direction: 'RIGHT' })));
    assert.strictEqual(x.r.read().active, true, 'a turn again');
    assert.strictEqual(x.lines.filter((l) => /the first turn of this route was read/.test(l)).length, 2);
    // hidden (not wanted) for long: no line about turns
    x.s.wanted = false;
    for (let i = 0; i < 20; i++) await x.tick();
    assert.strictEqual(x.lines.filter((l) => /^route: no turn for/.test(l)).length, 1);
    assert.strictEqual(x.r.read().active, false);
});

test('turnOf (0.19.1): a roundabout whose angle is null, empty or missing is the dot, not an arrow straight on', () => {
    [null, undefined, '', 'x'].forEach((a) => assert.strictEqual(T(ev('roundabout', Object.assign({ exitNumber: 2, exitAngle: a }, dist('80', 'METER')))).kind, 'follow', String(a)));
    assert.strictEqual(T(ev('roundabout', Object.assign({ exitNumber: 2, exitAngle: 0 }, dist('80', 'METER')))).kind, 'roundabout');
});

test('Route (0.19.1): a question never answered is given up after 10 s and asked again; its late answer is dropped', async () => {
    const x = route();
    await x.tick();
    assert.strictEqual(x.asked.length, 1);
    for (let i = 0; i < 10; i++) await x.tick();
    assert.strictEqual(x.asked.length, 1, 'waited for');
    await x.tick();
    assert.ok(x.lines.some((l) => /asking failed: no answer for 10 s/.test(l)), x.lines.join('\n'));
    assert.strictEqual(x.asked.length, 2, 'asked again (a first failure waits no longer)');
    await x.ask(reply(ev('intersection', Object.assign({ direction: 'LEFT' }, dist('80', 'METER')))));
    assert.strictEqual(x.r.read().turn.say, 'TURN LEFT');
    assert.ok(!x.r.asking);
});

test('Route (0.19.1): the turns\' log lines have a limit of their own: a route\'s start and end are logged on a long day too', async () => {
    const x = route();
    for (let i = 0; i < 300; i++) {
        await x.tick();
        await x.ask(reply(ev('intersection', Object.assign({ direction: i % 2 ? 'LEFT' : 'RIGHT' }, dist('80', 'METER')))));
    }
    assert.strictEqual(x.lines.filter((l) => /next: /.test(l)).length, 200);
    x.s.routing = false; await x.tick();
    x.s.routing = true; await x.tick();
    assert.ok(/a route runs/.test(x.lines[x.lines.length - 1]) && /the route ended/.test(x.lines[x.lines.length - 2]), x.lines.slice(-3).join('\n'));
});

test('the route flags (0.9.14): the guidance\'s provider by name or number; a route runs by CarPlay\'s flag, BMW\'s guidance, or the provider until the flag has said yes', () => {
    const d = require('../shared/nsk_signals').decode;
    assert.deepStrictEqual([0, 1, 2, 4, 'CAR_PLAY', 'android_auto', { guidingProvider: 1 }, 5, 1.5, 'X', null, undefined].map(d.providerOf),
        ['NONE', 'CAR_PLAY', 'ANDROID_AUTO', 'OTHER', 'CAR_PLAY', 'ANDROID_AUTO', 'CAR_PLAY', null, null, null, null, null]);
    assert.deepStrictEqual([
        d.routeOf('yes', 'no', 'NONE', true), d.routeOf('no', 'yes', null, false), d.routeOf('no', 'no', 'CAR_PLAY', false), d.routeOf(null, null, 'ANDROID_AUTO', false),
        d.routeOf('no', 'no', 'CAR_PLAY', true), d.routeOf('no', 'no', 'ANDROID_AUTO', true), d.routeOf('no', 'no', 'NONE', false), d.routeOf(null, null, 'none', false), d.routeOf(null, null, null, false),
    ], ['CarPlay', 'BMW', 'provider CAR_PLAY', 'provider ANDROID_AUTO', null, 'provider ANDROID_AUTO', null, null, null]);
});

// --- the model's route card -------------------------------------------------------------------------------------------------------
const CAR = { rpm: 2100, speed: 62, coolant: 91, oil: 98, stage: 'D', gear: 4, program: 'D', driveMode: 4, dayNight: 1, range: 412, tripKm: 37, tripMin: 44 };
const TURN = T(ev('intersection', Object.assign({ direction: 'RIGHT' }, dist('350', 'METER'), road('Tverskaya St'))));
const mk = (mode, cfg) => new M.NskModel(atlas.meta, Object.assign({ modeSource: 'manual', manualMode: mode }, cfg || {}));
const run80 = (m, car) => { for (let i = 0; i < 80; i++) m.step(33, car); return m; };
const withRoute = (r) => Object.assign({}, CAR, { route: r });
const GROUP = { ID8: 'info', M: 'm', ID8M: 'id8m', CURVE: 'curve', AMBER: 'amber', HORIZON: 'hz', POKER: 'pk', WHITE: 'wd' };
const LOOKS = Object.keys(GROUP);
// what each look's card says for TURN: the words, the distance (M's in the speed's squared numerals, with its unit where the look has no key for
// it), the unit (in the look's numerals' set where it has every letter: AMBER's and POKER's Montserrat, CURVE's, HORIZON's and WHITE's light set), the street
const UNIT_SET = { amber: M.mt, pk: M.mt, curve: M.lt, hz: M.lt, wd: M.lt };
const want = (g) => {
    const k = M.ROUTE_KEYS[g], f = UNIT_SET[g] || ((x) => x), u = /[ -~]/.test(f('m')) ? 'm' : f('m');
    return ['TURN RIGHT', k[2] ? '350' : (g === 'm' ? M.sq('350') : '350') + ' m', k[2] ? u : null, 'Tverskaya St'];
};
const say = (m, k) => k.map((x) => (x ? m.info()[x].text : null));
// 0.17.3: HORIZON's trip card in the route card's keys while no route runs (TRIP and its time, the trip's length, km, the average speed; the average consumption until 0.22.0; 0.17.2: the range)
const TRIP_CARD = (car) => {
    const n = (v, f) => (v === null || v === undefined ? '\u2014' : f(v));
    return ['TRIP  \u00b7  ' + n(car.tripMin, (v) => Math.floor(v / 60) + ':' + ('0' + Math.round(v % 60)).slice(-2)) + ' h', n(car.tripKm, (v) => String(Math.round(v))), M.lt('km'),
        '\u00d8 ' + n(car.avgSpeed, (v) => String(Math.round(v))) + ' km/h'];
};
const noCard = (mode, k) => (mode === 'HORIZON' ? TRIP_CARD(CAR) : k.map((x) => (x ? '' : null)));

test('model (0.17.0): in every look the route card shows in its own place while the widget keeps its page (AMBER since 0.12.2): the words, the distance and its unit, the street, the arrow and the bar; the page\'s text as without a route', () => {
    LOOKS.forEach((mode) => {
        const m = run80(mk(mode), withRoute({ active: true, turn: TURN })), bare = run80(mk(mode), withRoute(null));
        const g = GROUP[mode], k = M.ROUTE_KEYS[g], inf = m.info(), inf0 = bare.info();
        assert.strictEqual(m._page(m.to.key), M.PAGES[g][0], mode + ': the card is no page');
        assert.ok(m._routeCard(m.to.key), mode);
        assert.deepStrictEqual(say(m, k), want(g), mode);
        const u = m.uniforms('route');
        assert.strictEqual(u.u_ra[3], 1, mode + ': the arrow');
        assert.deepStrictEqual(u.u_rk, [1, 1.571, 0, 1], mode);
        assert.strictEqual(u.u_rb[3], 0.35, mode + ': 350 m of the last kilometre');
        assert.ok(m.rect('route')[2] > 100 && m.rect('route')[3] > 60, mode + ' ' + m.rect('route'));
        const changed = Object.keys(inf).filter((key) => k.indexOf(key) < 0 && inf[key].text !== inf0[key].text);
        assert.deepStrictEqual(changed, [], mode + ': the page under the card is the page without a route');
        assert.deepStrictEqual(say(bare, k), noCard(mode, k), mode + ': the card\'s keys are empty without a route (HORIZON: its trip card, 0.17.3)');
        assert.ok(Object.keys(inf).every((key) => !inf[key].text || Array.from(inf[key].text).length <= (M.KEY_MAX[key] || 99)), mode + ': every text within its key');
    });
});

test('model (0.17.3): HORIZON\'s trip card on the left while no route runs (0.17.2\'s range card went: BMW\'s strip shows the range), in the route card\'s keys and places: TRIP and its time, the trip\'s length, km, the average speed (0.23.0: the average consumption is on the consumption\'s page), a road for the arrow, no bar; dashes without data; none with the info block off; the turn over it during a route; no other look has one', () => {
    const car = Object.assign({}, CAR, { tripKm: 284.4, tripMin: 197, avgSpeed: 86.2, cons: 9.84, range: 412, fuel: 54 });
    const m = run80(mk('HORIZON'), car);
    const k = M.ROUTE_KEYS.hz, u = m.uniforms('route'), at = M.HZ_RC;
    assert.deepStrictEqual(say(m, k), ['TRIP  \u00b7  3:17 h', '284', M.lt('km'), '\u00d8 86 km/h']);
    assert.deepStrictEqual([u.u_ra, u.u_rk, u.u_rb[2]], [at.arrow.concat([1]), [7, 0, 0, 1], 0], 'a road, no bar');
    assert.ok(m.rect('route')[2] > 80 && m.rect('route')[2] < 160, 'the route layer round the road alone ' + m.rect('route'));
    const n = run80(mk('HORIZON'), Object.assign({}, CAR, { tripKm: null, tripMin: null, avgSpeed: null, cons: null }));
    assert.deepStrictEqual(say(n, k), ['TRIP  \u00b7  \u2014 h', '\u2014', M.lt('km'), '\u00d8 \u2014 km/h'], 'no data: dashes');
    const off = run80(mk('HORIZON', { info: false }), car);
    assert.deepStrictEqual([off.rect('route'), off.info().lbl0.text], [[0, 0, 1, 1], ''], 'the info block off: none');
    const r = run80(mk('HORIZON'), Object.assign({}, car, { route: { active: true, turn: TURN } }));
    assert.deepStrictEqual([say(r, k), r.uniforms('route').u_rk[0], r.uniforms('route').u_rb[2]], [want('hz'), 1, at.bar[2]], 'a route: the turn and its bar in its place');
    assert.deepStrictEqual(M.PAGES.hz, ['media', 'cons', 'tyres'], 'the widget on the right: now playing, the consumption now (0.23.0), the tyres');
    LOOKS.filter((x) => x !== 'HORIZON').forEach((mode) => {
        const o = run80(mk(mode), car);
        assert.ok(!o._hzTripCard() && o.uniforms('route').u_ra[3] === 0 && o.uniforms('route').u_rk === undefined, mode + ': no trip card');
    });
});

test('model: no card without a route, before its first turn, with the setting or the info block off, or without text layers; a stale turn: dashes, no arrow', () => {
    const page = (mode, r, cfg, noText) => { const m = mk(mode, cfg); if (noText) m.textLayers = false; run80(m, withRoute(r)); return m; };
    assert.strictEqual(page('M', null)._page('m'), 'trip');
    assert.ok(!page('M', null)._routeCard('m'));
    assert.deepStrictEqual(page('M', null).rect('route'), [0, 0, 1, 1]);
    assert.deepStrictEqual(page('M', null).uniforms('route').u_t, [0, 0, 0, 0], 'a hidden layer sends nothing that changes');
    assert.ok(!page('M', { active: false, turn: null })._routeCard('m'));
    const off = page('M', { active: true, turn: TURN }, { route: false });
    assert.ok(!off._routeCard('m'));
    assert.deepStrictEqual(off.rect('route'), [0, 0, 1, 1]);
    assert.deepStrictEqual(say(off, M.ROUTE_KEYS.m), ['', '', null, ''], 'the setting off: nothing in the card\'s keys');
    assert.strictEqual(page('M', { active: true, turn: TURN }, { info: false })._page('m'), null);
    assert.deepStrictEqual(page('M', { active: true, turn: TURN }, { info: false }).rect('route'), [0, 0, 1, 1]);
    assert.strictEqual(page('ID8', { active: true, turn: TURN }, null, true)._page('m'), null, 'no text layers: M, no card');
    assert.ok(!page('ID8', { active: true, turn: TURN }, null, true)._routeCard('m'));
    const s = page('ID8', { active: true, turn: null });
    assert.deepStrictEqual(say(s, M.ROUTE_KEYS.info), ['ROUTE', '—', '', '']);
    assert.strictEqual(s.uniforms('route').u_ra[3], 0, 'no arrow for a turn not known now');
    assert.strictEqual(s.uniforms('route').u_rb[3], 0);
    // the BC button off in the settings: the card still comes (it needs no button), the widget shows its first page and cannot be turned
    const b = page('ID8M', { active: true, turn: TURN }, { bcButton: false });
    assert.ok(b._routeCard('id8m'));
    assert.deepStrictEqual(say(b, M.ROUTE_KEYS.id8m), want('id8m'));
    assert.strictEqual(b.nextPage(), null);
});

test('model (0.17.0): BC turns every look\'s widget through its own pages under the card, which stays in its place (no dot of its own, never saved); a route does not turn the page nor show the dots; the route over, the page stays', () => {
    LOOKS.forEach((mode) => {
        const g = GROUP[mode], k = M.ROUTE_KEYS[g], P = M.PAGES[g];
        const m = run80(mk(mode), withRoute(null));
        assert.ok(m.pageAge > 1000, mode);
        m.step(33, withRoute({ active: true, turn: TURN }));
        assert.ok(m.pageAge > 1000, mode + ': a route shows no dots');
        const at = () => m.slots().filter((sl) => k.indexOf(sl.key) >= 0).map((sl) => [sl.key, sl.x, sl.y, sl.w, sl.h]);
        const place = at(), arrow = m.uniforms('route').u_ra.slice(0, 3), bar = m.uniforms('route').u_rb.slice(0, 3);
        assert.deepStrictEqual(m._dotsOf(g), { n: P.length, k: 0 }, mode + ': no dot for the card');
        const seen = [];
        for (let j = 0; j <= P.length; j++) {
            const pg = m._page(m.to.key);
            seen.push(pg);
            assert.deepStrictEqual(say(m, k), want(g), mode + ' ' + pg);
            assert.deepStrictEqual(at(), place, mode + ' ' + pg + ': the card in the same place');
            assert.deepStrictEqual(m.uniforms('route').u_ra, arrow.concat([1]), mode + ' ' + pg + ': the arrow too');
            assert.deepStrictEqual(m.uniforms('route').u_rb.slice(0, 3), bar, mode + ' ' + pg + ': and the bar');
            if (g === 'amber') assert.ok(place.every((p) => p[2] < 300 && p[1] > 700 && p[1] + p[3] < 1250), mode + ': in the middle over the road ' + JSON.stringify(place));
            const r = m.nextPage();
            assert.deepStrictEqual(r, { group: g, index: (j + 1) % P.length, n: P.length, name: P[(j + 1) % P.length] }, mode);
            m.step(33, withRoute({ active: true, turn: TURN }));
        }
        assert.deepStrictEqual(seen, P.concat([P[0]]), mode + ': the pages as without a route');
        assert.strictEqual(m.pagesText().indexOf('route'), -1, mode + ': the card is never saved');
        m.nextPage();
        m.step(33, withRoute(null));
        assert.deepStrictEqual(say(m, k), noCard(mode, k), mode + ': the route over, no card (HORIZON: its trip card again)');
        const ua = m.uniforms('route').u_ua, r = m.rect('route');      // 0.23.0: on the consumption's page its bar, the layer round it alone
        if (mode !== 'HORIZON' && P[2 % P.length] === 'cons' && mode !== 'M') assert.ok(ua[2] > 100 && r[2] < ua[2] + 16 && r[3] < 30 && m.uniforms('route').u_ra[3] === 0, mode + ' ' + r);
        else if (mode !== 'HORIZON') assert.deepStrictEqual(r, [0, 0, 1, 1], mode);
        else assert.deepStrictEqual(m.uniforms('route').u_rk, [7, 0, 0, 1], mode + ': the pump for the arrow');
        assert.strictEqual(m._page(m.to.key), P[2 % P.length], mode + ': the page stays');
    });
});

test('routeDraw: what the arrow layer gets for each kind (the angle in radians, a flag\'s checkers, the traffic side)', () => {
    assert.deepStrictEqual(M.routeDraw(null), [0, 0, 0, 1]);
    assert.deepStrictEqual(M.routeDraw(T(ev('roundabout', { exitNumber: 3, exitAngle: 270, driveDirection: 'LEFT' }))), [3, -1.571, 0, -1]);
    assert.deepStrictEqual(M.routeDraw(T(ev('branch', { branchType: 'FORK_LEFT' }))), [4, -0.524, 0.524, 1]);
    assert.deepStrictEqual(M.routeDraw(T(ev('destinationManeuver', { isCheckeredFlag: false }))), [5, 0, 0, 1]);
    assert.deepStrictEqual(M.routeDraw(T(ev('destinationManeuver', {}))), [5, 0, 1, 1]);
    assert.deepStrictEqual(M.routeDraw(T(ev('intersection', { direction: 'UTURN_RIGHT' }))), [2, 3.142, 0, 1]);
    assert.deepStrictEqual(M.routeDraw(T(ev('vehicleTransportation', {}))), [6, 0, 0, 1]);
});

run('route.test.js').then((n) => process.exit(n ? 1 : 0));
