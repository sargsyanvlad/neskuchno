'use strict';
/**
 * make_page_preview.js - the app page's look picker (0.9.13) as the head unit's software path draws it: shared/nsk_picker.js on the
 * kit's recorder, played into the kit's canvas (kit/runtime/canvas.js), written as preview/page_picker*.png (1600 x 520, the part the
 * car shows outlined faintly).
 *
 *   node tools/make_page_preview.js
 */
const fs = require('fs');
const path = require('path');
const rec = require('../kit/runtime/record');
const { Canvas } = require('../kit/runtime/canvas');
const Picker = require('../shared/nsk_picker');

const ROOT = path.join(__dirname, '..');
const STATUS = 'cluster-render 0.8.18, text 1: 63 layers live, 2 fonts; give-way on; KOMBI slots read twice a second';
const SIGNALS = 'signals: rpm 1850, speed 118, gear D6, drive mode SPORT, oil 104, coolant 93, tyres 4, media, trip, range 412 km';
const CASES = [
    { file: 'page_picker.png', st: { sel: 'AUTO', pick: 'M', autoPick: 'M', on: 'M', word: 'SHOWING', wordCol: '#4fe08a', choice: 'AUTO: now M · follows the car', status: STATUS, signals: SIGNALS } },
    { file: 'page_picker_off.png', st: { sel: 'RING', pick: 'RING', autoPick: 'ID8M', on: null, word: 'OFF', wordCol: '#9aa7b8', choice: 'WHITE RING · my choice', status: 'BMW\'s own cluster is showing. Show draws Neskuchno.', signals: SIGNALS } },
];

function render(st) {
    const r = new rec.Recorder(1600, 520);
    Picker.draw(r, st, { choose: () => {}, setImage: rec.setImage });
    const cv = new Canvas(1600, 520);
    rec.play(r.words(), cv);
    // the part of the page the car shows (the kit's full-screen layout), outlined faintly
    const s = Picker.SHOWN;
    cv.strokeRoundRect(s.x, s.y, s.w, s.h, 0, 1, [255, 255, 255, 40]);
    return { cv, targets: r.targets };
}

if (require.main === module) {
    fs.mkdirSync(path.join(ROOT, 'preview'), { recursive: true });
    CASES.forEach((c) => {
        const out = render(c.st);
        fs.writeFileSync(path.join(ROOT, 'preview', c.file), out.cv.png());
        console.log('wrote preview/' + c.file + ' (' + out.targets.length + ' targets)');
    });
}

module.exports = { render, CASES };
