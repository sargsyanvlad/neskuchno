'use strict';
/**
 * nsk_engine.js - Neskuchno: draws the Neskuchno instrument cluster on the 1920x720 "panel" target through cluster-render.
 *
 * What it does: while SHOWN, six effect layers (shared/nsk_shaders.js, built from shaders/*.glsl) and two small R8 assets
 * (the glyph atlas and a grain tile, shared/nsk_atlas.js) are on the panel; every 33 ms the model (shared/nsk_model.js)
 * turns the car's signals (shared/nsk_signals.js, read-only) into uniforms and only the changed ones are sent.
 *
 * What it never does: write to the car (no CAN / diagnostic / SOME/IP method or setter; reads only), show a made-up
 * warning, hide or mimic a factory warning, paint the bottom telltale strip (y >= 652), or draw anything on its own after
 * a boot: the state at every start is OFF until the user presses Show.
 *
 * Fail-safe (docs/SAFETY.md maps every line of this to a rule):
 *   - state 'off' | 'connecting' | 'on' | 'failed'. In 'failed' nothing is drawn and nothing retries; only the user's Show
 *     (a new connection, a new hello check) leaves it.
 *   - failSafe(reason) drops every layer and asset, closes the socket (the client's auto-reconnect and layer replay are
 *     stopped: close() sets it closed) and stays off. It is called on: a refused op, a layer 'error', the hello not offering
 *     what we need, the connection lost, the panel target disabled, VehicleState (the car switching off / drive readiness
 *     ending), no answer from cluster-render within 5 s, any exception in the tick, and the engine's own stop().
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

const TICK_MS = 33;
const CONNECT_TIMEOUT_MS = 5000;
const DEADMAN_KEYS = '0:1 4200:1 5000:0';
const DEADMAN_REARM_MS = 2500;
const LAYERS = [                       // draw order = z
    { name: 'bg', shader: 'bg', samplers: { u_grain: 'grain' } },
    { name: 'dial_l', shader: 'dial', samplers: { u_font: 'atlas' } },
    { name: 'dial_r', shader: 'dial', samplers: { u_font: 'atlas' } },
    { name: 'temps', shader: 'temps', samplers: { u_font: 'atlas' } },
    { name: 'read', shader: 'read', samplers: { u_font: 'atlas' } },
    { name: 'gear', shader: 'gear', samplers: { u_font: 'atlas' } },
];
const MAX_LAYERS = 64, MAX_ASSETS = 15;     // the budgets of the brief (the service's: 64 / 96 layers, 16 / 32 assets)

const q3 = (v) => (typeof v === 'number' && isFinite(v) ? Math.round(v * 1000) / 1000 : 0);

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
        this.now = d.now || Date.now;
        this.tickMs = d.tickMs || TICK_MS;
        this.connectTimeoutMs = d.connectTimeoutMs || CONNECT_TIMEOUT_MS;
        const cfg = (ctx.spec && ctx.spec.config) || {};
        // NSK_BENCH_SOCKET only counts together with NSK_BENCH=1: the bench's mock; it is never set on the car
        const benchSock = process.env.NSK_BENCH === '1' ? process.env.NSK_BENCH_SOCKET : null;
        this.socketPath = d.socketPath || benchSock || cfg.socketPath || DEFAULT_PATH;
        this.appId = (ctx.spec && ctx.spec.id) || 'neskuchno';

        this.state = 'off';
        this.reason = 'Press Show to draw the Neskuchno cluster';
        this.cr = null;
        this.hello = null;
        this.refs = [];                 // layer refs in LAYERS order
        this.assetRefs = {};
        this.layerState = {};
        this.sent = {};                 // layer name -> { uniform -> string }
        this.rects = {};                // layer name -> last sent rect key
        this.anim = {};                 // layer ref -> deadman animation id
        this.deadman = { ok: true, armed: false };
        this.timer = null;
        this.rearm = null;
        this.connectTimer = null;
        this.last = 0;
        this.frames = 0;
        this.messages = 0;
        this.failCount = 0;
        this.model = new NskModel(atlas.meta, this._modelCfg());

        this.vs = new VehicleState(this.log, () => this._vehicleChanged());
        this.sig = new Signals({ signals: ctx.signals, log: this.log }, { now: this.now, limits: d.limits, onVehicleCondition: (v) => this.vs.feed(v) });
        this.stopped = false;
        this.settings.onChange(() => this._settingsChanged());
    }

    // ------------------------------------------------------------------------------------------ lifecycle
    /** Start reading signals (read-only). Draws nothing: the state stays 'off' until show(). */
    start() {
        this.log.info('Neskuchno started: state off, nothing is drawn until Show');
        return this.sig.start().then(() => undefined, (e) => this.log.warn('signals: ' + (e && e.message || e)));
    }

    stop() {
        this.stopped = true;
        try { this._teardown('off', 'engine stopped'); } catch (e) { /* exiting */ }
        this.sig.stop();
        this.vs.stop();
    }

    _num(key, dflt) { const v = Number(this.settings.get(key)); return isFinite(v) ? v : dflt; }

    _modelCfg() {
        const s = this.settings;
        return {
            modeSource: s.get('modeSource') === 'manual' ? 'manual' : 'auto',
            manualMode: String(s.get('manualMode') || 'COMFORT'),
            indBase: s.get('indBase') || 'COMFORT',
            indAccent: s.get('indAccent') || 'violet',
            dayNight: s.get('dayNight') || 'auto',
            nightStealth: s.get('nightStealth') === true,
            brightness: this._num('brightness', 100),
            ceiling: this._num('ceiling', 6500),
            rpmMax: this._num('rpmMax', 7000),
            shiftBefore: this._num('shiftBefore', 400),
            predictive: s.get('predictive') !== false,
        };
    }

    _settingsChanged() {
        try {
            this.model.configure(this._modelCfg());
            if (this.settings.get('replayStart') === true) {
                this.settings.set('replayStart', false);
                this.replayStartup();
            }
        } catch (e) { this.log.warn('settings: ' + (e && e.message || e)); }
    }

    // ------------------------------------------------------------------------------------------ show / hide
    /** The user pressed Show. Returns { ok, msg }. */
    show() {
        if (this.stopped) return { ok: false, msg: 'stopped' };
        if (this.state === 'on' || this.state === 'connecting') return { ok: true, msg: this.status() };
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
            const cr = new this.Client(this.appId, this.socketPath);
            this.cr = cr;
            // keep the service's hello as it came (the client keeps only parts of it): it goes to the log for the parked test
            const orig = cr._event;
            const self = this;
            if (typeof orig === 'function') {
                cr._event = function (ev) {
                    if (ev && ev.ev === 'hello') self.hello = ev;
                    return orig.apply(this, arguments);
                };
            }
            cr.on('ready', () => this._onReady(cr));
            cr.on('disconnected', () => { if (this.cr === cr) this.failSafe('the connection to cluster-render was lost'); });
            cr.on('refused', (op, ref, reason, line) => this._onRefused(cr, op, ref, reason, line));
            cr.on('layer', (ref, st, reason) => this._onLayer(cr, ref, st, reason));
            cr.on('target', (name, st, holder, reason, guideDisabled, disabled) => this._onTarget(cr, name, st, holder, reason, disabled));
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
        this.log.info('hide: by the user');
        this._teardown('off', 'Hidden: BMW\'s own cluster is showing. Press Show to draw Neskuchno.');
        return { ok: true, msg: this.reason };
    }

    /** Anything that is not the user's Hide: drops everything, stays off until the user presses Show. */
    failSafe(reason) {
        this.failCount++;
        this.log.warn('FAIL-SAFE: ' + reason + ' -> all layers dropped, factory cluster restored, staying off');
        this._teardown('failed', reason);
    }

    _teardown(state, reason) {
        const cr = this.cr;
        if (this.timer) clearInterval(this.timer);
        if (this.rearm) clearInterval(this.rearm);
        if (this.connectTimer) clearTimeout(this.connectTimer);
        this.timer = this.rearm = this.connectTimer = null;
        this.cr = null;
        if (cr) {
            // layers first (an asset a layer samples cannot be dropped before it), then the assets; then the socket: the
            // service removes whatever is left of this connection when it closes
            try { this.refs.forEach((r) => { try { cr.drop(r); } catch (e) { /* gone */ } }); } catch (e) { /* gone */ }
            try { Object.keys(this.assetRefs).forEach((k) => { try { cr.drop(this.assetRefs[k]); } catch (e) { /* gone */ } }); } catch (e) { /* gone */ }
            try { cr.removeAllListeners(); cr.on('error', () => {}); } catch (e) { /* gone */ }
            try { cr.close(); } catch (e) { /* gone */ }
        }
        this.refs = [];
        this.assetRefs = {};
        this.layerState = {};
        this.sent = {};
        this.rects = {};
        this.anim = {};
        this.state = state;
        this.reason = reason;
        this.frames = 0;
    }

    _vehicleChanged() {
        // the car switching off or drive readiness ending: drop what is up, stay off (no retry when it comes back)
        if (this.vs.drop() && (this.state === 'on' || this.state === 'connecting')) this.failSafe('the car is switching off (vehicle state ' + this.vs.text() + ')');
    }

    // ------------------------------------------------------------------------------------------ service events
    _onReady(cr) {
        if (this.cr !== cr || this.state !== 'connecting') return;
        if (this.connectTimer) { clearTimeout(this.connectTimer); this.connectTimer = null; }
        const h = this.hello || {};
        this.log.info('cluster-render hello: ' + JSON.stringify(h) + ' (client backend=' + cr.backend + ' targets=' + cr.targets + ')');
        const targets = String(h.targets !== undefined ? h.targets : cr.targets || '');
        const backend = String(h.backend !== undefined ? h.backend : cr.backend || '');
        if (backend !== 'id7') return this.failSafe('hello: backend is "' + backend + '", Neskuchno is made for iDrive 7 (id7)');
        if (!/(^|,)panel:1920x720(,|$)/.test(targets)) return this.failSafe('hello: no 1920x720 panel target (targets: ' + targets + ')');
        // every feature we use is part of the base protocol (effect layers, R8 assets, uniforms, animate); text layers (hello.text) and
        // hosting are NOT used. A service whose hello is missing entirely (old / odd build) is not trusted.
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
        this.failSafe('cluster-render refused ' + op + ': ' + reason);
    }

    _onLayer(cr, ref, st, reason) {
        if (this.cr !== cr) return;
        const name = this._nameOf(ref);
        if (this.layerState[ref] !== st) this.log.info('layer ' + (name || ref) + ' ' + st + (reason ? ': ' + reason : ''));
        this.layerState[ref] = st;
        if (st === 'error') this.failSafe('layer ' + (name || ref) + ' error: ' + reason);
    }

    _onTarget(cr, name, st, holder, reason, disabled) {
        if (this.cr !== cr) return;
        this.log.info('target ' + name + ' ' + st + (holder ? ' holder ' + holder : '') + (reason ? ' (' + reason + ')' : '') + (disabled ? ' DISABLED' : ''));
        if (name === 'panel' && disabled) this.failSafe('the panel target is disabled by cluster-render');
    }

    _nameOf(ref) { const i = this.refs.indexOf(ref); return i >= 0 ? LAYERS[i].name : null; }

    // ------------------------------------------------------------------------------------------ scene
    _build(cr) {
        if (LAYERS.length > MAX_LAYERS || 2 > MAX_ASSETS) throw new Error('budget');
        const a = cr.asset({ target: 'panel', format: 'r8', w: atlas.atlas.w, h: atlas.atlas.h, sampling: 'bilinear' });
        const g = cr.asset({ target: 'panel', format: 'r8', w: atlas.grain.w, h: atlas.grain.h, sampling: 'bilinear' });
        if (!a || !g) return this.failSafe('the assets were refused by the client');
        this.assetRefs = { atlas: a, grain: g };
        cr.pixels(a, null, atlas.atlas.bytes());
        cr.pixels(g, null, atlas.grain.bytes());
        // a first frame of the model so the first uniforms are real (a start-up animation may follow)
        this._stepModel(this.tickMs);
        this.refs = [];
        for (let i = 0; i < LAYERS.length; i++) {
            const L = LAYERS[i];
            const rect = this.model.rect(L.name);
            const ref = cr.effect({ target: 'panel', klass: 'content', z: i, x: rect[0], y: rect[1], w: rect[2], h: rect[3], fs: shaders.layers[L.shader].fs });
            if (!ref) return this.failSafe('the ' + L.name + ' layer was refused by the client');
            this.refs.push(ref);
            Object.keys(L.samplers).forEach((s) => cr.bind(ref, s, this.assetRefs[L.samplers[s]]));
            this.rects[L.name] = rect.join(',');
        }
        this.sent = {};
        LAYERS.forEach((L) => { this.sent[L.name] = {}; });
        this._pushUniforms(true);
        this.refs.forEach((ref) => cr.uniform(ref, 'u_a', [1]));     // u_a is 0 until it is set: every layer is opaque only from here
        this._startup();
        if (this._deadmanWanted()) this._armDeadman(true);
        else this.log.info('the render-side deadman is off in the settings');
        this.state = 'on';
        this.reason = 'Showing';
        this.last = this.now();
        this.timer = setInterval(() => this._tick(), this.tickMs);
        if (this.timer.unref) this.timer.unref();
        this.log.info('Neskuchno on the cluster: ' + LAYERS.length + ' layers, 2 assets, mode ' + this.model.mode);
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
        this.anim = {};
    }

    _armDeadman(first) {
        const cr = this.cr;
        if (!cr) return;
        this.refs.forEach((ref) => {
            if (!this.deadman.ok) return;
            const id = cr.animate(ref, { property: 'uniform', name: 'u_a', keys: DEADMAN_KEYS, loop: false, anim: this.anim[ref] || 0 });
            if (id) this.anim[ref] = id;
        });
        this.deadman.armed = true;
        if (first) {
            this.rearm = setInterval(() => { try { if (this.state === 'on') this._armDeadman(false); } catch (e) { this.log.warn('deadman: ' + (e && e.message || e)); } }, DEADMAN_REARM_MS);
            if (this.rearm.unref) this.rearm.unref();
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
        this.model.step(dt, this.sig.read());
        // a sweep is only ever at a standstill in P: if the car moves or leaves P during it, it ends at once
        const s = this.model.startup;
        if (s.on && s.sweep && !this._standstill(this.sig.read())) { s.sweep = false; this.log.info('start-up sweep ended early (the car is not parked)'); }
    }

    _tick() {
        if (this.state !== 'on' || !this.cr) return;
        try {
            const t = this.now();
            const dt = Math.min(250, Math.max(1, t - this.last));
            this.last = t;
            if (this.vs.drop()) return this.failSafe('the car is switching off (vehicle state ' + this.vs.text() + ')');
            this._stepModel(dt);
            this._pushUniforms(false);
            this.frames++;
        } catch (e) {
            this.failSafe('exception in the draw loop: ' + (e && e.stack || e));
        }
    }

    /** Send the uniforms that changed since last time (all of them with force). Rect changes go with cr.set. */
    _pushUniforms(force) {
        const cr = this.cr;
        if (!cr) return;
        LAYERS.forEach((L, i) => {
            const ref = this.refs[i];
            if (!ref) return;
            const u = this.model.uniforms(L.name);
            const decl = shaders.layers[L.shader].uniforms;
            const have = {};
            decl.forEach((d) => { have[d.name] = d; });
            const rect = this.model.rect(L.name);
            const rk = rect.join(',');
            if (this.rects[L.name] !== rk) {
                this.rects[L.name] = rk;
                cr.set(ref, { x: rect[0], y: rect[1], w: rect[2], h: rect[3] });
                this.messages++;
                delete this.sent[L.name].u_box;
            }
            Object.keys(u).forEach((name) => {
                if (!have[name] || have[name].type === 'sampler2D') return;      // a name the shader does not declare is not sent
                const vals = u[name].map(q3);
                const key = vals.join(' ');
                if (!force && this.sent[L.name][name] === key) return;
                this.sent[L.name][name] = key;
                cr.uniform(ref, name, vals);
                this.messages++;
            });
        });
    }

    // ------------------------------------------------------------------------------------------ status for the app's page
    status() {
        if (this.state === 'off') return this.reason;
        if (this.state === 'failed') return 'OFF (fail-safe): ' + this.reason + '. BMW\'s own cluster is showing. Press Show to try again.';
        if (this.state === 'connecting') return this.reason;
        const m = this.model;
        const sig = this.sig;
        const bad = ['rpm', 'speed'].filter((k) => !sig.sig(k).valid);
        return 'SHOWING ' + m.mode + (this.settings.get('modeSource') === 'manual' ? ' (manual)' : ' (follows the car)') +
            (bad.length ? ' | no data: ' + bad.join(', ') : '') + (this.deadman.ok ? '' : ' | deadman unavailable') +
            (Object.keys(this.layerState).some((r) => this.layerState[r] !== 'shown') ? ' | layers: ' + Object.keys(this.layerState).map((r) => (this._nameOf(Number(r)) || r) + '=' + this.layerState[r]).join(' ') : '');
    }

    /** One line for the app's page: what the car delivers right now ('--' = not valid, nothing is guessed). */
    signalsLine() {
        const i = this.sig.read();
        const f = (v, u) => (v === null || v === undefined ? '--' : String(Math.round(v)) + (u || ''));
        return 'rpm ' + f(i.rpm) + '  speed ' + f(i.speed) + '  oil ' + f(i.oil, ' C') + '  coolant ' + f(i.coolant, ' C') +
            '  gear ' + (i.stage === null ? '--' : i.stage + (i.stage === 'D' && i.gear ? i.gear : '')) + '  drive mode ' + (i.driveMode === null ? '--' : i.driveMode) +
            '  state ' + this.vs.text();
    }

    snapshot() {
        return { state: this.state, reason: this.reason, layers: this.refs.slice(), assets: Object.assign({}, this.assetRefs), frames: this.frames, messages: this.messages, hello: this.hello, mode: this.model.mode, failCount: this.failCount };
    }
}

NskEngine.LAYERS = LAYERS;
module.exports = NskEngine;
