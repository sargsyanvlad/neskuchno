'use strict';

// Exactly one producer draws the video under our layers. The service can
// accept a host even with no phone connected. Only open the window after
// we also see a known panel video actually advance in renderer status.
// Status format: cluster-render Server::format_status / VideoLayer::stats.
const BOX = Object.freeze([168, 220, 408, 180]);   // HORIZON left card, aspect ratio 1088:480
const REPORT_MS = 1750;                           // engine polls every 500 ms
const CHANGE_MS = 3000;
const ROW = /^layer (\d+) video of (waze-on-cluster|vlad_carplay_map) on panel, [^:\r\n]+: shown(?: - [^\r\n]*)?\r?\n  (\d+) sent,/gm;

function sample(text) {
    ROW.lastIndex = 0;
    const m = ROW.exec(text);
    // A composite, no per-layer counters, unknown format, or two known
    // sources at once cannot establish which frames occupy the window.
    if (!m || ROW.exec(text) || !Number.isSafeInteger(+m[3])) return null;
    return { key: m[2] + '/' + m[1], sent: +m[3] };
}

class MapWindow {
    constructor(cr, hello) {
        this.cr = cr;
        this.supported = hello.host_layers === 1 && hello.host_hide === 1 &&
            /(^|,)map:1088x480(,|$)/.test(hello.targets || '') && typeof cr.host === 'function';
        this.mode = 'off';
        this.live = false;
        this.forget();
    }

    forget() {
        this.prev = null;
        this.report = this.changed = null;
    }

    hosting(target, ev) {
        if (target !== 'map' || ev.into !== 'panel' || this.mode === 'off') return;
        this.live = ev.state === 'live';
        if (!this.live) this.forget();
    }

    status(text, now) {
        if (!this.live || this.mode !== 'show') return;
        const next = sample(text);
        if (!next) return this.forget();
        if (!this.prev || next.key !== this.prev.key || next.sent < this.prev.sent ||
            now < this.report || now - this.report > REPORT_MS) this.changed = null;
        else if (next.sent > this.prev.sent) this.changed = now;
        this.prev = next;
        this.report = now;
    }

    request(mode) {
        if (this.mode === mode) return;
        this.mode = mode;
        this.forget();
        if (mode === 'off') {
            this.live = false;
            this.cr.unhost('map');
        } else {
            // A popup changes placement without releasing the map to the
            // stock slot. 'live' may not be re-sent if ownership stayed put.
            const hide = mode === 'hide';
            this.cr.host('panel', { target: 'map', x: BOX[0], y: BOX[1], w: BOX[2], h: BOX[3], shown: !hide, hide: hide });
        }
    }

    step(now, enabled, model, yielding) {
        const eligible = this.supported && enabled && model.to.key === 'hz' &&
            model.morphT === 1 && !model.startupActive() && model.reveal === 1;
        this.request(!eligible ? 'off' : yielding || model.vis < 1 ? 'hide' : 'show');
        if (this.report !== null && (now < this.report || now - this.report > REPORT_MS)) this.forget();
        return this.live && this.mode === 'show' && this.changed !== null &&
            now >= this.changed && now - this.changed <= CHANGE_MS ? BOX : null;
    }

    summary() {
        if (!this.supported) return 'hosting unavailable';
        return this.mode + (this.live ? ' live' : '') + (this.prev ? ' ' + this.prev.key + ' sent=' + this.prev.sent : '');
    }
}

module.exports = { MapWindow, BOX, sample };
