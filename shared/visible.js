'use strict';
/**
 * visible.js - what the driver can see of the 1920x720 cluster panel, and the zones BMW's own cluster keeps for itself.
 * One source of truth for the layout test (test/layout.test.js), the offline previews and the docs. Numbers: the hood
 * profile measured from car photos (Nov 5 2026, as used by the tach-styles project, MIT, adapted), and the factory zones from
 * the project brief and ALMSTRA's RENDERER.md "reserved zones" (read for facts only).
 *
 * "Zone" = BMW draws something of its own there. Two kinds since 0.3.0 (after the first run on the car, Dec 1 2026), a third since 0.23.1:
 *   - NEVER_PAINT: BMW's bottom strip (range, clock, drive mode, the gear letter) and the belt lamp. No layer paints there, so the
 *     gear letter is never covered and the KOMBI never draws its fallback gear box.
 *   - NO_READING: places where the driver may not see, or BMW has something of its own: no reading of ours there.
 *   - LAMPS (0.23.1): the panel's upper sides, outside the outer line of BMW's own dials, where BMW's cluster lights its lamps: AUTO H and PARK
 *     on the right, the lane departure warning, the brake's and the ABS's on the left. NO layer of ours covers them (lampAt). Until 0.23.0 this
 *     file said that BMW draws its telltales over our panel, so our background may pass under them. On this car that is wrong for these lamps:
 *     the owner's photos of Dec 7 2026, a minute apart, have AUTO H and PARK on the factory cluster and neither under our M look, and on
 *     Dec 29 2026 the owner said the same of PARK, Auto Hold and the lane departure warning, in several looks.
 *   - MESSAGES: the box BMW's cluster draws its own Check Control messages in, and their mark, on another car's photos (a G20's; its place on this car
 *     is not measured). Our layers cover its upper half, BMW's strip below them shows the lower one: a message was cut in two (the owner, Dec 29 2026).
 *     Since 0.24.0 the look says the message itself, whole, on a card of its own (nsk_model.js MSG, the msg layer), and the box's lower half in the strip is
 *     covered in black, between BMW's clock and its drive mode, only while that card shows: the one exception to NEVER_PAINT (SAFETY.md rule 5).
 * 0.2.x cut three windows into the background (top cowl, "gear bracket", "eDrive box"). Those rectangles were measured by another
 * project on a G05 xDrive45e (a plug-in hybrid); on this car they showed bits of BMW's own gauges and nothing useful, and BMW's
 * media / trip widget cannot be shown through a window at all (the KOMBI takes it off screen while the panel is up). So the
 * background is whole now and the gear bracket is not a zone any more (Neskuchno's own info block sits there).
 *
 * Plain Node 8: no optional chaining, no ??, no object spread.
 */
const W = 1920, H = 720;

/** Factory zones [x0, y0, x1, y1]. */
const ZONES = {
    cowl: [730, 0, 1190, 128],              // top centre under the driver camera: kept free of readings
    lamps: [1770, 170, 1920, 265],          // the AUTO H / PARK lamps on the right edge (AUTO H x 1774..1871, y 175..205, PARK x 1835..1905, y 220..249 on the owner's photo)
    bottomStrip: [560, 652, 1520, 720],     // telltale strip (BMW's own strip is y 660..720 over the whole width)
    bottomFull: [0, 660, 1920, 720],
    belt: [587, 663, 626, 700],             // seat-belt light
};
/** No layer paints here at all. */
const NEVER_PAINT = ['bottomStrip', 'bottomFull', 'belt'];
/** No reading layer paints here (the background and the looks' scale layers may). */
const NO_READING = ['cowl', 'lamps'];

/** Where BMW's cluster lights its lamps (0.23.1): y0..y1, from `x0` px either side of the panel's middle, or outside its own dials' outer line, a
 *  parabola: half - bend (y - mid)^2 px either side of it (the line on the owner's photo of the factory cluster, 2 px out: its outer edge 880 px). shaders/common.glsl
 *  lamps() clears it in the layers that reach it (test/model.test.js holds the two together). */
const LAMPS = { y0: 112, y1: 420, x0: 765, half: 882, bend: 0.0033, mid: 355 };
function lampAt(x, y) {
    const L = LAMPS, d = Math.abs(x - W / 2);
    return y >= L.y0 && y <= L.y1 && d >= L.x0 && d >= L.half - L.bend * (y - L.mid) * (y - L.mid);
}
/** BMW's own messages: their box and the mark at its top right corner. */
const MESSAGES = { box: [705, 601, 1228, 720], mark: [1230, 592, 1272, 630] };
/** What BMW's strip shows beside that box, on the owner's photos (x): the clock's right end, the belt lamp, the drive mode's left end, the gear's letter. */
const STRIP = { clock: 441, belt: [587, 626], drive: 1226, gear: 1398 };

/** The first visible y at x: the hood curve (measured, linear between points). */
const HOOD = [
    [0, 273], [100, 138], [200, 85], [300, 57], [400, 36], [500, 21], [600, 18], [700, 12], [800, 3], [900, 2],
    [1000, 1], [1100, 2], [1200, 5], [1300, 10], [1400, 19], [1500, 37], [1600, 67], [1700, 84], [1800, 128], [1900, 196],
    [1920, 240],
];
function hoodY(x) {
    if (x <= HOOD[0][0]) return HOOD[0][1];
    for (let i = 1; i < HOOD.length; i++) {
        if (x <= HOOD[i][0]) {
            const a = HOOD[i - 1], b = HOOD[i];
            return a[1] + (b[1] - a[1]) * (x - a[0]) / (b[0] - a[0]);
        }
    }
    return HOOD[HOOD.length - 1][1];
}
/** The slanted bezel corners: nothing above y = 217 - 0.55 * min(x, 1920 - x) is visible. */
function cornerY(x) { return 217 - 0.55 * Math.min(x, W - x); }
/** The first visible y at x: the lower of the two limits is not enough, the driver sees below BOTH, so take the larger. */
function visibleFromY(x) { return Math.max(hoodY(x), cornerY(x), 0); }

function inRect(x, y, r, pad) {
    const p = pad || 0;
    return x >= r[0] - p && x <= r[2] + p && y >= r[1] - p && y <= r[3] + p;
}
/** Which factory zones a point is in (names). */
function zonesAt(x, y, pad) {
    return Object.keys(ZONES).filter((k) => inRect(x, y, ZONES[k], pad));
}

module.exports = { W, H, ZONES, NEVER_PAINT, NO_READING, LAMPS, lampAt, MESSAGES, STRIP, HOOD, hoodY, cornerY, visibleFromY, inRect, zonesAt };
