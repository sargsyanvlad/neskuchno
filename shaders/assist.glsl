// Neskuchno: the driving assistants (0.9.0; the owner: the cruise control and the lane keeping were not shown, the panel covers BMW's own
// marks). Neskuchno's own drawing: the cruise control's symbol, a small speedometer (an open arc and a needle; green while the cruise control
// holds the speed, grey in standby; the speed limiter's with a stop bar at the needle's tip, white), the speed limit sign (a white disc in a
// red ring) and the lane keeping (a steering wheel between two lane lines, each green or grey, solid or dashed, as the car's own).
// The set speed and the sign's number are text layers. Small and without a loop or a texture read; a 1 px rectangle while none shows.
// POKER (0.18.0, redrawn after the owner's picture; its cards and chips in lines from 0.16.0 to 0.17.3): its dials' casino chips in this
// layer too (eight round each dial on its band, ivory with a bevel and a club, a soft shadow), the drive mode's box (an elongated hexagon
// over the cards, its red edge glowing, red lines either side fading outwards) and the separators of the row under the dials; skipped while
// its alpha is 0. Its sign, cruise control and lane keeping are every look's (shared/nsk_model.js's PK).
uniform vec4 u_sa;   // the sign: x, y of its middle, radius, alpha (0: none)
uniform vec4 u_ca;   // the symbol: x, y of its middle, radius, alpha (0: none)
uniform vec4 u_cc;   // the symbol's colour (rgb), 1: the speed limiter's stop bar
uniform vec4 u_la;   // the lane keeping: x, y of its middle, half height, alpha (0: none)
uniform vec4 u_lc;   // the left lane line's colour (rgb), -1: none, 0: solid, 1: dashed
uniform vec4 u_rc;   // the right one's
uniform vec4 u_wc;   // the steering wheel's colour (rgb), alpha (0: none)
uniform vec4 u_pk;   // POKER (0.18.0): its alpha, 1 its cards' icons (the gauges' page), -, -

// POKER: a club's distance in px (q: px from its middle, y down; s: its size, the leaves' tops at -0.46 s, the stem's foot at 0.5 s)
float club(vec2 q, float s) {
    vec2 u = q / s, a = vec2(abs(u.x), u.y);
    return min(min(length(u - vec2(0.0, -0.25)), length(vec2(a.x - 0.23, u.y - 0.02))) - 0.21, max(a.x - 0.04 - max(u.y - 0.12, 0.0) * 0.35, abs(u.y - 0.3) - 0.2)) * s;
}
// POKER: the distance from q to the segment a b
float seg(vec2 q, vec2 a, vec2 b) { vec2 e = b - a; return length(q - a - e * clamp(dot(q - a, e) / dot(e, e), 0.0, 1.0)); }
// POKER: the chip nearer p (on the dial nearer it, at the nearest eighth round), the drive mode's box, the row's separators
vec4 poker(vec2 p) {
    vec4 acc = vec4(0.0);
    vec3 rd = vec3(0.93, 0.1, 0.07);
    vec2 q = p - vec2(p.x < 960.0 ? 393.0 : 1527.0, 334.0);
    float i = floor(atan(q.x, -q.y) / 0.7854 + 0.5) * 0.7854;
    vec2 n = vec2(sin(i), -cos(i)), c = q - n * 237.5;
    float d = sdBox(vec2(atan(dot(q, vec2(-n.y, n.x)), dot(q, n)) * 237.5, length(q) - 237.5), vec2(52.0, 24.5), 7.0);     // curved with its ring
    put(acc, vec3(0.0), exp(-max(d, 0.0) / 3.5) * 0.6);
    put(acc, vec3(0.94, 0.92, 0.89) * mix(0.62, 1.0, sstep(0.0, -5.0, d)) * (0.93 - 0.1 * q.y / 262.0), cov(d));
    put(acc, vec3(0.5, 0.49, 0.48), cov(club(c, 22.0)) * 0.85);
    vec2 h = abs(p - vec2(960.0, 277.0));
    float b = max(h.y - 27.5, (h.x + h.y - 140.0) * 0.7071);
    put(acc, vec3(0.035, 0.012, 0.012), cov(b) * 0.9);
    put(acc, rd * mix(0.85, 1.2, step(277.0, p.y)), cov(abs(b) - 1.1) + exp(-abs(b) / 5.0) * 0.4);
    put(acc, rd, cov(abs(p.y - 279.0) - 1.3) * step(157.0, h.x) * sstep(275.0, 160.0, h.x));
    put(acc, vec3(0.4), cov(min(min(abs(p.x - 576.0), abs(p.x - 675.0)), abs(p.x - 1176.0)) - 0.6) * step(abs(p.y - 615.0), 15.0));
    // the icons in white lines: the oil's can, the boost's turbine, the coolant's thermometer over a wave (on the gauges' page), the fuel's pump
    float j = clamp(floor((p.x - 664.5) / 197.0), 0.0, 2.0), fu = step(520.0, p.y);
    vec2 o = p - mix(vec2(714.0 + 197.0 * j, 370.0), vec2(189.0, 615.0), fu);
    float ic = fu > 0.5 ? min(abs(sdBox(o - vec2(-3.0, 1.0), vec2(6.5, 10.5), 1.5)), seg(o, vec2(4.0, -2.0), vec2(9.0, 3.0))) - 1.2
        : j < 0.5 ? min(min(abs(sdBox(o - vec2(-3.0, 3.0), vec2(11.0, 5.5), 2.0)), seg(o, vec2(8.0, 1.0), vec2(19.0, -5.0))) - 1.0, length(o - vec2(20.0, 5.0)) - 1.8)
        : j < 1.5 ? min(min(abs(length(o) - 11.0), abs(length(o) - 4.5)), seg(o, vec2(0.0, -11.0), vec2(14.0, -11.0))) - 1.1
        : min(min(abs(seg(o, vec2(0.0, -12.0), vec2(0.0, 2.0)) - 2.5) - 1.0, length(o - vec2(0.0, 5.0)) - 4.5), abs(o.y - 13.0 - 1.6 * sin(o.x * 0.55)) - 0.9 + step(15.0, abs(o.x)) * 9.0);
    put(acc, vec3(0.92), cov(ic) * max(u_pk.y, fu));
    return acc;
}

void main() {
    vec2 px = u_box.xy + v_uv * u_box.zw, p = at(px);
    vec4 acc = vec4(0.0);
    if (u_pk.x > 0.0) acc = poker(p) * u_pk.x;
    // the sign: a soft shadow, the red ring, the white disc
    float d = length(p - u_sa.xy) - u_sa.z;
    put(acc, vec3(0.0), exp(-max(d, 0.0) / 5.0) * 0.55 * u_sa.w);
    put(acc, vec3(0.85, 0.08, 0.07), cov(d) * u_sa.w);
    put(acc, vec3(0.96), cov(d + u_sa.z * 0.19) * u_sa.w);
    // the symbol: an arc open at the bottom, a needle up to the right, its hub; the limiter's bar across the needle's tip
    vec2 q = p - u_ca.xy;
    float R = u_ca.z, r = length(q), a = atan(q.x, -q.y);
    float arc = cov(abs(r - R) - 1.1) * step(abs(a), 2.27);
    vec2 nd = vec2(0.643, -0.766), tq = q - nd * R * 0.8;
    float nl = cov(length(q - nd * clamp(dot(q, nd), 0.0, R * 0.78)) - 1.2) + cov(r - R * 0.16);
    float lb = cov(abs(dot(tq, nd)) - 1.3) * cov(abs(dot(tq, vec2(-nd.y, nd.x))) - R * 0.34) * u_cc.w;
    put(acc, u_cc.rgb, clamp(arc + nl + lb, 0.0, 1.0) * u_ca.w);
    // the lane keeping: two lane lines narrowing upwards (dashed where the car's are), the steering wheel between them
    vec2 l = p - u_la.xy;
    float S = u_la.z;
    vec2 m = vec2(abs(l.x), l.y), a0 = vec2(S * 0.95, S), ab = vec2(-S * 0.55, -2.0 * S);
    float h = clamp(dot(m - a0, ab) / dot(ab, ab), 0.0, 1.0);
    vec4 lc = l.x < 0.0 ? u_lc : u_rc;
    float ln = cov(length(m - a0 - ab * h) - 1.5) * step(0.0, lc.w) * mix(1.0, step(fract(h * 3.0 + 0.2), 0.6), lc.w);
    put(acc, lc.rgb, ln * u_la.w);
    vec2 w = l - vec2(0.0, S * 0.15);
    float W = S * 0.42, wr = length(w);
    float wh = cov(abs(wr - W) - 1.3) + (cov(abs(w.y) - 1.2) + cov(abs(w.x) - 1.2) * step(0.0, w.y)) * step(wr, W);
    put(acc, u_wc.rgb, clamp(wh, 0.0, 1.0) * u_wc.w * u_la.w);
    finish(acc, u_t.y * lamps(px) * (1.0 - u_t.x * sstep(650.0, 654.0, p.y)));      // (0.23.2: over a message the box's legs end softly, not at the strip)
}
