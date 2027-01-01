'use strict';
/**
 * mock_cluster.js - a stand-in for cluster-render's socket (protocol v1) for the bench and the automated tests.
 * MIT. It speaks the framing of shared/cluster_render_client.js (u32le length, u8 type 'J' JSON / 'F' frame) and
 * answers like the service for the ops Neskuchno uses: hello, layer (effect, text), asset, font, text, bind, uniform, set, animate,
 * stop, drop, status, host / unhost from layers (0.19.0), and asset frames. It is NOT the real service: it checks sizes, ref bookkeeping and the
 * limits it is told about, and it can be told to misbehave (refuse an op, send a layer error, drop the
 * connection, never answer the hello, leave out a hello field).
 *
 *   const m = new MockCluster({ path, hello: { text: 0 }, limits: { layers: 8 } });
 *   await m.start(); ... m.stop();
 *   m.ops            every JSON op received, in order: { t (ms since start), conn, op, ...fields }
 *   m.layers         ref -> { opts, uniforms, binds, anims, state, conn }
 *   m.assets         ref -> { opts, bytes: Buffer|null }
 *   m.refuse(op, reason, [times])      the next `times` (default 1) ops of that kind are answered with an error event
 *   m.send({ ev: ... }, [conn])        any event to one / every connection
 *   m.setLayerState(ref, state, reason)
 *   m.killConnections()                closes the sockets (the client sees a lost connection)
 *   m.silent = true                    never answers a hello
 *   m.noStatus = true                  never answers a status request
 *   m.display = 12                     the KOMBI's display up 12 s, in the status text as the service says it (-1: not up; undefined: no such line)
 */
const net = require('net');
const fs = require('fs');
const EventEmitter = require('events');

const DEFAULT_HELLO = {
    ev: 'hello', proto: 1, backend: 'id7', targets: 'map:1088x480,panel:1920x720,hud:800x480',
    repeat: 1, always_packed: 1, host_edge: 1, preload: 1, others_fps: 1, render_state: 1, samplers: 1, host_layers: 1, host_hide: 1,
    fresh_ms: 1, canvas: 1, curves: 1, nodes: 1, draw: 1, instances: 1, cube: 1, values: 1, text: 1, shm_frames: 1, scene_anim: 1, over_order: 1,
};
const DEFAULT_LIMITS = { layers: 64, allLayers: 96, assets: 16, allAssets: 32, pixelBytes: 16 * 1024 * 1024, shaderBytes: 65536, uniforms: 32 };

function message(type, body) {
    const m = Buffer.alloc(5 + body.length);
    m.writeUInt32LE(body.length + 1, 0);
    m[4] = type;
    body.copy(m, 5);
    return m;
}

/** The uniform declarations of a fragment shader: name -> type (only simple ones, as the packer writes them). */
function declaredUniforms(fs_) {
    const out = {};
    String(fs_).replace(/uniform\s+(?:(?:lowp|mediump|highp)\s+)?(\w+)\s+(\w+)(\[\d+\])?\s*;/g, (m, type, name) => { out[name] = type; return m; });
    return out;
}

class MockCluster extends EventEmitter {
    constructor(o) {
        super();
        const x = o || {};
        this.path = x.path;
        this.hello = Object.assign({}, DEFAULT_HELLO, x.hello || {});
        for (const k of Object.keys(this.hello)) if (this.hello[k] === undefined) delete this.hello[k];
        this.limits = Object.assign({}, DEFAULT_LIMITS, x.limits || {});
        this.silent = !!x.silent;
        this.noStatus = false;
        this.autoShow = x.autoShow !== false;
        this.server = null;
        this.conns = [];
        this.ops = [];
        this.layers = new Map();
        this.assets = new Map();
        this.fonts = new Map();
        this.slotTable = '';
        this.display = undefined;            // 0.25.1: the KOMBI's display in the status text: seconds up, -1 not up, undefined: no such line
        this.source = null;                  // 0.19.0: a map producer of another app (mapSource())
        this.hosted = null;                  // the host from layers of `map`: { conn, m }
        this.refusals = [];
        this.warnings = [];
        this.t0 = Date.now();
        this.nextConn = 1;
        this.bytesIn = 0;                    // every byte received from clients (messages and frames)
    }

    start() {
        return new Promise((resolve, reject) => {
            try { fs.unlinkSync(this.path); } catch (e) { /* none */ }
            this.t0 = Date.now();
            this.server = net.createServer((sock) => this._accept(sock));
            this.server.on('error', reject);
            this.server.listen(this.path, () => resolve(this));
        });
    }

    stop() {
        this.conns.forEach((c) => { try { c.sock.destroy(); } catch (e) { /* gone */ } });
        this.conns = [];
        return new Promise((resolve) => {
            if (!this.server) return resolve();
            this.server.close(() => { try { fs.unlinkSync(this.path); } catch (e) { /* gone */ } resolve(); });
        });
    }

    refuse(op, reason, times) { this.refusals.push({ op: op, reason: reason || 'refused by the mock', times: times === undefined ? 1 : times }); }

    send(ev, conn) {
        const buf = message(0x4a, Buffer.from(JSON.stringify(ev), 'utf8'));
        (conn ? [conn] : this.conns).forEach((c) => { try { c.sock.write(buf); } catch (e) { /* gone */ } });
    }

    setLayerState(ref, state, reason) {
        const l = this.layers.get(ref);
        if (l) l.state = state;
        this.send({ ev: 'layer', ref: ref, state: state, reason: reason || '' });
    }

    killConnections() { this.conns.slice().forEach((c) => c.sock.destroy()); }

    /** 0.19.0: another app's video on `map`, as Maps on cluster's: it follows a host into the panel (follows: false: an old client that does
     *  not) and its counters are in the status text. frame(): a new picture; repeat(): the same one again. Its state is what the test sets. */
    mapSource(o) {
        const s = Object.assign({ app: 'waze-on-cluster', state: 'shown', follows: true, sent: 1, same: 0 }, o || {});
        s.frame = () => { s.sent++; };
        s.repeat = () => { s.same++; };
        this.source = s;
        return s;
    }
    _sourceText() {
        const s = this.source;
        if (!s) return '';
        const into = this.hosted && s.follows ? this.hosted.m.into : 'map';
        return '\nlayer 900 video of ' + s.app + ' on ' + into + ', content z 0: ' + s.state + (s.state === 'waiting' ? ' - target parked: parked behind stock' : '') +
            '\n  ' + s.sent + ' sent, ' + s.same + ' unchanged, 0 within threshold, 0 superseded, 0 settled, 0 failed (0 refused), 9 KB, 1 whole, 0 partial, 0 rects, 0 packed, 0 back to exact, 0 budget holds';
    }

    /** ops of one kind, optionally for one ref */
    opsOf(op, ref) { return this.ops.filter((o) => o.op === op && (ref === undefined || o.ref === ref)); }

    /** Layers of one connection that are still up (not dropped). */
    liveLayers() { return Array.from(this.layers.entries()).filter((e) => e[1].state !== 'dropped').map((e) => e[0]); }

    pixelBytes() {
        let n = 0;
        this.assets.forEach((a) => { n += a.bytes ? a.bytes.length * 2 : 0; });
        return n;
    }

    _accept(sock) {
        const conn = { id: this.nextConn++, sock: sock, buf: Buffer.alloc(0), app: '', helloSeen: false };
        this.conns.push(conn);
        sock.on('error', () => {});
        sock.on('close', () => {
            this.conns = this.conns.filter((c) => c !== conn);
            if (this.hosted && this.hosted.conn === conn.id) this.hosted = null;       // a host ends with its connection
            // what a connection made goes with it
            this.layers.forEach((l, ref) => { if (l.conn === conn.id && l.state !== 'dropped') l.state = 'dropped'; });
            this.assets.forEach((a, ref) => { if (a.conn === conn.id) this.assets.delete(ref); });
            this.fonts.forEach((f, ref) => { if (f.conn === conn.id) this.fonts.delete(ref); });
            this.emit('closed', conn.id);
        });
        sock.on('data', (d) => {
            this.bytesIn += d.length;
            conn.buf = conn.buf.length ? Buffer.concat([conn.buf, d]) : d;
            let off = 0;
            while (conn.buf.length - off >= 5) {
                const len = conn.buf.readUInt32LE(off);
                if (conn.buf.length - off < 4 + len) break;
                const type = conn.buf[off + 4];
                const body = conn.buf.slice(off + 5, off + 4 + len);
                off += 4 + len;
                try {
                    if (type === 0x4a) this._json(conn, JSON.parse(body.toString('utf8')));
                    else if (type === 0x46) this._frame(conn, body);
                    else this.warnings.push('unknown message type ' + type);
                } catch (e) { this.warnings.push('bad message: ' + e.message); }
            }
            conn.buf = conn.buf.slice(off);
        });
    }

    _error(conn, m, reason) { this.send(Object.assign({ ev: 'error', op: m.op, ref: m.ref, reason: reason }, m.into ? { target: m.target, into: m.into } : {}), conn); }

    _json(conn, m) {
        this.ops.push(Object.assign({ t: Date.now() - this.t0, conn: conn.id }, m));
        this.emit('op', m, conn);
        if (m.op === 'hello') {
            conn.app = m.app;
            conn.helloSeen = true;
            if (!this.silent) this.send(this.hello, conn);
            return;
        }
        // a refusal asked for by a test
        const r = this.refusals.find((x) => x.op === m.op && x.times > 0);
        if (r) { r.times--; return this._error(conn, m, r.reason); }
        const L = this.limits;
        switch (m.op) {
        case 'font': {
            // PROTOCOL.md "Text": an r8 asset of this client's, a line height, a glyph table (0.3.0, the info block)
            const a = this.assets.get(m.asset);
            if (!a || a.conn !== conn.id || a.opts.format !== 'r8') return this._error(conn, m, "a font's atlas is an r8 asset");
            if (!(m.line >= 1 && m.line <= 2048) || typeof m.glyphs !== 'string' || !m.glyphs.length) return this._error(conn, m, 'a font needs line and glyphs');
            const bad = m.glyphs.split(' ').filter((g) => { const v = g.split(':')[1].split(',').map(Number); return v[0] + v[2] > a.opts.w || v[1] + v[3] > a.opts.h; });
            if (bad.length) return this._error(conn, m, 'glyph ' + bad[0].split(':')[0] + ': its box is outside the atlas');
            this.fonts.set(m.ref, { opts: m, conn: conn.id });
            return undefined;
        }
        case 'text': {
            const l = this.layers.get(m.ref);
            if (!l || l.opts.kind !== 'text') return this._error(conn, m, 'no such text layer');
            if (m.text !== undefined) { if (Buffer.byteLength(String(m.text)) > 1024) return this._error(conn, m, 'text is at most 1024 bytes of UTF-8'); l.text = String(m.text); }
            ['align', 'spacing', 'size', 'color'].forEach((k) => { if (m[k] !== undefined) l.opts[k] = m[k]; });
            return undefined;
        }
        case 'layer': {
            if (m.kind === 'text') {
                const mine = Array.from(this.layers.values()).filter((l) => l.conn === conn.id && l.state !== 'dropped').length;
                if (mine >= L.layers) return this._error(conn, m, 'too many layers');
                if (!this.fonts.has(m.font)) return this._error(conn, m, 'no such font');
                if (!(m.w > 0 && m.h > 0) || m.x < 0 || m.y < 0 || m.x + m.w > 1920 || m.y + m.h > 720) return this._error(conn, m, 'the layer runs off the target');
                if (!(m.max >= 1 && m.max <= 256)) return this._error(conn, m, 'max is 1 to 256');
                this.layers.set(m.ref, { opts: m, text: m.text === undefined ? '' : String(m.text), uniforms: {}, dropped: {}, binds: {}, anims: {}, state: 'created', conn: conn.id, decl: {} });
                if (this.autoShow) this.setLayerState(m.ref, 'shown');
                return undefined;
            }
            if (m.kind !== 'effect') return this._error(conn, m, 'the mock only takes effect and text layers');
            const mine = Array.from(this.layers.values()).filter((l) => l.conn === conn.id && l.state !== 'dropped').length;
            if (mine >= L.layers) return this._error(conn, m, 'too many layers');
            if (m.target !== 'panel') return this._error(conn, m, 'no such target ' + m.target);
            if (!(m.w > 0 && m.h > 0) || m.x < 0 || m.y < 0 || m.x + m.w > 1920 || m.y + m.h > 720) return this._error(conn, m, 'the layer runs off the target');
            if (typeof m.fs !== 'string' || !m.fs.length) return this._error(conn, m, 'no fragment shader');
            if (Buffer.byteLength(m.fs) > L.shaderBytes) return this._error(conn, m, 'shader too large');
            this.layers.set(m.ref, { opts: m, uniforms: {}, dropped: {}, binds: {}, anims: {}, state: 'created', conn: conn.id, decl: declaredUniforms(m.fs) });
            if (this.autoShow) this.setLayerState(m.ref, 'shown');
            return undefined;
        }
        case 'asset': {
            const mine = Array.from(this.assets.values()).filter((a) => a.conn === conn.id).length;
            if (mine >= L.assets) return this._error(conn, m, 'too many assets');
            if (!(m.w > 0 && m.h > 0 && m.w <= 2048 && m.h <= 2048) || (m.format !== 'r8' && m.format !== 'rgba8')) return this._error(conn, m, 'bad asset');
            this.assets.set(m.ref, { opts: m, bytes: null, conn: conn.id });
            return undefined;
        }
        case 'bind': {
            const l = this.layers.get(m.ref), a = this.assets.get(m.asset);
            if (!l || !a) return this._error(conn, m, 'bind: no such layer or asset');
            if (!l.decl[m.sampler]) return this._error(conn, m, 'the shader has no sampler ' + m.sampler);
            l.binds[m.sampler] = m.asset;
            return undefined;
        }
        case 'uniform': {
            const l = this.layers.get(m.ref);
            if (!l) return this._error(conn, m, 'no such layer');
            if (!l.decl[m.name]) { l.dropped[m.name] = true; return undefined; }       // "A name the shader does not have is dropped"
            const nums = String(m.v).split(' ').map(Number);
            const want = { float: 1, vec2: 2, vec3: 3, vec4: 4 }[l.decl[m.name]];
            if (!want || nums.length !== want || nums.some((n) => !isFinite(n))) return this._error(conn, m, 'uniform ' + m.name + ' wants ' + l.decl[m.name]);
            if (Object.keys(l.uniforms).length >= L.uniforms && !(m.name in l.uniforms)) return this._error(conn, m, 'too many uniforms');
            l.uniforms[m.name] = nums;
            l.uniformCount = (l.uniformCount || 0) + 1;
            return undefined;
        }
        case 'set': {
            const l = this.layers.get(m.ref);
            if (!l) return this._error(conn, m, 'no such layer');
            ['x', 'y', 'w', 'h', 'z', 'visible'].forEach((k) => { if (m[k] !== undefined) l.opts[k] = m[k]; });
            if (l.opts.x < 0 || l.opts.y < 0 || l.opts.x + l.opts.w > 1920 || l.opts.y + l.opts.h > 720) this.warnings.push('layer ' + m.ref + ' runs off the target after set');
            return undefined;
        }
        case 'animate': {
            const l = this.layers.get(m.ref);
            if (!l) return this._error(conn, m, 'no such layer');
            l.anims[m.anim] = m;
            return undefined;
        }
        case 'stop': {
            const l = this.layers.get(m.ref);
            if (l) delete l.anims[m.anim];
            return undefined;
        }
        case 'drop': {
            const l = this.layers.get(m.ref), a = this.assets.get(m.ref), f = this.fonts.get(m.ref);
            if (l) { l.state = 'dropped'; return undefined; }
            if (f) {
                if (Array.from(this.layers.values()).some((x) => x.state !== 'dropped' && x.opts.kind === 'text' && x.opts.font === m.ref)) return this._error(conn, m, 'font in use');
                this.fonts.delete(m.ref);
                return undefined;
            }
            if (a) {
                const used = Array.from(this.layers.values()).some((x) => x.state !== 'dropped' && Object.keys(x.binds).some((k) => x.binds[k] === m.ref));
                if (used) return this._error(conn, m, 'asset in use');
                if (Array.from(this.fonts.values()).some((x) => x.opts.asset === m.ref)) return this._error(conn, m, 'asset in use: a font draws from it');
                this.assets.delete(m.ref);
                return undefined;
            }
            return this._error(conn, m, 'no such ref');
        }
        case 'host':           // PROTOCOL.md "Hosting from layers"
            if (m.into !== 'panel' || m.target !== 'map' || !(m.w >= 64 && m.h >= 32)) return this._error(conn, m, 'bad host');
            this.hosted = { conn: conn.id, m: m };
            if (this.hostAnswer !== false) this.send({ ev: 'hosting', target: 'map', into: 'panel', state: 'live', reason: '', by: '' }, conn);
            return undefined;
        case 'unhost':
            this.hosted = null;
            return undefined;
        case 'status':
            // tests put the KOMBI's slot table rows here, as the service prints them: 'slot 0x202 status 2: 0x1000351 class 0 map 1'
            if (this.noStatus) return undefined;
            return this.send({ ev: 'status', text: 'mock: ' + this.liveLayers().length + ' layers' + (this.display === undefined ? '' : '\ndcsm: Dcsm2 ' +
                (this.display < 0 ? 'not available for 3 s' : 'available for ' + Math.floor(this.display) + ' s') + '; subscription: no answer yet') + (this.slotTable ? '\n' + this.slotTable : '') + this._sourceText() }, conn);
        default:
            this.warnings.push('op not known to the mock: ' + m.op);
            return this._error(conn, m, 'unknown op ' + m.op);
        }
    }

    _frame(conn, body) {
        const ref = body.readUInt32LE(0);
        const nrect = body.readUInt16LE(12);
        const px = body.slice(14 + nrect * 8);
        const a = this.assets.get(ref);
        if (!a) { this.warnings.push('frame for unknown asset ' + ref); return; }
        if (nrect === 0 && px.length !== a.opts.w * a.opts.h * (a.opts.format === 'r8' ? 1 : 4)) { this.send({ ev: 'error', op: 'frame', ref: ref, reason: 'frame size' }, conn); return; }
        a.bytes = Buffer.from(px);
        this.emit('frame', ref, px.length);
    }
}

module.exports = { MockCluster, DEFAULT_HELLO, DEFAULT_LIMITS, declaredUniforms };
