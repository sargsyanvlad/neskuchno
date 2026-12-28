// Neskuchno background, as in the APEX prototype: a graphite-blue floor that darkens towards the edges, the faint accent
// glow behind the speed numeral, a vignette, two thin vertical rim lights at the panel edges and a brushed-metal grain.
// Whole since 0.3.0: the three windows of 0.2.x showed only bits of BMW's own gauges on the car, BMW's telltales are drawn over
// the panel anyway, and its media / trip widget cannot be shown through a window (shared/visible.js). The layer stops at
// y = 652: BMW's bottom strip (range, clock, drive mode, the gear letter) is never painted.
// M (Dec 5 2026; 0.21.0 after the owner's photo of an M car's cluster): two wings of dark glass behind the side readings, each in one thin closed
// line: its top edge rising towards the rev counters (a cubic), its outer side slanting in under a round corner past the corner arc, its foot
// level at y 591; it fades out towards the rev counters. (The road running towards the speed between their feet went with 0.21.0: the photo has
// none.) In the right one the hairlines and the icons of the trip's lines and of now playing, their words text layers. Still: nothing moves.
// HORIZON (0.15.0): its sky over the horizon's line (y = 468 + 16 ((x - 960) / 860)², shared/nsk_model.js's HZ), lighter downwards, its last
// band brighter still, a black floor under it with faint lines to the vanishing point (19, fainter outwards) and four across; still too (its
// light, the rpm, is the horizon layer's).
// POKER (0.18.0, redrawn after the owner's picture; a card table in lines from 0.16.0 to 0.17.3): near black, a dark red glow behind the
// drive mode's box and the cards; between the dials' feet a red horizon over the road: its line flat over the middle and falling at its
// ends, brightest in the middle, a red glow over it, darker under it, and the road's two edges from a vanishing point under the speed (the car on it is
// the isport layer's); still (shared/nsk_model.js's PK).
uniform sampler2D u_grain;
uniform vec4 u_c0;   // floor colour in the middle (rgb), grain amount
uniform vec4 u_c1;   // floor colour at the edge (rgb), vignette strength
uniform vec4 u_c2;   // accent (rgb), glow strength
uniform vec4 u_c3;   // ambient (rgb), rim light strength
uniform vec4 u_w;    // start-up scan: x px, strength, grain visibility, -
uniform vec4 u_mp;   // 0.19.0: HORIZON's map window (x, y, w, h; w 0: none): see-through, the phone's map is drawn under this layer
uniform vec4 u_wp;   // M's right wing: its alpha (the info block's setting), 1 the trip's icons (its page), -
uniform vec4 u_mw;   // M's wings' alpha, -, HORIZON's sky's alpha (0.15.0), POKER's (0.16.0; 0.18.0 its horizon and road)

// two distances' round corner (px inside each; r: how far from it the line starts to bend)
float corner(float a, float b, float r) { float h = max(r - abs(a - b), 0.0); return min(a, b) - h * h / (4.0 * r); }

// 0.19.0, HORIZON's map window (rect r: x, y, w, h; w 0: none): how much of a layer stays at p: nothing inside it (corners of 14 px), all outside
float outOf(vec4 r, vec2 p) { return 1.0 - cov(sdBox(p - r.xy - 0.5 * r.zw, 0.5 * r.zw, 14.0)) * step(1.0, r.z); }

// M's right wing (0.21.0; the numbers: shared/nsk_model.js's MW): the hairlines (grey, a brighter slanted piece at the end and two slashes) under
// the header and under the page, and the icons of the trip's three lines (a dot, an arrow and a stop: the distance; a gauge: the average speed;
// a drop: the average consumption) and of now playing (a note): how much of p they cover, and how bright
vec2 trip(vec2 p) {
    float dn = step(376.0, p.y), w = floor((p.y - 314.0) / 44.0);
    vec2 e = vec2(mix(1783.0, 1738.0, dn) - p.x, p.y - mix(300.0, 452.0, dn)), o = p - vec2(1494.0, mix(336.0 + 44.0 * w, 486.0, step(2.5, w))), n = o - vec2(3.6, 1.6 * step(o.x, 3.6));
    float u = e.x - e.y * 0.8, r = length(o), ic;
    if (w > 2.5) ic = min(min(length(vec2(abs(n.x) - 6.0, n.y - 7.0) + vec2(2.4, 0.0)) - 3.6, max(abs(abs(n.x) - 6.0) - 1.0, abs(n.y + 1.0) - 8.0)), max(abs(o.y + 8.3 + 0.2 * o.x) - 2.2, abs(n.x) - 7.0));
    else if (w < 0.5) ic = min(min(length(o + vec2(14.0, 0.0)) - 2.6, max(abs(o.x + 2.5) - 6.0, abs(o.y) - 1.2)), min(max(3.0 - o.x, abs(o.y) * 0.8 + (o.x - 11.5) * 0.6), max(abs(o.x - 14.5) - 1.0, abs(o.y) - 8.0)));
    else if (w < 1.5) ic = min(max(abs(r - 12.0) - 1.2, o.y - 7.0), max(abs(o.x * 0.88 - o.y * 0.47 + 0.3) - 1.2, abs(o.y + 2.0) - 4.5));
    else ic = abs(mix(length(o - vec2(0.0, 3.5)) - 8.0, abs(o.x) * 0.87 - (o.y + 12.5) * 0.5, step(o.y, -0.5))) - 1.1;
    ic = cov(ic) * max(step(2.5, w), u_wp.y * step(0.0, w));
    float l = cov(abs(e.y) - 1.0) * cov(1447.0 - p.x) * cov(52.0 - u);
    float s = cov(abs(e.y) - 2.6) * cov(min(abs(u - 32.0) - 17.0, min(abs(u - 9.5) - 1.2, abs(u - 4.0) - 1.0)) * 0.8);
    return vec2(max(max(l, s), ic), mix(mix(0.42, 0.78, s), 0.87, ic));
}

void main() {
    vec2 p = u_box.xy + v_uv * u_box.zw;
    vec4 acc = vec4(0.0);
    vec2 d = p - vec2(960.0, 330.0);
    vec3 c = mix(u_c0.rgb, u_c1.rgb, clamp(length(d) / 1150.0, 0.0, 1.0));
    c = mix(c, u_c2.rgb, u_c2.a * clamp(1.0 - length(d / vec2(520.0, 330.0)), 0.0, 1.0));
    c *= 1.0 - u_c1.a * clamp((length(p - vec2(960.0, 360.0)) / 1100.0 - 0.55) / 0.45, 0.0, 1.0);
    float g = texture2D(u_grain, fract(p / 256.0)).r - 0.5;
    c += (c + 0.02) * g * u_w.z * 0.9;
    float ry = clamp(1.0 - abs(p.y - 360.0) / 210.0, 0.0, 1.0);
    c += u_c3.rgb * u_c3.a * ry * (cov(abs(p.x - 5.5) - 1.5) + cov(abs(p.x - 1914.5) - 1.5));
    float sc = (p.x - u_w.x) / 46.0;
    c += u_c2.rgb * u_w.y * exp(-sc * sc) * 1.6;
    if (u_mw.x > 0.0) {
        float x = min(p.x, 1920.0 - p.x), e = max(518.0 - x, 0.0), sl = 0.06326 + e * (-0.00088372 + e * 0.000009);
        // px in from the top edge, from the outer side (a line), from the foot; the three joined with round corners
        float w = corner((p.y - 126.3 - e * (0.06326 + e * (-0.00044186 + e * 0.000003))) * inversesqrt(1.0 + sl * sl), (x - 101.0) * 0.883 - (p.y - 345.0) * 0.47, 70.0);
        w = corner(w, 591.0 - p.y, 40.0);
        float yd = p.y - 325.3, xi = 455.0 - 0.166 * yd + 0.67 * (sqrt(yd * yd + 4078.0) - 63.86), k = cov(-w) * u_mw.x, in1 = sstep(xi, xi - 60.0, x);      // the rev counters' rim, less 20 px
        c = mix(c, vec3(0.052, 0.058, 0.07) * mix(0.42, 1.0, exp(-w / 90.0)), k * in1 * 0.95);
        c += vec3(0.21, 0.22, 0.24) * cov(abs(w - 1.1) - 0.8) * k * in1;
        if (p.x > 1440.0 && u_wp.x > 0.0) { vec2 t = trip(p); c = mix(c, vec3(1.0, 1.0, 1.035) * t.y, t.x * u_wp.x * u_mw.x); }
    }
    if (u_mw.z > 0.0) {
        float dx = p.x - 960.0, ax = dx / 860.0, hd = p.y - 468.0 - 16.0 * ax * ax, vy = max(p.y - 448.7, 1.0), m = dx / vy / 1.033;
        vec3 h = mix(vec3(0.012, 0.02, 0.039), vec3(0.027, 0.071, 0.149), clamp(p.y / 446.0, 0.0, 1.0));
        h = mix(h, vec3(0.043, 0.102, 0.212), sstep(-26.0, 0.0, hd));
        h = mix(h, mix(vec3(0.008, 0.012, 0.024), vec3(0.004, 0.004, 0.008), sstep(0.0, 180.0, hd)), sstep(0.0, 2.0, hd));
        float fl = cov(abs(fract(m + 0.5) - 0.5) * 1.033 * vy - 0.5) * step(abs(m), 9.5) * (0.05 - abs(floor(m + 0.5)) * 0.003)
            + cov(abs(p.y - 492.0) - 0.5) * 0.025 + cov(abs(p.y - 522.0) - 0.5) * 0.033 + cov(abs(p.y - 566.0) - 0.5) * 0.041 + cov(abs(p.y - 630.0) - 0.5) * 0.049;
        h = mix(h, vec3(0.31, 0.659, 1.0), fl * step(2.0, hd)) + (h + 0.01) * g * u_w.z * 0.5;      // (the grain: no banding in the sky)
        c = mix(c, h, u_mw.z);
    }
    if (u_mw.w > 0.0) {             // POKER (0.18.0): black, the red glow, the horizon's line (y 530 over x 720..1200, falling to 593 at 624 and 1296), the road
        vec2 o = (p - vec2(960.0, 330.0)) / vec2(340.0, 175.0);
        float x = abs(p.x - 960.0), e = p.y - 530.0 - max(x - 240.0, 0.0) * 0.656, dy = max(p.y - 448.4, 1.0);
        vec3 t = vec3(0.012, 0.011, 0.013) * mix(1.0, 0.55, sstep(0.0, 40.0, e)) + vec3(0.17, 0.013, 0.01) * exp(-dot(o, o));
        t += vec3(1.0, 0.1, 0.06) * (cov(abs(e) - 0.9) * sstep(420.0, 60.0, x) + exp(e / 24.0) * step(e, 0.0) * 0.22 * sstep(330.0, 0.0, x));
        t += vec3(0.55, 0.56, 0.6) * cov(abs(x / dy - 0.69) * dy - 0.9) * sstep(548.0, 600.0, p.y);
        c = mix(c, t, u_mw.w);
    }
    c = mix(c, vec3(0.17, 0.27, 0.42), cov(abs(sdBox(p - u_mp.xy - 0.5 * u_mp.zw, 0.5 * u_mp.zw + 2.0, 16.0)) - 1.0) * step(1.0, u_mp.z));      // its frame
    put(acc, c, 1.0);
    acc *= outOf(u_mp, p);
    finish(acc, sstep(0.0, 0.3, u_t.y));
}
