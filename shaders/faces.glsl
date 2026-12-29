// Neskuchno WHITE's dials (0.25.0, after the owner's three photos of a white-faced cluster, in Neskuchno's own drawing: no badge, no photo of a
//   car): two round dials, the speedometer on the left, the rev counter on the right (shared/nsk_model.js's WD: test/model.test.js holds these numbers
//   to it). Each: a white face with a greyer disc in its middle, black ticks; round it a black rim with a white line, cut on the rev counter by a slot
//   at every 500 rpm, crossed on the speedometer by white marks; the rev counter's amber over the last 1000 rpm before the predicted limit and red
//   from it, on the face to the rpm, in the rim by whole blocks (four between two slots); the face cut off at its foot, where a small gauge stands on
//   black: the fuel (E, 1/2, F) and the oil temperature; the gear's silver plate on the right one. In the dark (u_wd.z: by night, and in
//   the car's Sport and Sport+) the disc is black; in Sport and Sport+ (u_wd.y) a red glow round the hub and a red rim. The needles and hubs are the
//   msg layer's (over the numerals, which are text layers).
//   In the bottom corners the coolant's and the oil's bars, blue at their foot, white up to the value. Between the dials the isgauge layer's stripes and
//   line over BMW's strip; the icons the assist layer's.
// POKER's cards (0.18.0; from 0.16.0 to 0.24.0 in the temps layer), skipped while its alpha is 0: three over the middle (the oil, the boost, the coolant),
//   each a dark glass card with a light edge and a bar of five slanted segments, red up to its share, dark after it; on the widget's other pages one
//   wide card in their place (now playing, the trip); the fuel's bar of slanted segments, white up to its share of the tank, in the row under the left
//   dial. Every word and number is a text layer; a gauge without a reading has an empty bar (its number a dash).
// No loop, no texture read; every other look gives it a 1 px rectangle.
uniform vec4 u_ps;   // POKER: the oil's, the boost's and the coolant's share of their bars, the fuel's of the tank (each -1: none)
uniform vec4 u_pa;   // POKER: its alpha, 1 its three cards (0: one wide)
uniform vec4 u_wd;   // WHITE: its alpha, red (Sport), dark, the predicted limit's share of the rev counter's scale
uniform vec4 u_wb;   // WHITE: the coolant's and the oil's share of the corners' bars (-1: none), -, -

// POKER: the card nearer p (j: which; w 0: one wide card) and its bar (j's share f), or the fuel's bar in the row under the left dial
vec4 poker(vec2 p) {
    vec4 z = vec4(0.0);
    float j = clamp(floor((p.x - 664.5) / 197.0), 0.0, 2.0), w = u_pa.y, fu = step(520.0, p.y);
    vec2 q = p - vec2(mix(960.0, 763.0 + 197.0 * j, w), 396.0), b = mix(q - vec2(-74.0, 35.0), p - vec2(222.0, 615.0), fu);
    float d = sdBox(q, vec2(mix(290.0, 93.0, w), 53.0), 13.0), ke = cov(abs(d) - 0.6) * 0.5, L = mix(148.0, 323.0, fu);
    float f = mix(j < 0.5 ? u_ps.x : j < 1.5 ? u_ps.y : u_ps.z, u_ps.w, fu);
    put(z, mix(vec3(0.06, 0.06, 0.068) * mix(1.3, 0.75, sstep(-53.0, 53.0, q.y)), vec3(0.5, 0.5, 0.55), ke), max(cov(d) * 0.85, ke));
    put(z, mix(vec3(0.21, 0.21, 0.23), mix(vec3(0.93, 0.1, 0.07), vec3(0.94), fu), step(b.x, f * L) * step(0.0, f)),
        step(0.0, b.x) * step(b.x, L) * cov(abs(b.y) - 3.0 - fu) * step(fract((b.x + b.y) / mix(29.6, 53.8, fu)), mix(0.87, 0.9, fu)) * max(w, fu));
    return z;
}

vec4 white(vec2 p) {
    vec4 z = vec4(0.0);
    // the dial p is nearer to (s 0: the speedometer): r, a degrees from straight up, f its scale's share there; k the nearest half step, e px along the arc from it, mj: on a numeral
    float s = step(960.0, p.x), red = u_wd.y, lo;
    vec3 c = vec3(0.0), rd = vec3(1.0, 0.05, 0.07), am = vec3(1.0, 0.72, 0.02), wh = vec3(0.93, 0.94, 0.96), bl = vec3(0.12, 0.6, 0.93);
    vec2 q = p - vec2(mix(466.0, 1454.0, s), 345.0), g = vec2(abs(q.x), q.y);
    float r = length(q), x = (p.x - mix(36.0, 1744.0, s)) / 140.0;
    put(z, mix(vec3(0.2), mix(bl, vec3(0.94), x), step(x, mix(u_wb.x, u_wb.y, s))), cov(abs(p.y - 638.0) - 1.5) * step(abs(x - 0.5), 0.5));
    if (r < 312.0) {
        float a = degrees(atan(q.x, -q.y)), f = a / 264.0 + 0.5, n = mix(22.0, 16.0, s), k = clamp(floor(f * n + 0.5), 0.0, n);
        float px = 4.6077 * r, e = abs(f - k / n) * px, mj = 1.0 - mod(k, 2.0), li = abs(r - 298.4);
        // the rim: the red band of Sport; the line, its slots (the rev counter) or its marks (the speedometer)
        c = mix(c, rd * mix(1.0, 0.12, sstep(274.0, 294.0, r)), cov(abs(r - 284.0) - 13.0) * cov((abs(a) - 133.8) * 5.2) * red);
        lo = mix(min(li, min(max(e - 0.3 - 2.0 * mj, abs(r - 287.0) - 10.0), max(abs(fract(f * 2.0 * n + 0.5) - 0.5) / (2.0 * n) * px + 0.4, abs(r - 294.0) - 4.0) + 9.0 * step(133.0, abs(a)))),
            min(max(li, 8.6 - e), min(max(abs(e - 8.6), abs(r - 286.5) - 12.0), max(abs(r - 275.0), e - 8.6))), s);
        c = mix(c, mix(wh, rd, red), cov(lo - 1.65) * cov((abs(a) - 141.5) * 5.2));
        // the zones, amber over the last 1000 rpm before the limit, red from it. The rim's: four equal blocks between two slots (y: how many of them e is from the
        // slot's edge, h px each), each amber, red or dark as its own middle (m) is; no gap in the red
        float zn = cov((u_wd.w - 0.125 - f) * px) * step(f, 1.0) * s, hot = cov((u_wd.w - f) * px), h = px / 64.0 - 6.4, y = (e - 12.8) / h;
        float m = k / n + sign(f - k / n) * (12.8 + (clamp(floor(y), 0.0, 1.0) + 0.5) * h) / px, hb = step(u_wd.w, m);
        c = mix(c, mix(am, rd, hb), cov(max(12.8 - e, abs(r - 287.6) - 6.6)) * step(u_wd.w - 0.125, m) * step(f, 1.0) * s * max(hb, cov(1.65 - abs(fract(y + 0.5) - 0.5) * h)));
        // the face: cut off along the foot (round shoulders) and at its ends along the radius; its disc; the ticks
        vec2 w = vec2(164.0 - q.y, g.x * 0.749 - q.y * 0.6626) + 18.0;
        float ft = length(max(w, 0.0)) + min(max(w.x, w.y), 0.0) - 18.0;
        vec3 fc = mix(vec3(0.94, 0.95, 0.975), mix(am, rd, hot), zn * pow(sstep(210.0, 270.0, r), 1.4));
        fc = mix(fc, vec3(0.05), cov(max(e - mix(1.4, 2.2, mj) * sstep(200.0, 272.0, r), abs(r - mix(265.0, 261.0, mj)) - mix(7.0, 11.0, mj))) * step(abs(a), 137.0));
        fc = mix(fc, mix(vec3(0.845, 0.855, 0.885), vec3(0.014) + rd * red * sstep(112.0, 56.0, r), u_wd.z), cov(r - 172.0));
        c = mix(c, fc, cov(max(r - 272.0, -ft)));
        // the foot's gauge: its line with ticks at its bends and ends, the middle's tick, three marks either side round the small hub; E and F
        vec2 o = vec2(g.x - 97.0, q.y - 256.0), v = vec2(q.x, q.y - 121.0);
        float al = dot(o, vec2(0.742, -0.67)), ac = dot(o, vec2(0.67, 0.742)), t = q.x / 127.0, b = degrees(atan(g.x, v.y)), up = step(0.0, t) * 3.0;
        h = clamp(floor(b / 9.0 + 0.5), 1.0, 3.0);
        lo = min(max(abs(o.y), o.x), min(max(abs(ac), abs(al - 21.0) - 21.0), max(min(abs(al - 41.0), abs(al - 13.0)), abs(ac + 6.0) - 6.0)));
        c = mix(c, mix(mix(mix(rd, am, sstep(-0.95, -0.6, t)), wh, sstep(-0.55, 0.0, t)), mix(mix(bl, wh, sstep(-0.9, -0.1, t)), rd, sstep(0.25, 0.9, t)), s), cov(lo - 1.2));
        lo = min(max(g.x, abs(o.y - 5.5) - 4.5), max(abs(b - h * 9.0) * 2.9, abs(length(v) - 166.0) - 4.0 - 4.0 * step(abs(h - 2.0), 0.5)));
        o = vec2(g.x - 150.0, q.y - 222.0) * vec2(sign(t), 1.0);
        lo = min(lo, min(max(abs(o.x + 3.6), abs(o.y) - 6.0), max(abs(o.x - 0.2) - 3.8, min(abs(o.y), abs(abs(o.y + up) - 6.0 + up)))) + 9.0 * s - 0.2);
        c = mix(c, wh, cov(lo - 0.9));
        // the gear's plate: slanted, silver, a bright edge
        v = q - vec2(86.0, 150.0);
        lo = sdBox(vec2(v.x + v.y * 0.5, v.y), vec2(46.0, 23.0), 7.0) + (1.0 - s) * 999.0;
        c = mix(c * (1.0 - 0.45 * sstep(7.0, 0.0, lo)), mix(wh * mix(1.0, 0.8, sstep(-23.0, 23.0, v.y)), vec3(1.0), cov(abs(lo + 1.6) - 1.0)), cov(lo));
        put(z, c, sstep(312.0, 301.0, r));
    }
    return z;
}

void main() {
    vec2 p = u_box.xy + v_uv * u_box.zw;
    vec4 acc = vec4(0.0);
    if (u_wd.x > 0.0) acc = white(p) * u_wd.x;
    if (u_pa.x > 0.0) { vec4 z = poker(p) * u_pa.x; acc = z + acc * (1.0 - z.a); }
    finish(acc, u_t.y * lamps(p));
}
