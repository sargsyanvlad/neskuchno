// Neskuchno: the driving assistants (0.9.0; the owner: the cruise control and the lane keeping were not shown, the panel covers BMW's own
// marks). Neskuchno's own drawing: the cruise control's symbol, a small speedometer (an open arc and a needle; green while the cruise control
// holds the speed, grey in standby; the speed limiter's with a stop bar at the needle's tip, white), the speed limit sign (a white disc in a
// red ring) and the lane keeping (a steering wheel between two lane lines, each green or grey, solid or dashed, as the car's own).
// The set speed and the sign's number are text layers. Small and without a loop or a texture read; a 1 px rectangle while none shows.
// POKER (0.16.0; in lines since 0.16.1): the sign and the cruise control as casino chips in lines (a red one; one in the cruise control's
// colour: a rim, eight notches, an inner ring round the number); and POKER's playing cards in this layer too, skipped while its alpha is 0,
// each an ivory outline over the table's black: the gear's card right of the pot (the gearbox's letter in its corner and the gear as its
// rank are text layers, the suit drawn here), the hand of the four tyres on the left (one suit each: spade, heart, diamond, club), two suits
// either side of the drive mode's name (its deck is the info layer's, under the route layer's arrow). The suits are outlines too.
uniform vec4 u_sa;   // the sign: x, y of its middle, radius, alpha (0: none)
uniform vec4 u_ca;   // the symbol: x, y of its middle, radius, alpha (0: none)
uniform vec4 u_cc;   // the symbol's colour (rgb), 1: the speed limiter's stop bar
uniform vec4 u_la;   // the lane keeping: x, y of its middle, half height, alpha (0: none)
uniform vec4 u_lc;   // the left lane line's colour (rgb), -1: none, 0: solid, 1: dashed
uniform vec4 u_rc;   // the right one's
uniform vec4 u_wc;   // the steering wheel's colour (rgb), alpha (0: none)
uniform vec4 u_pk;   // POKER (0.16.0): its cards' alpha, the gear card's suit (0 spade, 1 heart, 2 diamond, 3 club; -1 none), -, the drive mode's
                     // suits' distance from the middle (0: none)
uniform vec4 u_ap;   // POKER: 1 draws the sign and the cruise control as chips, -

// POKER's playing card in lines (q: px from its middle, h: its half size): the table's black inside, an ivory outline
void card(inout vec4 acc, vec2 q, vec2 h) {
    float d = sdBox(q, h, 9.0);
    put(acc, vec3(0.039, 0.035, 0.027), cov(d));
    put(acc, vec3(0.965, 0.945, 0.894), cov(abs(d) - 0.9));
}
// a heart, its tip at 0 and its top at y 1 (y up): the distance (Inigo Quilez's)
float heart(vec2 p) {
    if (p.y + p.x > 1.0) return length(p - vec2(0.25, 0.75)) - 0.35355;
    vec2 m = p - 0.5 * max(p.x + p.y, 0.0), t = p - vec2(0.0, 1.0);
    return sqrt(min(dot(t, t), dot(m, m))) * sign(p.x - p.y);
}
// a suit's outline at q (px from its middle, y down), s px tall: 0 spade, 1 heart, 2 diamond, 3 club (a spade is a heart upside down
// with a stem, a club three leaves with one); 1.6 px wide
float suit(vec2 q, float s, float k) {
    if (max(abs(q.x), abs(q.y)) > s || k < -0.5) return 0.0;
    vec2 u = q / s, a = vec2(abs(u.x), u.y);
    float z = k < 0.5 ? 1.25 : 1.08, h = heart(vec2(a.x, k < 0.5 ? u.y + 0.5 : 0.5 - u.y) * z) / z;
    float stem = max(a.x - 0.04 - max(u.y - 0.12, 0.0) * 0.35, abs(u.y - 0.3) - 0.2);
    float d = k < 0.5 ? min(h, stem) : k < 1.5 ? h : k < 2.5 ? (a.x * 0.52 + abs(u.y) * 0.37 - 0.19) * 1.56
        : min(min(length(u - vec2(0.0, -0.25)), length(vec2(a.x - 0.23, u.y - 0.02))) - 0.21, stem);
    return cov(abs(d * s) - 0.8);
}
// POKER: for each px the one card over it (the gear's; the hand's topmost: the one furthest right) and the one suit near it (the card's corner,
// or the drive mode's either side of its name)
vec4 poker(vec2 p) {
    vec4 acc = vec4(0.0);
    vec2 c = vec2(1353.0, 310.0), h = vec2(63.0, 90.0), sp = c - vec2(45.0, 38.0);
    float k = u_pk.y, ss = 18.0, j = 0.0;
    if (p.x < 700.0) {                           // the hand: the four tyres (front left, front right, rear left, rear right)
        j = clamp(floor((p.x - 267.0) / 72.0), 0.0, 3.0);
        h = vec2(43.0, 62.0);
        if (sdBox(p - vec2(310.0 + 72.0 * j, 504.0 - 8.0 * step(abs(j - 1.5), 1.0)), h, 9.0) > 1.5) j = max(j - 1.0, 0.0);     // off it and its outline: the one left of it
        c = vec2(310.0 + 72.0 * j, 504.0 - 8.0 * step(abs(j - 1.5), 1.0));
        sp = c - vec2(28.0, 42.0); k = j; ss = 15.0 * u_ap.y;
    }
    if (p.x > 700.0 && p.x < 1220.0) {          // no card: the drive mode's suits (a gold spade, a red heart)
        k = step(960.0, p.x); sp = vec2(960.0 + (k * 2.0 - 1.0) * u_pk.w, 538.0); ss = 18.0 * step(1.0, u_pk.w);
    } else if (p.x > 700.0 || u_ap.y > 0.5) card(acc, p - c, h);
    vec3 col = mix(vec3(0.965, 0.945, 0.894), vec3(1.0, 0.353, 0.353), step(0.5, k) * step(k, 2.5));
    if (p.x > 700.0 && p.x < 1220.0) col = mix(vec3(0.831, 0.69, 0.416), vec3(1.0, 0.353, 0.353), k);
    put(acc, col, suit(p - sp, ss, k));
    return acc;
}

// POKER's sign and cruise control: a chip in lines (its rim, eight notches, an inner ring round the number)
void chip(inout vec4 acc, vec2 q, float r, vec3 c, float k) {
    float l = length(q), an = floor((atan(q.y, q.x) - 0.3927) / 0.7854 + 0.5) * 0.7854 + 0.3927;
    put(acc, c, (cov(abs(l - r) - 0.9) + cov(abs(l - r * 0.62) - 0.6) + cov(abs(q.x * sin(an) - q.y * cos(an)) - 1.2) * step(r * 0.71, l) * step(l, r)) * k);
}

void main() {
    vec2 p = u_box.xy + v_uv * u_box.zw;
    vec4 acc = vec4(0.0);
    if (u_pk.x > 0.0) acc = poker(p) * u_pk.x;
    // the sign: a soft shadow, the red ring, the white disc (POKER: chips)
    float d = length(p - u_sa.xy) - u_sa.z, pc = u_ap.x, sn = step(d, length(p - u_ca.xy) - u_ca.z), sa = u_sa.w * (1.0 - pc);
    chip(acc, p - mix(u_ca.xy, u_sa.xy, sn), mix(u_ca.z, u_sa.z, sn), mix(u_cc.rgb, vec3(1.0, 0.353, 0.353), sn), pc * mix(u_ca.w, u_sa.w, sn));
    put(acc, vec3(0.0), exp(-max(d, 0.0) / 5.0) * 0.55 * sa);
    put(acc, vec3(0.85, 0.08, 0.07), cov(d) * sa);
    put(acc, vec3(0.96), cov(d + u_sa.z * 0.19) * sa);
    // the symbol: an arc open at the bottom, a needle up to the right, its hub; the limiter's bar across the needle's tip
    vec2 q = p - u_ca.xy;
    float R = u_ca.z, r = length(q), a = atan(q.x, -q.y);
    float arc = cov(abs(r - R) - 1.1) * step(abs(a), 2.27);
    vec2 nd = vec2(0.643, -0.766), tq = q - nd * R * 0.8;
    float nl = cov(length(q - nd * clamp(dot(q, nd), 0.0, R * 0.78)) - 1.2) + cov(r - R * 0.16);
    float lb = cov(abs(dot(tq, nd)) - 1.3) * cov(abs(dot(tq, vec2(-nd.y, nd.x))) - R * 0.34) * u_cc.w;
    put(acc, u_cc.rgb, clamp(arc + nl + lb, 0.0, 1.0) * u_ca.w * (1.0 - pc));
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
    finish(acc, u_t.y);
}
