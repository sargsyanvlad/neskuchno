'use strict';
/**
 * nsk_engine.js - Neskuchno: draws the Neskuchno instrument cluster on the 1920x720 "panel" target through cluster-render.
 *
 * What it does: while SHOWN, six effect layers (shared/nsk_shaders.js, built from shaders/*.glsl) and two small R8 assets
 * (the glyph atlas and a grain tile, shared/nsk_atlas.js) are on the panel; every 33 ms the model (shared/nsk_model.js)
 * turns the car's signals (shared/nsk_signals.js, read-only) into uniforms and only the changed ones are sent. Since 0.3.0
 * also the info block (range, tyres, now playing / trip): a seventh effect layer for its plates and cluster-render text
 * layers for its words, drawn from one font (shared/nsk_textfont.js), only to a service whose hello has `text` 1.
 *
 * What it never does: write to the car (no CAN / diagnostic / SOME/IP method or setter; reads only), show a made-up
 * warning, hide or mimic a factory warning, paint the bottom telltale strip (y >= 652) or, since 0.23.1, where BMW's cluster has its
 * lamps (shared/visible.js lampAt) and, while the car lists one, its messages (shared/nsk_messages.js), or draw anything on its own after
 * a boot unless the user asked for it: the state at every start is OFF until the user presses Show, or (0.17.0, the setting
 * autoShow, off by default, the owner: "make it possible to turn the cluster on not every time but permanently") until the
 * car is ready (see _autoTick: the same vehicle state Show needs, held 3 s; cluster-render not up yet is tried again a few
 * times; any other fail-safe within a minute of an automatic Show, or a Show the app did not live through, turns the setting
 * off for later starts; the user's Hide holds it off until the car is switched off and on or Show is pressed).
 *
 * Fail-safe (docs/SAFETY.md maps every line of this to a rule):
 *   - state 'off' | 'connecting' | 'on' | 'failed'. In 'failed' nothing is drawn and nothing retries; only the user's Show
 *     (a new connection, a new hello check) leaves it.
 *   - failSafe(reason) drops every layer and asset, closes the socket (the client's auto-reconnect and layer replay are
 *     stopped: close() sets it closed) and stays off. It is called on: a refused op, a layer 'error', the hello not offering
 *     what we need, the connection lost, the panel target disabled, VehicleState (the car switching off / drive readiness
 *     ending), no answer from cluster-render within 5 s, any exception in the tick, and the engine's own stop(); 0.17.1: the
 *     KOMBI's display going away under our layers (the panel target `unavailable` after it was up on this connection: the KOMBI
 *     restarting, which a shader too heavy for it causes; cluster-render maps the same layers again when it is back) and
 *     cluster-render's quarantine (its loss guard keeping this app off the display); either also turns the automatic Show off.
 *   - the render-side deadman: u_a (alpha of every layer) is animated by the renderer from 1 to 0 over 0.8 s after 4.2 s and
 *     re-armed every 2.5 s while this process is alive; a hung or killed process leaves the cluster to fade back to BMW's
 *     own within ~5 s even if the socket stays open. If the service refuses the animation the engine runs without it
 *     (status says so) and tells the log; it is a setting ("deadman") and unverified on a car.
 *   - a signal that is missing or stale is shown as dashes / a dim, empty track (nsk_model.js); the engine holds no last values.
 *   - the speed numeral is the car's value rounded to a whole km/h (nsk_model.js).
 *
 * Plain Node 8 (the car's 8.16.2): no optional chaining, no ??, no object spread.
 */
const { ClusterRender, DEFAULT_PATH } = require('./cluster_render_client.js');
const VehicleState = require('./vehicle_state');
const Signals = require('./nsk_signals');
const { NskModel } = require('./nsk_model');
const shaders = require('./nsk_shaders');
const atlas = require('./nsk_atlas');
const textfont = require('./nsk_textfont');
const textfontM = require('./nsk_textfont_m');      // 0.6.0: the M look's squared numerals and words
const { Fitter } = require('./nsk_fit');              // 0.19.1: titles and streets made to fit their text layers
const BcButton = require('./nsk_bc');                // 0.9.4: the BC button's presses turn the widgets' pages
const { MapWindow } = require('./nsk_map');           // 0.19.0: the phone's map in HORIZON's window (setting mapWindow, off by default)
const { BmwMessages } = require('./nsk_messages');      // 0.23.1: when BMW's own messages need their place
const Route = require('./nsk_route');                // 0.9.10: the route's next turn (the one question the owner allowed), for the widgets' route card

const TICK_MS = 33;
const CONNECT_TIMEOUT_MS = 5000;
// 0.17.0, the automatic Show (setting autoShow, off by default): looked at once a second; the car ready (a vehicle state that lets a layer be
// made) this long first; cluster-render not answering (not up yet after a boot) tried again this often, this many times a drive; an automatic
// Show that falls into a fail-safe within this long of its layers coming up (other than the car switching off) turns the setting off
const AUTO_TICK_MS = 1000;
const AUTO_SETTLE_MS = 3000;
const AUTO_RETRY_MS = 10000;
const AUTO_TRIES = 6;
const AUTO_GUARD_MS = 60000;
const CONNECT_FAIL = /^(cluster-render did not answer|could not connect|the connection to cluster-render was lost)/;
// 0.17.1: the KOMBI's display service going away under our layers. cluster-render's target event `unavailable` (a G21's cluster app saw it on
// the car two seconds after a heavy shader reached the KOMBI; cluster-render's README: layers too heavy for the KOMBI make it restart 1-3 s
// after they reach it, it comes back 8-60 s later and the same layers are mapped again). Every layer goes at once (the fail-safe closes the
// connection, so nothing of ours is mapped again), and the automatic Show turns off, unless the car switches off within AUTO_LOST_GRACE_MS
// (the KOMBI goes dark with the car). cluster-render's own loss guard keeps an app that made it restart twice in 10 min off the display until
// the next ignition cycle: a `quarantine` event in place of the hello, the same.
const AUTO_LOST_GRACE_MS = 10000;
const KOMBI_LOST = /^(the KOMBI's display went away|cluster-render keeps Neskuchno off the display)/;
const DEADMAN_KEYS = '0:1 4200:1 5000:0';
const DEADMAN_SCALE = '0:1,1,1 4200:1,1,1 5000:0,0,0';     // the text layers' deadman: they shrink away (their u_color is the client's)
const DEADMAN_REARM_MS = 2500;
// giving way to BMW's own pop-ups (0.3.0): the slot table is asked for this often, a pop-up slot that shows content makes every layer of
// ours transparent (the slot stays ours, nothing is dropped), and they come back this long after it went. 0x201 and 0x202 are the
// cluster's pop-up slots (cluster-render.conf; the media and list pop-ups, as other apps for this unit saw on cars).
const STATUS_MS = 500;
// 0.19.1: this many status requests in a row without a reply (15 s; a service that has answered on this connection): it does not read us any
// more, though the socket is open. Counted in requests, so a stall of this process is none
const STATUS_LOST = 30;
const newTicks = () => ({ n: 0, gapMax: 0, over50: 0, over100: 0, workMax: 0 });       // 0.16.2: the frames' pace for the smoothness line
const HEALTH_MS = 60000;           // 0.6.0: a health line in the log every minute while showing (shared/nsk_logbook.js)
const POPUP_HOLD_MS = 1500;
const POPUP_SLOTS = ['201', '202'];
// 0.9.0: BMW's assisted driving view (slot 0x111, content 0x01000360: the lanes, the steering wheel, the cruise control's distance and set
// speed; the HMI maps it while the cruise control or the Driving Assistant is on, unless the car's settings say otherwise). The panel is drawn
// over it, so while it shows the layers give way as they do to a pop-up (setting assistView). Whether the KOMBI keeps it mapped under the panel
// is not known: its row is logged as it changes.
const ASSIST_SLOTS = ['111'];
// 0.9.7: the KOMBI's shown slots are logged as their set changes (60 lines a Show at most), to find which slot BMW's turn box (the
// direction list during a CarPlay or BMW route) takes on this car; nothing gives way to it yet. With them the panel target's
// guide_disabled as cluster-render sends it ('-': not sent), whether the service holds BMW's turn box back.
const SLOT_LOGS = 60;
// 0.9.8: on the car (Dec 7 2026) BMW's CarPlay turn box showed on the factory cluster and not over the panel. cluster-render's README
// says the box is content 0x01000310 in slot 0x105 or 0x103; its row is logged as it changes whatever its map state (a box the KOMBI took
// off screen under the panel is not in `KOMBI slots shown`), 40 lines a Show at most, and the health line has it.
const TURN_SLOTS = ['103', '105'];
const TURN_CONTENT = /\b0x0*1000310\b/i;
const TURN_LOGS = 40;
// 0.18.1: cluster-render 0.9.0's loss guard (its README, PROTOCOL.md; src/loss_guard.cpp status_text: facts only) puts lines `loss guard: <app>:
// N strike(s) of 2, ...`, `loss guard: <app> quarantined until the next ignition cycle: ...` and `loss guard: the apps let back one at a time ...`
// in the status text this engine reads twice a second: logged as their set changes (another app's strike, a KOMBI loss), 20 lines a Show at most.
const GUARD_LOGS = 20;
const GUARD_LINE = /^loss guard: /;
const LAYERS = [                       // draw order = z
    { name: 'bg', shader: 'bg', samplers: { u_grain: 'grain' } },        // (the ribbons dial_l and dial_r came next until 0.9.6: no look drew them after SPORT went)
    { name: 'mside', shader: 'mside', samplers: {} },                // the M look's rev counters (0.6.0; a 1 px rectangle in the other looks)
    { name: 'mgauge', shader: 'mgauge', samplers: {}, text: true },  // M's corner arcs, the car and the bars (Dec 5 2026; only with text layers: their words are text)
    { name: 'hexa', shader: 'hexa', samplers: {}, text: true },      // 0.9.0: ID8 (only with text layers: its numerals and readings are text)
    { name: 'horizon', shader: 'horizon', samplers: {}, text: true },    // 0.15.0: HORIZON's light, ticks and row (likewise; a part of WHITE RING's layer rings until 0.19.3, and its layer wring went with it); 0.20.0: AMBER's road
    { name: 'isport', shader: 'isport', samplers: {}, text: true },  // 0.9.0: ID8 SPORT's plate, the rings and the tyres' lines round its car, the drive box (likewise)
    { name: 'isrev', shader: 'isrev', samplers: {}, text: true },    // ID8 SPORT's rev bar, the power's and the torque's bars (Dec 6 2026; likewise)
    { name: 'isgauge', shader: 'isgauge', samplers: {}, text: true },    // 0.20.0: ID8 SPORT's gauges (isrev's until then); AMBER's and POKER's car (isport's until then)
    { name: 'curve', shader: 'curve', samplers: {}, text: true },    // 0.10.0: CURVE's chevrons, its lattice and the song's cover (likewise)
    { name: 'info', shader: 'info', samplers: {}, info: true },      // the info block's plates (0.3.0), only with its text layers; under the readings since 0.5.0 (M's left card holds the temperatures)
    { name: 'temps', shader: 'temps', samplers: { u_font: 'atlas' }, noText: true },     // (0.25.0: only without text layers: no look shows its rows with them; POKER's cards went to faces)
    { name: 'faces', shader: 'faces', samplers: {}, text: true },    // 0.25.0: WHITE's dials; POKER's cards and the fuel's bar (temps' until then)
    { name: 'route', shader: 'route', samplers: {}, info: true },    // 0.9.10: the route card's arrow and bar; 0.23.0: the current consumption's bar in the widget, over POKER's card (faces') (only with the info block: their words are its text layers)
    { name: 'read', shader: 'read', samplers: { u_font: 'atlas' }, noText: true },     // (0.24.0: only without text layers: with them they drew NO DATA and the limit chip alone, the msg layer's now)
    { name: 'gear', shader: 'gear', samplers: { u_font: 'atlas' }, noText: true },
    { name: 'shift', shader: 'shift', samplers: {} },                // M's hairline under the gear (COMFORT's shift lights until Dec 5 2026); 0.12.0: AMBER's dials and the row under them; alpha 0 in the other looks
    { name: 'assist', shader: 'assist', samplers: {}, text: true },  // 0.9.0: the cruise control's symbol, the speed limit sign, the lane keeping (the numbers are text)
    { name: 'msg', shader: 'msg', samplers: { u_font: 'atlas' }, text: true, z: 200 },     // 0.24.0: BMW's own message over everything of ours (its words: the text layer `cc` over it); NO DATA, the limit chip; 0.25.0: under those, WHITE's needles, which pass over its numerals (text layers)
];
const MSG_Z = 201;                          // the message's words: over its card (the msg layer's z), which is over every other layer
const MAX_LAYERS = 64, MAX_ASSETS = 15;     // the budgets of the brief (the service's: 64 / 96 layers, 16 / 32 assets)

const q3 = (v) => (typeof v === 'number' && isFinite(v) ? Math.round(v * 1000) / 1000 : 0);
const SENDABLE = {};          // 0.16.2: shader -> { uniform name: true } for every declared uniform that is not a sampler
const sendableOf = (shader) => SENDABLE[shader] || (SENDABLE[shader] = shaders.layers[shader].uniforms.reduce((o, d) => { if (d.type !== 'sampler2D') o[d.name] = true; return o; }, {}));

// ms that only go forward: the car sets its clock during the boot, and every age, hold and guard here is a difference of two times
const monotonic = () => { const t = process.hrtime(); return t[0] * 1000 + Math.round(t[1] / 1e6) + 1; };

class NskEngine {
    /**
     * ctx: { log, settings (kit Settings: get/set/onChange), spec, signals (the kit's, watch only) }
     * deps (tests): { Client, now, socketPath, tickMs, connectTimeoutMs, limits (signal age limits) }
     */
    constructor(ctx, deps) {
        const d = deps || {};
        this.ctx = ctx;
        this.log = ctx.log;
        this.settings = ctx.settings;
        this.Client = d.Client || ClusterRender;
        this.now = d.now || monotonic;
        this.manual = !!d.manual;          // tests: no timer of the engine's own, the test drives _tick, _askStatus, _armDeadman, _autoTick and route.tick
        this.tickMs = d.tickMs || TICK_MS;
        this.connectTimeoutMs = d.connectTimeoutMs || CONNECT_TIMEOUT_MS;
        const cfg = (ctx.spec && ctx.spec.config) || {};
        // NSK_BENCH_SOCKET only counts together with NSK_BENCH=1: the bench's mock; it is never set on the car
        const benchSock = process.env.NSK_BENCH === '1' ? process.env.NSK_BENCH_SOCKET : null;
        this.socketPath = d.socketPath || benchSock || cfg.socketPath || DEFAULT_PATH;
        this.appId = (ctx.spec && ctx.spec.id) || 'neskuchno';

        this.state = 'off';
        this.reason = 'Press Show to draw the Neskuchno cluster';
        // 0.17.0, the automatic Show: tries this drive, the last try, since when the car is ready, the user's Hide holding it off, whether
        // a fail-safe may be tried again (the car switching off, cluster-render not up yet), whether this connection is an automatic Show,
        // when its layers came up (the guard watches it a minute), whether giving up was logged
        // (0.17.1: lostAt / lostWhy, the KOMBI went away under our layers: the setting turns off AUTO_LOST_GRACE_MS later unless the car
        // switches off meanwhile)
        this.auto = { tries: 0, last: 0, readyAt: 0, held: false, retry: false, pending: false, onAt: 0, gaveUp: false, lostAt: 0, lostWhy: '' };
        this.panelUp = false;           // 0.17.1: the panel target was up (a state other than unavailable) on this connection
        this.autoTimer = null;
        this.cr = null;
        this.hello = null;
        this.refs = [];                 // layer refs in this.layers order
        this.layers = [];               // the LAYERS entries this scene has (the info plates only with the info block)
        this.texts = [];                // the info block's text layers: { key, ref, text, color }
        this.fontRef = 0;
        this.fontRefM = 0;
        this.infoOn = false;
        this.textOn = false;
        this.assetRefs = {};
        this.layerState = {};
        this.sent = {};                 // layer name -> { uniform -> the numbers last sent }
        this.rects = {};                // layer name -> the rect last sent ([x, y, w, h])
        this.anim = {};                 // layer ref -> deadman animation id
        this.deadman = { ok: true, armed: false };
        this.timer = null;
        this.rearm = null;
        this.connectTimer = null;
        this.statusTimer = null;
        this.popup = { last: 0, now: false, slot: '', count: 0 };       // now (0.19.1): the last reply had it on the display
        this.unanswered = 0;            // 0.19.1: status requests since the last reply, and whether any reply came on this connection
        this.answered = false;
        this.carWasOff = false;         // 0.19.1: the car switched off since the last Show (the turbo is cold)
        this.advRow = '';               // 0.9.0: the assisted driving view's slot row last seen (logged as it changes)
        this.advLogs = 0;
        this.slotsShown = null;         // 0.9.7: the KOMBI's shown slots last logged, and how many such lines this Show
        this.slotLogs = 0;
        this.turnRow = null;            // 0.9.8: the CarPlay turn box's rows last logged (null: not seen this Show), and how many such lines
        this.turnLogs = 0;
        this.guardRow = '';             // 0.18.1: cluster-render's loss guard lines last logged ('' none), and how many such lines this Show
        this.guardLogs = 0;
        this.targetEv = null;           // 0.9.7: cluster-render's last target event as it came (its guide_disabled is logged)
        this.last = 0;
        this.frames = 0;
        this.tk = newTicks();
        this.messages = 0;
        this.failCount = 0;
        this.model = new NskModel(atlas.meta, this._modelCfg());
        this.model.fit = new Fitter({ j: textfont, m: textfontM });

        this.vs = new VehicleState(this.log, () => this._vehicleChanged());
        this.bcLogs = 0;
        this.wordWas = null;            // 0.9.11: the tachometer's word last logged
        this.wordLogs = 0;
        this.bc = new BcButton({ log: this.log, now: this.now, onPress: (held, field) => this._bcPress(held, field) });
        this.sig = new Signals({ signals: ctx.signals, log: this.log }, { now: this.now, limits: d.limits, onVehicleCondition: (v, noCrc) => this.vs.feed(v, noCrc),
            onStalk: (f, v) => this.bc.feed(f, v), onMessages: (what, v, field) => this.cc.feed(what, v, field) });
        // 0.24.0: BMW's own messages, read from the car and drawn over the look (the model's card); ccAside: one whose words are not known: give way to BMW's cluster
        this.cc = new BmwMessages({ log: this.log, now: this.now, can: (text) => this.model.canSay(text) });
        this.ccAside = false;
        // 0.9.10: the route's turns are asked for only while a route runs, Neskuchno shows with its info block and the setting wants the card
        this.route = new Route({ signals: ctx.signals, log: this.log }, { now: this.now, routing: () => this.sig.routing(),
            wanted: () => this.state === 'on' && this.infoOn && this.settings.get('route') !== false, why: () => this.sig.routeWhy() });
        // 0.19.0: the map window: asks cluster-render for the map target's video under our layers, and gives it back
        this.map = new MapWindow({ log: this.log, now: this.now,
            host: (r) => (this.cr ? this.cr.host('panel', { target: 'map', x: r[0], y: r[1], w: r[2], h: r[3], shown: true }) : false),
            unhost: () => { try { if (this.cr) this.cr.unhost('map'); } catch (e) { /* gone */ } } });
        this.stopped = false;
        this.settings.onChange(() => this._settingsChanged());
    }

    // ------------------------------------------------------------------------------------------ lifecycle
    /** Start reading signals (read-only). Draws nothing: the state stays 'off' until show(). */
    start() {
        const auto = this.settings.get('autoShow') === true;
        this.log.info('Neskuchno started: state off, nothing is drawn until Show' + (auto ? ' or, by the setting, until the car is ready (automatic Show)' : ''));
        // 0.17.0: an automatic Show whose layers came up and that neither lived a clean minute nor ended by a switch-off, a fail-safe or Hide:
        // the app or the head unit stopped while it showed. The setting goes off for this and later starts (the user turns it on again)
        const at = Number(this.settings.get('autoShowAt')) || 0;
        if (at > 0) {
            this.settings.set('autoShowAt', 0);
            if (auto) {
                this.settings.set('autoShow', false);
                this.log.warn('automatic Show turned off: the last one (' + new Date(at).toISOString() + ') did not live a clean minute (the app or the head unit stopped while it showed); press Show, and turn it on again in the settings if all is well');
            }
        }
        this.autoTimer = this._every(() => this._autoTick(), AUTO_TICK_MS);
        if (this.settings.get('autoShow') === true) this.reason = 'Shows by itself when the car is ready (setting), or press Show';
        if (!this.manual) this.route.start();
        return this.sig.start().then(() => undefined, (e) => this.log.warn('signals: ' + (e && e.message || e)));
    }

    /** The process ends. orderly (0.19.1): MainApp asked for it (exit code 0; a crash exits with 1): no sign of trouble for the automatic Show's guard. */
    stop(orderly) {
        this.stopped = true;
        try { if (orderly && this.settings.get('autoShowAt')) this.settings.set('autoShowAt', 0); } catch (e) { /* exiting */ }
        if (this.autoTimer) clearInterval(this.autoTimer);
        this.autoTimer = null;
        try { this._teardown('off', 'engine stopped'); } catch (e) { /* exiting */ }
        this.sig.stop();
        this.route.stop();
        this.vs.stop();
    }

    _every(fn, ms) {
        if (this.manual) return null;
        const t = setInterval(fn, ms);
        if (t.unref) t.unref();
        return t;
    }

    /** Twice a second: the service's status text. STATUS_LOST in a row unanswered: it does not read us any more. */
    _askStatus() {
        const cr = this.cr;
        if (!cr || this.state !== 'on') return;
        if (this.answered && this.unanswered >= STATUS_LOST) { this.failSafe('cluster-render stopped answering (' + STATUS_LOST * STATUS_MS / 1000 + ' s without a status reply)'); return; }
        this.unanswered++;
        try { cr.status(); } catch (e) { /* gone */ }
    }

    _num(key, dflt) { const v = Number(this.settings.get(key)); return isFinite(v) ? v : dflt; }

    _modelCfg() {
        const s = this.settings;
        return {
            modeSource: s.get('modeSource') === 'manual' ? 'manual' : 'auto',
            manualMode: String(s.get('manualMode') || 'M'),
            indAccent: s.get('indAccent') || 'violet',
            dayNight: s.get('dayNight') || 'auto',
            brightness: this._num('brightness', 100),
            ceiling: this._num('ceiling', 6500),
            rpmMax: this._num('rpmMax', 7000),
            shiftBefore: this._num('shiftBefore', 400),
            predictive: s.get('predictive') !== false,
            warmup: s.get('warmup') !== false,
            info: s.get('info') !== false && (this.state !== 'on' || this.infoOn),       // turned on while showing: its plates come with the next Show
            design: s.get('design') || 'bold',
            bcButton: s.get('bcButton') !== false,          // 0.9.4: the BC button turns the widgets' pages
            bcPage: String(s.get('bcPage') || ''),          // each widget's page, as the last press left it (not a setting of the settings screen)
            route: s.get('route') !== false,                // 0.9.10: the route card in the widgets during a route
        };
    }

    /** A short press of the BC button (0.9.4, shared/nsk_bc.js): the widget of the look shown turns to its next page, while Neskuchno shows and
     *  BMW's own view does not cover it. The page is kept in the settings (bcPage). Read only: the car is told nothing. */
    _bcPress(held, field) {
        const say = (m) => { if (this.bcLogs < 200) { this.bcLogs++; this.log.info('BC press (' + held + ' ms, ' + field + '): ' + m); } };
        if (this.settings.get('bcButton') === false) return say('the BC button is off in the settings');
        if (this.state !== 'on') return say('Neskuchno is not showing: nothing changes');
        if (this._givingWay()) return say('BMW\'s own view covers the panel: nothing changes');
        if (this.cc.press()) return say('a message of BMW\'s shows: the press is its own');        // 0.24.0: on this cluster BC hides it for some 8 s
        const r = this.model.nextPage();
        if (!r) return say('this look shows no widget pages now (' + (this.infoOn ? 'mode ' + this.model.mode : 'no info block') + ')');
        say(r.group + ' page ' + (r.index + 1) + ' of ' + r.n + ': ' + r.name);
        this.settings.set('bcPage', this.model.pagesText());
        return undefined;
    }

    _settingsChanged() {
        try {
            this.model.configure(this._modelCfg());
            this._deadmanSetting();
            if (this.settings.get('replayStart') === true) {
                this.settings.set('replayStart', false);
                this.replayStartup();
            }
        } catch (e) { this.log.warn('settings: ' + (e && e.message || e)); }
    }

    // ------------------------------------------------------------------------------------------ show / hide
    /** The user pressed Show (0.17.0: or _autoTick, { auto: true }). Returns { ok, msg }. */
    show(opts) {
        if (this.stopped) return { ok: false, msg: 'stopped' };
        if (this.state === 'on' || this.state === 'connecting') return { ok: true, msg: this.status() };
        const auto = !!(opts && opts.auto);
        // the user's Show takes it from here: not an automatic one (the guard does not watch it), a Hide's hold ends, the tries start again
        if (!auto) Object.assign(this.auto, { held: false, retry: false, pending: false, onAt: 0, tries: 0, gaveUp: false });
        else this.auto.pending = true;
        if (this.vs.hold()) {
            this.reason = 'The car is not ready for a new layer (vehicle state ' + this.vs.text() + '). Try again when it is driving-ready.';
            this.log.info('show refused: ' + this.reason);
            return { ok: false, msg: this.reason };
        }
        if (this.settings.get('requireVehicleState') !== false && !this.vs.anySeen()) {
            this.reason = 'The car has not reported its vehicle state yet (needed to switch off safely). Try again in a few seconds.';
            this.log.info('show refused: ' + this.reason);
            return { ok: false, msg: this.reason };
        }
        this.state = 'connecting';
        this.reason = 'Connecting to cluster-render';
        this.log.info('show: connecting to ' + this.socketPath);
        try {
            this.hello = null;
            this.panelUp = false;
            const cr = new this.Client(this.appId, this.socketPath);
            this.cr = cr;
            // keep the service's hello as it came (the client keeps only parts of it): it goes to the log for the parked test
            const orig = cr._event;
            const self = this;
            if (typeof orig === 'function') {
                cr._event = function (ev) {
                    if (ev && ev.ev === 'hello') self.hello = ev;
                    if (ev && ev.ev === 'target') self.targetEv = ev;
                    // 0.17.1: cluster-render's loss guard keeps this app off the display (the client does not know the event)
                    if (ev && ev.ev === 'quarantine') return self._onQuarantine(cr, ev);
                    return orig.apply(this, arguments);
                };
            }
            cr.on('ready', () => this._onReady(cr));
            cr.on('disconnected', () => { if (this.cr === cr) this.failSafe('the connection to cluster-render was lost'); });
            cr.on('refused', (op, ref, reason, line) => this._onRefused(cr, op, ref, reason, line));
            cr.on('layer', (ref, st, reason) => this._onLayer(cr, ref, st, reason));
            cr.on('target', (name, st, holder, reason, guideDisabled, disabled) => this._onTarget(cr, name, st, holder, reason, guideDisabled, disabled));
            cr.on('hosting', (target, ev) => { if (this.cr === cr) this.map.onHosting(ev); });     // 0.19.0
            cr.on('budget', (cap, max, reason) => this.log.info('cluster-render budget: ' + cap + '/' + max + ' KB/s ' + (reason || '')));
            cr.connect();
            this.connectTimer = setTimeout(() => {
                if (this.state === 'connecting') this.failSafe('cluster-render did not answer within ' + this.connectTimeoutMs / 1000 + ' s (not installed or not running?)');
            }, this.connectTimeoutMs);
            if (this.connectTimer.unref) this.connectTimer.unref();
        } catch (e) {
            this.failSafe('could not connect: ' + (e && e.message || e));
            return { ok: false, msg: this.reason };
        }
        return { ok: true, msg: this.reason };
    }

    /** The user pressed Hide: every layer off, BMW's own cluster back at once, socket closed. */
    hide() {
        this.log.info('hide: by the user' + (this.settings.get('autoShow') === true ? ' (no automatic Show until the car is switched off and on, or Show)' : ''));
        this._autoEnd();
        this.auto.held = true;          // 0.17.0: the user's word: no automatic Show until the car is switched off and on, or Show
        this._teardown('off', 'Hidden: BMW\'s own cluster is showing. Press Show to draw Neskuchno.');
        return { ok: true, msg: this.reason };
    }

    /** Anything that is not the user's Hide: drops everything, stays off until the user presses Show. */
    failSafe(reason) {
        this.failCount++;
        this.log.warn('FAIL-SAFE: ' + reason + ' -> all layers dropped, factory cluster restored, staying off');
        this._autoFail(reason);
        this._teardown('failed', reason);
    }

    // ------------------------------------------------------------------------------------------ the automatic Show (0.17.0)
    /** Once a second: with the setting on, Show by itself when the car is ready (the vehicle state Show needs, held AUTO_SETTLE_MS; a state
     *  must have been seen, whatever requireVehicleState says), from off, or from a fail-safe that may be tried again (the car switched off
     *  and on, cluster-render not up yet: AUTO_TRIES a drive, AUTO_RETRY_MS apart); never after the user's Hide until the car is switched
     *  off and on. A clean AUTO_GUARD_MS after its layers came up clears the guard's mark. */
    _autoTick() {
        try {
            if (this.stopped) return;
            const now = this.now(), A = this.auto;
            // 0.17.1: the KOMBI went away under our layers and the car did not switch off within the grace: the setting turns off
            if (A.lostAt && now - A.lostAt >= AUTO_LOST_GRACE_MS) {
                const why = A.lostWhy;
                A.lostAt = 0;
                A.lostWhy = '';
                if (this.settings.get('autoShow') === true) {
                    this.settings.set('autoShow', false);
                    this.log.warn('automatic Show turned off: ' + why + '; press Show, and turn it on again in the settings if all is well');
                }
            }
            if (this.state === 'on' && A.onAt && now - A.onAt >= AUTO_GUARD_MS) {
                A.onAt = 0;
                A.pending = false;          // a Show the guard no longer watches
                this.settings.set('autoShowAt', 0);
                this.log.info('automatic Show: a clean minute, the guard\'s mark cleared');
            }
            if (this.settings.get('autoShow') !== true) { A.readyAt = 0; return; }
            if (this.state === 'on' || this.state === 'connecting' || (this.state === 'failed' && !A.retry) || A.held) return;
            if (!this.vs.anySeen() || this.vs.hold()) { A.readyAt = 0; return; }
            if (!A.readyAt) A.readyAt = now;
            if (now - A.readyAt < AUTO_SETTLE_MS || (A.last && now - A.last < AUTO_RETRY_MS)) return;
            if (A.tries >= AUTO_TRIES) {
                if (!A.gaveUp) { A.gaveUp = true; this.log.warn('automatic Show: ' + AUTO_TRIES + ' tries this drive, cluster-render did not answer; press Show'); }
                return;
            }
            A.tries++;
            A.last = now;
            this.log.info('automatic Show (try ' + A.tries + ' of ' + AUTO_TRIES + ', vehicle state ' + this.vs.text() + ')');
            this.show({ auto: true });
        } catch (e) { this.log.warn('automatic Show: ' + (e && e.stack || e)); }
    }

    /** An automatic Show's layers came up: the guard's mark is kept in the settings until a clean minute, a switch-off, a fail-safe or Hide. */
    _autoOn() {
        if (!this.auto.pending) return;
        this.auto.onAt = this.now();
        this.auto.tries = 0;
        this.settings.set('autoShowAt', Date.now());      // a date (the log says it at the next start), not the engine's clock
        this.log.info('automatic Show: on (the guard watches it a minute)');
    }

    /** The automatic Show this connection was is over (Hide, a fail-safe): its mark goes. */
    _autoEnd() {
        const A = this.auto;
        if (A.onAt || Number(this.settings.get('autoShowAt')) > 0) this.settings.set('autoShowAt', 0);
        A.onAt = 0;
        A.pending = false;
    }

    /** A fail-safe and the automatic Show: the car switching off may be shown again when it is ready (a new drive); cluster-render not up
     *  yet (no answer, no socket, lost while connecting) is tried again; anything else within AUTO_GUARD_MS of an automatic Show's layers
     *  (or before they came up) turns the setting off. Every fail-safe keeps the state off for the rest of this drive (rule 9). */
    _autoFail(reason) {
        const A = this.auto, now = this.now();
        const switchOff = /^the car is (switching off|not ready for a new layer)/.test(reason);
        const connectFail = this.state === 'connecting' && CONNECT_FAIL.test(reason);
        const kombiLost = KOMBI_LOST.test(reason);
        const guarded = A.pending && !switchOff && !connectFail && !kombiLost && (!A.onAt || now - A.onAt < AUTO_GUARD_MS);
        A.retry = switchOff || connectFail;       // whoever pressed Show: cluster-render not up yet is no failure
        if (connectFail) A.last = now;
        // 0.17.1: the KOMBI went away under our layers, whenever, by an automatic Show or the user's: the setting turns off unless the car
        // switches off within the grace (the KOMBI goes dark with it; _autoNewDrive)
        if (kombiLost && this.settings.get('autoShow') === true) {
            A.lostAt = now;
            A.lostWhy = reason;
            this.log.warn('automatic Show: the KOMBI went away under the layers; the setting turns off in ' + AUTO_LOST_GRACE_MS / 1000 + ' s unless the car is switching off');
        }
        if (guarded && this.settings.get('autoShow') === true) {
            this.settings.set('autoShow', false);
            this.log.warn('automatic Show turned off: a fail-safe ' + (A.onAt ? Math.round((now - A.onAt) / 1000) + ' s after its layers came up' : 'before its layers came up') + ' (' + reason + '); press Show, and turn it on again in the settings if all is well');
        }
        this._autoEnd();
    }

    /** The car switched off (a vehicle state that drops the layers): the next drive may Show by itself again (the Hide's hold and the tries end). */
    _autoNewDrive() {
        // 0.17.1: the KOMBI went dark with the car switching off: no failure of ours, the setting stays
        if (this.auto.lostAt) this.log.info('automatic Show stays on: the KOMBI went dark with the car switching off');
        Object.assign(this.auto, { held: false, retry: true, tries: 0, last: 0, readyAt: 0, gaveUp: false, lostAt: 0, lostWhy: '' });
    }

    _teardown(state, reason) {
        const cr = this.cr;
        if (this.timer) clearInterval(this.timer);
        if (this.rearm) clearInterval(this.rearm);
        if (this.connectTimer) clearTimeout(this.connectTimer);
        if (this.statusTimer) clearInterval(this.statusTimer);
        this.timer = this.rearm = this.connectTimer = this.statusTimer = null;
        this.popup = { last: 0, slot: '', count: 0 };
        this.slotsShown = null;
        this.slotLogs = 0;
        this.turnRow = null;
        this.turnLogs = 0;
        this.guardRow = '';
        this.guardLogs = 0;
        this.ccAside = false;
        this.cc.hidden();
        this.sig.hiding();                // 0.24.0: the list of BMW's messages is watched only while Neskuchno shows
        try { this.model.giveWay(false); this.model.message(null, true); this.model.mapWindow(false); } catch (e) { /* the model is plain data */ }
        // 0.19.0: the map goes back to its own target before our layers go (a hosted video is under them)
        try { if (cr && this.map.state !== 'off') cr.unhost('map'); } catch (e) { /* gone */ }
        this.map.reset();
        this.cr = null;
        if (cr) {
            // layers first (an asset a layer samples cannot be dropped before it), then the assets; then the socket: the
            // service removes whatever is left of this connection when it closes
            // the text layers first, then their font (it drops its own atlas), then the effect layers
            try { this.texts.forEach((t) => { try { cr.drop(t.ref); } catch (e) { /* gone */ } }); } catch (e) { /* gone */ }
            try { if (this.fontRef) cr.drop(this.fontRef); } catch (e) { /* gone */ }
            try { if (this.fontRefM) cr.drop(this.fontRefM); } catch (e) { /* gone */ }
            try { this.refs.forEach((r) => { try { cr.drop(r); } catch (e) { /* gone */ } }); } catch (e) { /* gone */ }
            try { Object.keys(this.assetRefs).forEach((k) => { try { cr.drop(this.assetRefs[k]); } catch (e) { /* gone */ } }); } catch (e) { /* gone */ }
            try { cr.removeAllListeners(); cr.on('error', () => {}); } catch (e) { /* gone */ }
            try { cr.close(); } catch (e) { /* gone */ }
        }
        this.refs = [];
        this.layers = [];
        this.texts = [];
        this.fontRef = 0;
        this.fontRefM = 0;
        this.infoOn = false;
        this.textOn = false;
        this.assetRefs = {};
        this.layerState = {};
        this.sent = {};
        this.rects = {};
        this.anim = {};
        this.state = state;
        this.reason = reason;
        this.frames = 0;
        this.healthAt = 0;
        this.tk = newTicks();
    }

    _vehicleChanged() {
        // the car switching off or drive readiness ending: drop what is up, stay off (no retry when it comes back; 0.17.0: an automatic Show,
        // when the setting asks for it, once the car is ready again)
        if (this.vs.drop() && (this.state === 'on' || this.state === 'connecting')) this.failSafe('the car is switching off (vehicle state ' + this.vs.text() + ')');
        if (this.vs.drop()) { this.carWasOff = true; this._autoNewDrive(); }
    }

    // ------------------------------------------------------------------------------------------ service events
    _onReady(cr) {
        if (this.cr !== cr || this.state !== 'connecting') return;
        if (this.connectTimer) { clearTimeout(this.connectTimer); this.connectTimer = null; }
        if (this.vs.hold()) return this.failSafe('the car is not ready for a new layer any more (vehicle state ' + this.vs.text() + ')');       // rule 12: it changed while connecting
        const h = this.hello || {};
        this.log.info('cluster-render hello: ' + JSON.stringify(h) + ' (client backend=' + cr.backend + ' targets=' + cr.targets + ')');
        const targets = String(h.targets !== undefined ? h.targets : cr.targets || '');
        const backend = String(h.backend !== undefined ? h.backend : cr.backend || '');
        if (backend !== 'id7') return this.failSafe('hello: backend is "' + backend + '", Neskuchno is made for iDrive 7 (id7)');
        if (!/(^|,)panel:1920x720(,|$)/.test(targets)) return this.failSafe('hello: no 1920x720 panel target (targets: ' + targets + ')');
        // every feature we need is part of the base protocol (effect layers, R8 assets, uniforms, animate); text layers (hello.text) and, since
        // 0.19.0, hosting (hello.host_layers, the map window) are used only where the hello offers them. A service whose hello is missing entirely (old / odd build) is not trusted.
        if (!this.hello) return this.failSafe('hello: the service sent no hello we could read');
        if (h.proto !== undefined && Number(h.proto) !== 1) return this.failSafe('hello: protocol ' + h.proto + ', Neskuchno speaks protocol 1');
        try { this._build(cr); } catch (e) { this.failSafe('building the layers failed: ' + (e && e.stack || e)); }
    }

    _onRefused(cr, op, ref, reason, line) {
        if (this.cr !== cr) return;
        this.log.warn('cluster-render refused ' + op + (ref ? ' ref ' + ref : '') + ': ' + reason + (line ? ' (shader line ' + line + ')' : ''));
        if (op === 'animate') {            // the deadman is an extra: without it the app runs, and says so
            this._deadmanOff('cluster-render refused the animation (' + reason + ')');
            return;
        }
        // 0.19.0: the map window is an extra too: without it HORIZON keeps its card
        if (op === 'host' || op === 'unhost') { if (op === 'host') { this.map.refused(reason); this.model.mapWindow(false); } return; }
        this.failSafe('cluster-render refused ' + op + ': ' + reason);
    }

    _onLayer(cr, ref, st, reason) {
        if (this.cr !== cr) return;
        const name = this._nameOf(ref);
        if (this.layerState[ref] !== st) this.log.info('layer ' + (name || ref) + ' ' + st + (reason ? ': ' + reason : ''));
        this.layerState[ref] = st;
        if (st === 'error') this.failSafe('layer ' + (name || ref) + ' error: ' + reason);
    }

    _onTarget(cr, name, st, holder, reason, guideDisabled, disabled) {
        if (this.cr !== cr) return;
        // guide_disabled as it came (0.9.7, the CarPlay route check): whether cluster-render holds BMW's turn box back
        const ev = this.targetEv && this.targetEv.target === name ? this.targetEv : null;
        const guide = ev ? (ev.guide_disabled === undefined ? '-' : String(ev.guide_disabled)) : (guideDisabled ? '1' : '-');
        this.log.info('target ' + name + ' ' + st + (holder ? ' holder ' + holder : '') + (reason ? ' (' + reason + ')' : '') + ' guide_disabled ' + guide + (disabled ? ' DISABLED' : ''));
        if (name !== 'panel') return;
        // 0.17.1: the KOMBI's display went away under our layers (it was up on this connection): every layer goes at once. Unavailable
        // before it was ever up (the KOMBI not up yet after a boot) is no failure: the layers wait for it, as at any start
        if (st === 'unavailable') {
            if (this.panelUp && (this.state === 'on' || this.state === 'connecting')) {
                return this.failSafe('the KOMBI\'s display went away under Neskuchno\'s layers (target panel unavailable' + (reason ? ': ' + reason : '') + ')');
            }
        } else this.panelUp = true;
        // (cluster-render's README: disabled is always 0 in its newer builds; kept for older ones)
        if (disabled) this.failSafe('the panel target is disabled by cluster-render');
    }

    /** 0.17.1: cluster-render's loss guard keeps this app off the display until the next ignition cycle (twice within 10 min the KOMBI
     *  restarted with this app the one suspect): nothing reaches the display; stay off, and the automatic Show turns off. */
    _onQuarantine(cr, ev) {
        if (this.cr !== cr) return undefined;
        this.failSafe('cluster-render keeps Neskuchno off the display until the next ignition cycle (quarantine' + (ev && ev.reason ? ': ' + ev.reason : '') + ')');
        return undefined;
    }

    _nameOf(ref) {
        const i = this.refs.indexOf(ref);
        if (i >= 0) return this.layers[i].name;
        const t = this.texts.filter((x) => x.ref === ref)[0];
        return t ? 'text ' + t.key : null;
    }

    /** The info block is drawn when the setting wants it and the service draws text layers (hello `text` 1). The text layers themselves
     *  are made whenever the service draws text. */
    _infoWanted(cr) { return this.settings.get('info') !== false && !!cr.texts; }

    // ------------------------------------------------------------------------------------------ scene
    _build(cr) {
        this.deadman = { ok: true, armed: false };       // a new connection: asked for again
        this.infoOn = this._infoWanted(cr);
        this.model.configure(this._modelCfg());
        this.textOn = !!cr.texts;
        this.model.textLayers = this.textOn;      // without text layers M keeps the shaders' gear, speed and temperature rows
        this.layers = LAYERS.filter((L) => (!L.info || this.infoOn) && (!L.text || this.textOn) && !(L.noText && this.textOn));
        if (this.layers.length + (this.textOn ? this.model.slots().length : 0) > MAX_LAYERS || 4 > MAX_ASSETS) throw new Error('budget');     // the atlas, the grain, the two fonts' atlases
        const a = cr.asset({ target: 'panel', format: 'r8', w: atlas.atlas.w, h: atlas.atlas.h, sampling: 'bilinear' });
        const g = cr.asset({ target: 'panel', format: 'r8', w: atlas.grain.w, h: atlas.grain.h, sampling: 'bilinear' });
        if (!a || !g) return this.failSafe('the assets were refused by the client');
        this.assetRefs = { atlas: a, grain: g };
        cr.pixels(a, null, atlas.atlas.bytes());
        cr.pixels(g, null, atlas.grain.bytes());
        // a first frame of the model so the first uniforms are real (a start-up animation may follow); the model stood still since the last Show
        this.model.wake(this.carWasOff ? Infinity : this.now() - this.last);
        this.carWasOff = false;
        this.sig.showing().catch((e) => this.log.warn('signals: ' + (e && e.message || e)));      // 0.24.0: what is watched only from now on
        this._stepMessages(true);        // BMW's message may be up already
        this._stepModel(this.tickMs);
        this.refs = [];
        for (let i = 0; i < this.layers.length; i++) {
            const L = this.layers[i];
            const rect = this.model.rect(L.name);
            const ref = cr.effect({ target: 'panel', klass: 'content', z: L.z || i, x: rect[0], y: rect[1], w: rect[2], h: rect[3], fs: shaders.layers[L.shader].fs });
            if (!ref) return this.failSafe('the ' + L.name + ' layer was refused by the client');
            this.refs.push(ref);
            Object.keys(L.samplers).forEach((s) => cr.bind(ref, s, this.assetRefs[L.samplers[s]]));
            this.rects[L.name] = rect.slice();
        }
        this.sent = {};
        this.layers.forEach((L) => { this.sent[L.name] = {}; });
        this._pushUniforms(true);
        this.refs.forEach((ref) => cr.uniform(ref, 'u_a', [1]));     // u_a is 0 until it is set: every layer is opaque only from here
        if (this.textOn && !this._buildInfo(cr)) return undefined;
        this._startup();
        if (this._deadmanWanted()) this._armDeadman(true);
        else { this.deadman.user = true; this.log.info('the render-side deadman is off in the settings'); }
        this.state = 'on';
        this.reason = 'Showing';
        this._autoOn();                 // 0.17.0: an automatic Show's layers are up: the guard watches it
        this.last = this.now();
        this.timer = this._every(() => this._tick(), this.tickMs);
        // (0.19.0: asked for whatever the settings say: the map window needs it, and may be turned on while showing)
        {
            cr.on('status', (text) => this._onStatus(cr, text));
            this.unanswered = 0;
            this.answered = false;
            this.statusTimer = this._every(() => this._askStatus(), STATUS_MS);
            this._askStatus();              // at once: a pop-up of BMW's may be up already
        }
        this.log.info('Neskuchno on the cluster: ' + this.layers.length + ' layers, 2 assets' + (this.textOn ? ', ' + this.texts.length + ' text layers and 2 fonts' : ', no text layers (the service draws none)')
            + (this.infoOn ? ', the info block' : ', no info block (' + (this.settings.get('info') === false ? 'off in the settings' : 'the service draws no text layers') + ')') + ', mode ' + this.model.mode);
    }

    /** The text layers' two fonts (one R8 atlas each: the info block's, the M look's numerals and words) and the text layers, over the effect
     *  layers. false: the client refused one (fail-safe done). */
    _buildInfo(cr) {
        this.fontRef = cr.font({ target: 'panel', w: textfont.w, h: textfont.h, pixels: textfont.bytes(), line: textfont.line, glyphs: textfont.glyphs, sdf: textfont.sdf });
        if (!this.fontRef) { this.failSafe('the info block\'s font was refused by the client'); return false; }
        this.fontRefM = cr.font({ target: 'panel', w: textfontM.w, h: textfontM.h, pixels: textfontM.bytes(), line: textfontM.line, glyphs: textfontM.glyphs, sdf: textfontM.sdf });
        if (!this.fontRefM) { this.failSafe('the M look\'s font was refused by the client'); return false; }
        const slots = this.model.slots();
        const inf = this.model.info(slots);
        this.texts = [];
        for (let i = 0; i < slots.length; i++) {
            const sl = slots[i], v = inf[sl.key] || { text: '', color: [0, 0, 0, 0] };
            const ref = cr.text({ target: 'panel', klass: 'content', z: sl.key === 'cc' ? MSG_Z : this.layers.length + i, x: sl.x, y: sl.y, w: sl.w, h: sl.h, font: sl.font === 'm' ? this.fontRefM : this.fontRef,
                max: sl.max, align: sl.align, spacing: sl.spacing, size: 0, color: v.color, text: v.text });
            if (!ref) { this.failSafe('the info block\'s ' + sl.key + ' text layer was refused by the client'); return false; }
            this.texts.push({ key: sl.key, ref: ref, text: v.text, color: v.color.slice(), rect: [sl.x, sl.y, sl.w, sl.h], align: sl.align, spacing: sl.spacing });
        }
        return true;
    }

    /** The info block's strings and colours that changed since last time. */
    _pushInfo() {
        const cr = this.cr;
        if (!cr || !this.texts.length) return;
        const slots = {}, all = this.model.slots();
        const inf = this.model.info(all);
        for (let i = 0; i < all.length; i++) slots[all[i].key] = all[i];
        const swap = this.model.ccA > 0 && this.model.ccA < 1;
        // 0.16.2: compared as numbers and fields, no strings made each frame
        for (let i = 0; i < this.texts.length; i++) {
            const t = this.texts[i], v = inf[t.key], sl = slots[t.key];
            if (!v) continue;
            // a change of design moves the text layers to its layout (the same keys in every layout)
            if (sl) {
                const r = t.rect;
                if (r[0] !== sl.x || r[1] !== sl.y || r[2] !== sl.w || r[3] !== sl.h) { t.rect = [sl.x, sl.y, sl.w, sl.h]; cr.set(t.ref, { x: sl.x, y: sl.y, w: sl.w, h: sl.h }); this.messages++; }
                if (sl.align !== t.align || sl.spacing !== t.spacing) { t.align = sl.align; t.spacing = sl.spacing; cr.textStyle(t.ref, { align: sl.align, spacing: sl.spacing }); this.messages++; }
            }
            if (v.text !== t.text) { t.text = v.text; cr.setText(t.ref, v.text); this.messages++; }
            // a colour (the start-up reveal, a pop-up, a mode change) goes at most every third tick, about 10 a second: with 28 text layers
            // every tick would be most of the traffic, and nobody sees the difference (0.24.0: but each tick of a message's coming and going, 0.18 s: words
            // move then, at the moment they are faded out)
            const c = v.color, o = t.color;
            if ((c[0] !== o[0] || c[1] !== o[1] || c[2] !== o[2] || c[3] !== o[3]) && (this.frames % 3 === 0 || swap)) { t.color = c.slice(); cr.textStyle(t.ref, { color: v.color }); this.messages++; }
        }
    }

    /**
     * The service's status text: among its lines the KOMBI's slot table, `slot 0x202 status 2: 0x1000351 class 0 map 1, ...` (each row a
     * content, its class and its map status; 1 foreground, 2 background = shown). A pop-up slot with a shown row is a pop-up of BMW's own.
     */
    _onStatus(cr, text) {
        if (this.cr !== cr || typeof text !== 'string') return;
        this.unanswered = 0;
        this.answered = true;
        this.map.onStatus(text);
        const pop = this.settings.get('giveWay') !== false, adv = this.settings.get('assistView') !== false;
        let slot = '', advRow = '';
        const shownIds = [], turn = [], guard = [];
        text.split(/\r?\n/).forEach((line) => {
            if (GUARD_LINE.test(line)) { guard.push(line.replace(GUARD_LINE, '').trim()); return; }
            const m = /slot 0x0*([0-9a-f]+) status \d+:(.*)$/i.exec(line);
            if (!m) return;
            const id = m[1].toLowerCase(), shown = /map [12]\b/.test(m[2]);
            if (shown) shownIds.push('0x' + id + ': ' + m[2].trim());
            if (TURN_SLOTS.indexOf(id) >= 0 || TURN_CONTENT.test(m[2])) turn.push('0x' + id + ': ' + m[2].trim());
            if (ASSIST_SLOTS.indexOf(id) >= 0) {
                advRow += m[2].trim();
                if (adv && shown && !slot) slot = id;
            } else if (pop && shown && POPUP_SLOTS.indexOf(id) >= 0) slot = id;
        });
        // the assisted driving view's row as it changes (0.9.0: nobody has logged it under a panel yet), 40 lines at most
        if (advRow !== this.advRow && this.advLogs < 40) { this.advLogs++; this.log.info('BMW assisted driving view (slot 0x111): ' + (advRow ? advRow.slice(0, 200) : 'no row')); }
        this.advRow = advRow;
        // the shown slots as their set changes (0.9.7: which slot BMW's turn box takes during a route), SLOT_LOGS lines a Show at most
        const shownKey = shownIds.join(', ');
        if (shownKey !== this.slotsShown && this.slotLogs < SLOT_LOGS) {
            this.slotLogs++;
            this.log.info('KOMBI slots shown: ' + (shownKey ? shownKey.slice(0, 400) : 'none') + (this.slotLogs === SLOT_LOGS ? ' (the last such line this Show)' : ''));
        }
        this.slotsShown = shownKey;
        // the CarPlay turn box's slots as they change, shown or not (0.9.8)
        const turnKey = turn.join(', ');
        if (turnKey !== this.turnRow && this.turnLogs < TURN_LOGS) {
            this.turnLogs++;
            this.log.info('CarPlay turn box (slots 0x103 / 0x105, content 0x1000310): ' + (turnKey ? turnKey.slice(0, 300) : 'no row') +
                (this.turnLogs === TURN_LOGS ? ' (the last such line this Show)' : ''));
        }
        this.turnRow = turnKey;
        // cluster-render's loss guard (0.18.1): its strikes, quarantines and the apps let back one at a time, as they change
        const guardKey = guard.join('; ');
        if (guardKey !== this.guardRow && this.guardLogs < GUARD_LOGS) {
            this.guardLogs++;
            this.log.info('cluster-render loss guard: ' + (guardKey ? guardKey.slice(0, 400) : 'no strikes now') +
                (this.guardLogs === GUARD_LOGS ? ' (the last such line this Show)' : ''));
        }
        this.guardRow = guardKey;
        this.popup.now = !!slot;          // until a reply says it went: a late reply is no word that it did
        if (!slot) return;
        // a new give-way, or another slot in one (a BMW pop-up while the assisted driving view keeps it going): logged and counted
        if (!this.popup.last || this.now() - this.popup.last >= POPUP_HOLD_MS || slot !== this.popup.slot) {
            this.popup.count++;
            this.log.info((ASSIST_SLOTS.indexOf(slot) >= 0 ? 'BMW\'s assisted driving view shows' : 'a BMW pop-up shows') + ' (slot 0x' + slot + '): giving way');
        }
        this.popup.last = this.now();
        this.popup.slot = slot;
    }

    /** True while a pop-up of BMW's own shows, and POPUP_HOLD_MS after it went; 0.24.0: and while a message of BMW's shows whose words we do not know. */
    _givingWay() { return this.ccAside || !!this.popup.now || !!this.popup.last && this.now() - this.popup.last < POPUP_HOLD_MS; }

    /** 0.24.0: BMW's own message now: a card over the look with the car's words, or (they are not known) BMW's own cluster in the look's place. at: at once. */
    _stepMessages(at) {
        const sp = this.sig.sig('speed'), c = this.cc.current(this.sig.messagesUp(), sp.valid ? sp.value : null, this.textOn);
        this.ccAside = !!(c && c.aside);
        this.model.message(this.ccAside ? null : c, at);
    }

    _deadmanWanted() { return this.settings.get('deadman') !== false; }

    /** The deadman cannot be had (refused, or off in the settings): stop what is playing and make sure the layers stay fully opaque. */
    _deadmanOff(why) {
        if (!this.deadman.ok) return;
        this.deadman.ok = false;
        this.deadman.armed = false;
        this.log.warn('the render-side deadman is not running: ' + why);
        const cr = this.cr;
        if (!cr) return;
        this.refs.forEach((ref) => {
            if (this.anim[ref]) { try { cr.stop(ref, this.anim[ref]); } catch (e) { /* gone */ } }
            try { cr.uniform(ref, 'u_a', [1]); } catch (e) { /* gone */ }
        });
        this.texts.forEach((t) => { if (this.anim[t.ref]) { try { cr.stop(t.ref, this.anim[t.ref]); } catch (e) { /* gone */ } } });
        this.anim = {};
    }

    /** 0.19.1: the deadman's setting changed while the layers are up (until then it took the next Show). */
    _deadmanSetting() {
        if (this.state !== 'on') return;
        if (!this._deadmanWanted() && this.deadman.armed) {
            if (this.rearm) clearInterval(this.rearm);
            this.rearm = null;
            this._deadmanOff('off in the settings');
            this.deadman.user = true;
        } else if (this._deadmanWanted() && this.deadman.user) {
            this.deadman = { ok: true, armed: false };
            this._armDeadman(true);
        }
    }

    _armDeadman(first) {
        const cr = this.cr;
        if (!cr) return;
        this.refs.forEach((ref) => {
            if (!this.deadman.ok) return;
            const id = cr.animate(ref, { property: 'uniform', name: 'u_a', keys: DEADMAN_KEYS, loop: false, anim: this.anim[ref] || 0 });
            if (id) this.anim[ref] = id;
        });
        this.texts.forEach((t) => {
            if (!this.deadman.ok) return;
            const id = cr.animate(t.ref, { property: 'scale', keys: DEADMAN_SCALE, loop: false, anim: this.anim[t.ref] || 0 });
            if (id) this.anim[t.ref] = id;
        });
        this.deadman.armed = true;
        if (first) {
            this.rearm = this._every(() => { try { if (this.state === 'on') this._armDeadman(false); } catch (e) { this.log.warn('deadman: ' + (e && e.message || e)); } }, DEADMAN_REARM_MS);
        }
    }

    /** The start-up animation: a needle sweep only at a verified standstill in P; otherwise a plain fade-in. */
    _startup() {
        const i = this.sig.read();
        if (this._standstill(i)) { this.model.startupStart(true); this.log.info('start-up animation with sweep (parked, speed 0)'); }
        else { this.model.startupStart(false); this.log.info('start-up: fade only (not verified parked)'); }
    }

    _standstill(i) { return i.speed === 0 && i.stage === 'P' && (i.rpm === null || i.rpm < 1500); }

    /** Replay button (a setting): only when parked; otherwise refused. */
    replayStartup() {
        if (this.state !== 'on') { this.log.info('replay start-up: not shown'); return false; }
        const i = this.sig.read();
        if (!this._standstill(i)) { this.log.info('replay start-up refused: not verified parked (speed 0, P)'); return false; }
        this.model.startupStart(true);
        return true;
    }

    _stepModel(dt) {
        this.model.step(dt, this._input());
        // a sweep is only ever at a standstill in P: if the car moves or leaves P during it, it ends at once
        const s = this.model.startup;
        if (s.on && s.sweep && !this._standstill(this.sig.read())) { s.sweep = false; this.log.info('start-up sweep ended early (the car is not parked)'); }
    }

    /** 0.19.0, the map window: wanted with the setting on, a service that hosts from layers, the info block, HORIZON settled, its start-up over and
     *  nothing of BMW's to give way to (our layers are see-through then: a map left under them would lie over BMW's pop-up). Both ways at once:
     *  the window closes in the frame the map goes. */
    _stepMap() {
        const cr = this.cr, on = this.settings.get('mapWindow') === true && !!cr.hostLayers && this.infoOn && !this._givingWay() && this.model.mapFits();
        this.map.step(on, this.sig.read().speed);
        this.model.mapWindow(on && this.map.open());
    }

    /** What the model is stepped with: the signals, the route card's turn (0.9.10) and the vehicle state (0.9.11: the last known one as a number,
     *  null when the state is not known, for the tachometer's OFF / READY). */
    _input() {
        const i = this.sig.read(), vs = this.vs;
        i.route = this.route.read();
        // 0.16.2: how long ago the car sent the rpm and the speed (the bars run through the samples at their own times)
        const ra = this.sig.sig('rpm').age, sa = this.sig.sig('speed').age;
        i.rpmAge = i.rpm === null ? null : ra;
        i.speedAge = i.speed === null ? null : sa;
        i.vstate = vs.known !== false && typeof vs.state === 'number' && isFinite(vs.state) ? vs.state : null;
        return i;
    }

    /** 0.9.11: each change of the tachometer's word (OFF / READY / none) in the log, with the vehicle state and the rpm it came from. */
    _logWord() {
        const w = this.model.engineWord();
        if (w === this.wordWas) return;
        this.wordWas = w;
        if (this.wordLogs >= 200) return;
        this.wordLogs++;
        const rpm = this.model.in.rpm;
        this.log.info('tachometer word: ' + (w || 'none') + ' (vehicle state ' + this.vs.text() + ', rpm ' + (typeof rpm === 'number' ? Math.round(rpm) : 'no data') + ')');
    }

    _tick() {
        if (this.state !== 'on' || !this.cr) return;
        try {
            const t = this.now();
            const gap = t - this.last, dt = Math.min(250, Math.max(1, gap));
            this.last = t;
            const tk = this.tk;           // 0.16.2: the frames' own pace, for the smoothness line
            tk.n++;
            if (tk.n > 1) { tk.gapMax = Math.max(tk.gapMax, gap); if (gap > 50) tk.over50++; if (gap > 100) tk.over100++; }
            if (this.vs.drop()) return this.failSafe('the car is switching off (vehicle state ' + this.vs.text() + ')');
            this._stepMessages(false);
            this.model.giveWay(this._givingWay());
            this._stepMap();
            this._stepModel(dt);
            this._logWord();
            this._pushUniforms(false);
            this._pushInfo();
            this.frames++;
            tk.workMax = Math.max(tk.workMax, this.now() - t);
            if (!this.healthAt) this.healthAt = t;
            else if (t - this.healthAt >= HEALTH_MS) { this.healthAt = t; this.log.info(this.health()); this.log.info(this.smoothness()); this.tk = newTicks(); }
        } catch (e) {
            this.failSafe('exception in the draw loop: ' + (e && e.stack || e));
        }
    }

    /** Send the uniforms that changed since last time (all of them with force). Rect changes go with cr.set. */
    _pushUniforms(force) {
        const cr = this.cr;
        if (!cr) return;
        // 0.16.2: compared as numbers, the declared names looked up once per shader: about 2 MB a second less garbage for Node 8's collector
        // (its pauses stop every bar), the same messages
        for (let i = 0; i < this.layers.length; i++) {
            const L = this.layers[i], ref = this.refs[i];
            if (!ref) continue;
            const u = this.model.uniforms(L.name), sendable = sendableOf(L.shader), sent = this.sent[L.name];
            const rect = this.model.rect(L.name), was = this.rects[L.name];
            if (!was || was[0] !== rect[0] || was[1] !== rect[1] || was[2] !== rect[2] || was[3] !== rect[3]) {
                this.rects[L.name] = rect.slice();
                cr.set(ref, { x: rect[0], y: rect[1], w: rect[2], h: rect[3] });
                this.messages++;
                delete sent.u_box;
            }
            for (const name in u) {
                if (!sendable[name]) continue;           // a name the shader does not declare (or a sampler) is not sent
                const v = u[name], old = sent[name];
                let same = !force && !!old && old.length === v.length;
                for (let k = 0; same && k < v.length; k++) same = old[k] === q3(v[k]);
                if (same) continue;
                const vals = v.map(q3);
                sent[name] = vals;
                cr.uniform(ref, name, vals);
                this.messages++;
            }
        }
    }

    // ------------------------------------------------------------------------------------------ status for the app's page
    status() {
        if (this.state === 'off') return this.reason;
        if (this.state === 'failed') return 'OFF (fail-safe): ' + this.reason + '. BMW\'s own cluster is showing. Press Show to try again.' + (this.auto.retry && this.settings.get('autoShow') === true ? ' (It shows by itself when the car is ready.)' : '');
        if (this.state === 'connecting') return this.reason;
        const m = this.model;
        const sig = this.sig;
        const bad = ['rpm', 'speed'].filter((k) => !sig.sig(k).valid);
        return 'SHOWING ' + m.mode + (this.settings.get('modeSource') === 'manual' ? ' (manual)' : ' (follows the car)') +
            (bad.length ? ' | no data: ' + bad.join(', ') : '') + (this.deadman.ok ? '' : ' | deadman unavailable') + (this._givingWay() ? ' | giving way to ' + (this.ccAside ? 'a message of BMW\'s' : ASSIST_SLOTS.indexOf(this.popup.slot) >= 0 ? 'BMW\'s assisted driving view' : 'a BMW pop-up') : '') + (this.cc.proven() ? '' : ' | BMW\'s messages: none read from this car yet') + (this.infoOn ? '' : ' | no info block' + (this.settings.get('info') === false ? ' (off)' : this.textOn ? ' (from the next Show)' : ' (no text layers)')) +
            (Object.keys(this.layerState).some((r) => this.layerState[r] !== 'shown') ? ' | layers: ' + Object.keys(this.layerState).filter((r) => this.layerState[r] !== 'shown').map((r) => (this._nameOf(Number(r)) || r) + '=' + this.layerState[r]).join(' ') : '');
    }

    /** One line for the app's page: what the car delivers right now ('--' = not valid, nothing is guessed). */
    /** One line for the log (every minute while showing, and when the app's Log view opens): what runs, how much it sends, what it reads. */
    health() {
        const m = this.model;
        let rss = 0;
        try { rss = Math.round(process.memoryUsage().rss / 1048576); } catch (e) { /* no process info */ }
        return 'health: ' + this.state + ', mode ' + m.mode + ', ' + this.layers.length + ' layers + ' + this.texts.length + ' text, frames ' + this.frames +
            ', messages ' + this.messages + ', pop-ups ' + this.popup.count + ', fail-safes ' + this.failCount + ', deadman ' + (this.deadman.armed ? 'on' : 'off') +
            ', text layers ' + (this.textOn ? 'yes' : 'no') + ', rss ' + rss + ' MB, BC presses ' + this.bc.presses + (this.bc.longs ? ' (+' + this.bc.longs + ' long)' : '') +
            ' [' + this.model.pagesText() + '] | ' + this.signalsLine() + ' | ' + this.warmLine() +
            ' | turn box ' + (this.turnRow === null ? 'not read' : this.turnRow ? this.turnRow.slice(0, 160) : 'no row') + ' | ' + this.route.status() + ' | ' + this.map.status() + ' | ' + this.cc.status();
    }

    /** 0.16.2 (the owner: the rpm's and the speed's runners were not smooth): a line a minute with the frames' own pace since the last one
     *  (how many, the longest gap between two, how many over 50 and 100 ms, the longest frame's work), how the car sent the rpm and the speed
     *  over the last minute (samples, their usual gap, the longest) and how far the bars run behind the samples (shared/nsk_model.js Follow). */
    smoothness() {
        const tk = this.tk, a = (k) => { const r = this.sig.arrivals(k, HEALTH_MS); return k + ' ' + r.n + ' samples (usual gap ' + (r.usual === null ? '--' : r.usual + ' ms') + ', longest ' + (r.max === null ? '--' : r.max + ' ms') + ')'; };
        return 'smoothness: frames ' + tk.n + ' (longest gap ' + tk.gapMax + ' ms, over 50 ms ' + tk.over50 + ', over 100 ms ' + tk.over100 + ', longest work ' + tk.workMax + ' ms) | car ' +
            a('rpm') + ', ' + a('speed') + ' | bars run ' + Math.round(this.model.rpmF.len) + ' / ' + Math.round(this.model.speedF.len) + ' ms behind';
    }

    signalsLine() {
        const i = this.sig.read();
        const f = (v, u) => (v === null || v === undefined ? '--' : String(Math.round(v)) + (u || ''));
        return 'rpm ' + f(i.rpm) + '  speed ' + f(i.speed) + '  oil ' + f(i.oil, ' C') + '  coolant ' + f(i.coolant, ' C') +
            '  gear ' + (i.stage === null ? '--' : i.stage + (i.stage === 'D' && i.gear ? i.gear : '')) + '  drive mode ' + (i.driveMode === null ? '--' : i.driveMode) +
            '  torque ' + f(i.torque, ' Nm') + '  gearbox oil ' + f(i.gearbox, ' C') + '  state ' + this.vs.text();
    }

    /** The warm-up / turbo cool-down line's state (0.8.0), for the log: what it shows, the estimate, the turbo heat estimate. */
    warmLine() {
        const w = this.model.warm.state || {};
        const n = (v, d) => (typeof v === 'number' && isFinite(v) ? v.toFixed(d) : '--');
        return 'warm-up ' + (w.phase || 'none') + (w.text ? ' "' + w.text + '"' : '') + ', ready at ' + this.model.oilReady() + ' C, eta ' + n(w.eta, 1) + ' min, turbo heat ' +
            n(w.heat, 2) + ', cool-down ' + n(w.left, 0) + ' s' + (this.settings.get('warmup') === false ? ' (line off)' : '');
    }

    snapshot() {
        return { state: this.state, reason: this.reason, layers: this.refs.slice(), texts: this.texts.map((t) => t.ref), font: this.fontRef, fontM: this.fontRefM, assets: Object.assign({}, this.assetRefs),
            frames: this.frames, messages: this.messages, hello: this.hello, mode: this.model.mode, failCount: this.failCount };
    }
}

NskEngine.LAYERS = LAYERS;
module.exports = NskEngine;
