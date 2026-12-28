// Neskuchno background, as in the APEX prototype: a graphite-blue floor that darkens towards the edges, the faint accent
// glow behind the speed numeral, a vignette and a brushed-metal grain (0.23.1: the two thin rim lights at the panel's edges went).
// 0.3.0 took out the three windows of 0.2.x (they showed bits of BMW's own gauges) and took it that BMW draws its telltales over the
// panel: on this car it does not. 0.23.1: open where BMW's cluster has its lamps (lamps(), common.glsl) and, while the car lists
// one, where it has its messages (0.23.2: with soft edges, the look itself smaller meanwhile: at()); its media / trip widget cannot be shown through a window (shared/visible.js). It stops at
// y = 652: BMW's bottom strip (range, clock, drive mode, the gear letter) is never painted.
// M (Dec 5 2026, after the owner's ID7 Sport picture): two wings of dark glass behind the side readings, their top edge rising towards the rev
// counters (a cubic fitted to the picture), their inner side following the rev counters' housing; between the rev counters' feet the road
// running towards the speed: a glass shoulder each side and light streaks from a vanishing point under the speed. Still: nothing moves.
// 0.21.0: the icons beside its corner arcs.
// HORIZON (0.15.0): its sky over the horizon's line (y = 468 + 16 ((x - 960) / 860)², shared/nsk_model.js's HZ), lighter downwards, its last
// band brighter still, a black floor under it with faint lines to the vanishing point (19, fainter outwards) and four across; still too (its
// light, the rpm, is the horizon layer's).
// POKER (0.18.0, redrawn after the owner's picture; a card table in lines from 0.16.0 to 0.17.3): near black, a dark red glow behind the
// drive mode's box and the cards; between the dials' feet a red horizon over the road: its line flat over the middle and falling at its
// ends, brightest in the middle, a red glow over it, darker under it, and the road's two edges from M's vanishing point (the car on it is
// the isport layer's); still (shared/nsk_model.js's PK).
uniform sampler2D u_grain;
uniform vec4 u_c0;   // floor colour in the middle (rgb), grain amount
uniform vec4 u_c1;   // floor colour at the edge (rgb), vignette strength
uniform vec4 u_c2;   // accent (rgb), glow strength
uniform vec4 u_w;    // start-up scan: x px, strength, grain visibility; M's icons beside its corner arcs (0.21.0; 0: none)
uniform vec4 u_mp;   // 0.19.0: HORIZON's map window (x, y, w, h; w 0: none): see-through, the phone's map is drawn under this layer
uniform vec4 u_mw;   // M's wings' alpha, M's road's alpha, HORIZON's sky's alpha (0.15.0), POKER's (0.16.0; 0.18.0 its horizon and road)

// a streak of the road: a ray from the vanishing point with dx / dy = k, seen from y0 to y1, w px wide
float ray(float m, float dy, float k, float y0, float y1, float w) {
    return cov(abs(m - k) * dy - w) * sstep(y0 - 6.0, y0 + 12.0, dy + 448.4) * sstep(y1 + 3.0, y1 - 9.0, dy + 448.4);
}

// M's icons beside its corner arcs (0.21.0; the mgauge layer's arcs; shared/nsk_model.js's MG.icon): the fuel's pump with an arrow to the filler's
// side on the left, the coolant's thermometer over two waves on the right; o: from the left one's middle
float corners(vec2 o) {
    float ic, wy, b = abs(o.x + 3.0);
    if (o.x < 100.0) {
        ic = max(max(b - 7.5, abs(o.y) - 11.5), 0.6 - max(b - 4.8, abs(o.y + 5.2) - 3.6));
        ic = min(ic, min(max(b - 9.5, abs(o.y - 12.0) - 1.3), max(abs(o.x - 8.6) - 1.0, abs(o.y - 1.5) - 7.0)));
        ic = min(ic, max(15.0 - o.x, abs(o.y - 1.0) * 0.8 + (o.x - 24.0) * 0.6));
    } else {
        o.x -= 1868.0;
        wy = o.y - 1.5 * sin(o.x * 0.62) - 13.0;
        ic = min(max(abs(o.x) - 1.9, abs(o.y + 6.0) - 10.0), length(o - vec2(0.0, 4.0)) - 4.4);
        ic = min(ic, max(max(abs(o.x - 4.6) - 3.2, abs(mod(o.y + 16.0, 5.0) - 1.2) - 0.9), abs(o.y + 8.5) - 8.0));
        ic = min(ic, max(abs(abs(wy) - 2.4) - 0.95, abs(o.x) - 15.5));
    }
    return cov(ic);
}

void main() {
    vec2 px = u_box.xy + v_uv * u_box.zw, p = at(px);
    vec2 d = p - vec2(960.0, 330.0);
    vec3 c = mix(u_c0.rgb, u_c1.rgb, clamp(length(d) / 1150.0, 0.0, 1.0));
    c = mix(c, u_c2.rgb, u_c2.a * clamp(1.0 - length(d / vec2(520.0, 330.0)), 0.0, 1.0));
    c *= 1.0 - u_c1.a * clamp((length(p - vec2(960.0, 360.0)) / 1100.0 - 0.55) / 0.45, 0.0, 1.0);
    float g = texture2D(u_grain, fract(p / 256.0)).r - 0.5;
    c += (c + 0.02) * g * u_w.z * 0.9;
    float sc = (p.x - u_w.x) / 46.0;
    c += u_c2.rgb * u_w.y * exp(-sc * sc) * 1.6;
    if (u_mw.x + u_mw.y > 0.0) {
        float x = min(p.x, 1920.0 - p.x), e = max(518.0 - x, 0.0), dt = p.y - 126.3 - e * (0.06326 + e * (-0.00044186 + e * 0.000003));
        float yd = p.y - 325.3, xi = 431.7 - 0.166 * yd + 0.67 * (sqrt(yd * yd + 4078.0) - 63.86);      // the rev counters' housing, less 45 px
        float k = cov(-dt) * sstep(105.0, 140.0, x) * sstep(605.0, 585.0, p.y) * sstep(xi, xi - 30.0, x) * u_mw.x;
        c = mix(c, vec3(0.059, 0.082, 0.114) * mix(0.35, 1.0, exp(-dt / 120.0)) * mix(0.5, 1.0, sstep(150.0, 350.0, x)), k * 0.95);
        c += vec3(0.24, 0.28, 0.345) * mix(0.6, 1.0, sstep(200.0, 320.0, x)) * cov(abs(dt - 1.1) - 1.1) * k;
        float dy = max(p.y - 448.4, 1.0), m = (960.0 - x) / dy, r = u_mw.y;
        c = mix(c, vec3(0.118, 0.165, 0.212), sstep(530.0, 590.0, p.y) * (1.0 - u_t.x * sstep(590.0, 652.0, p.y)) * step(1.22, m) * step(m, 1.95) * 0.8 * r);     // the shoulder (0.23.2: it ends where the look does)
        c += (vec3(0.247, 0.322, 0.369) * ray(m, dy, 1.95, 531.0, 581.0, 1.0) + vec3(0.141, 0.18, 0.22) * ray(m, dy, 1.83, 547.0, 586.0, 0.8)
            + vec3(0.325, 0.404, 0.471) * ray(m, dy, 1.52, 543.0, 608.0, 1.0) + vec3(0.569, 0.663, 0.725) * ray(m, dy, 1.22, 545.0, 633.0, 1.2)
            + vec3(0.81, 1.0, 1.0) * ray(m, dy, 1.08, 543.0, 578.0, 0.9) + vec3(1.0) * ray(m, dy, 1.16, 604.0, 645.0, 1.2)) * r;
    }
    if (u_w.w > 0.0 && p.y > 580.0 && abs(p.x - 960.0) > 890.0) c = mix(c, vec3(0.8, 0.8, 0.83), corners(p - vec2(26.0, 616.0)) * u_w.w);
    if (u_mw.z > 0.0) {
        float dx = p.x - 960.0, ax = dx / 860.0, hd = p.y - 468.0 - 16.0 * ax * ax, vy = max(p.y - 448.7, 1.0), m = dx / vy / 1.033;
        vec3 h = mix(vec3(0.012, 0.02, 0.039), vec3(0.027, 0.071, 0.149), clamp(p.y / 446.0, 0.0, 1.0));
        h = mix(h, vec3(0.043, 0.102, 0.212), sstep(-26.0, 0.0, hd));
        h = mix(h, mix(vec3(0.008, 0.012, 0.024), vec3(0.004, 0.004, 0.008), sstep(0.0, 180.0, hd)), sstep(0.0, 2.0, hd));
        float fl = cov(abs(fract(m + 0.5) - 0.5) * 1.033 * vy - 0.5) * step(abs(m), 9.5) * (0.05 - abs(floor(m + 0.5)) * 0.003)
            + cov(abs(p.y - 492.0) - 0.5) * 0.025 + cov(abs(p.y - 522.0) - 0.5) * 0.033 + cov(abs(p.y - 566.0) - 0.5) * 0.041 + cov(abs(p.y - 630.0) - 0.5) * 0.049;
        h = mix(h, vec3(0.31, 0.659, 1.0), fl * step(2.0, hd)) + (h + 0.01) * g * u_w.z * 0.5;      // (the grain: no banding in the sky)
        c = mix(c, h * smoothstep(0.0, 260.0, 870.0 - 0.0033 * (px.y - 355.0) * (px.y - 355.0) - abs(px.x - 960.0)), u_mw.z);      // 0.23.2: into the dark before BMW's lamps, no edge there
    }
    if (u_mw.w > 0.0) {             // POKER (0.18.0): black, the red glow, the horizon's line (y 530 over x 720..1200, falling to 593 at 624 and 1296), the road
        vec2 o = (p - vec2(960.0, 330.0)) / vec2(340.0, 175.0);
        float x = abs(p.x - 960.0), e = p.y - 530.0 - max(x - 240.0, 0.0) * 0.656, dy = max(p.y - 448.4, 1.0);
        vec3 t = vec3(0.012, 0.011, 0.013) * mix(1.0, 0.55, sstep(0.0, 40.0, e)) + vec3(0.17, 0.013, 0.01) * exp(-dot(o, o));
        t += vec3(1.0, 0.1, 0.06) * (cov(abs(e) - 0.9) * sstep(420.0, 60.0, x) + exp(e / 24.0) * step(e, 0.0) * 0.22 * sstep(330.0, 0.0, x));
        t += vec3(0.55, 0.56, 0.6) * cov(abs(x / dy - 0.69) * dy - 0.9) * sstep(548.0, 600.0, p.y);
        c = mix(c, t, u_mw.w);
    }
    // 0.19.0, HORIZON's map window (at its own place on the panel, whatever the look does): its frame, nothing inside it (corners of 14 px)
    float mw = sdBox(px - u_mp.xy - 0.5 * u_mp.zw, 0.5 * u_mp.zw, 14.0), mo = step(1.0, u_mp.z);
    c = mix(c, vec3(0.17, 0.27, 0.42), cov(abs(mw - 2.0) - 1.0) * mo);
    finish(vec4(c, 1.0) * (1.0 - cov(mw) * mo), sstep(0.0, 0.3, u_t.y) * lamps(px) * (1.0 - u_t.x * clamp(0.0357 * min(323.0 - abs(px.x - 985.0), px.y - 560.0), 0.0, 1.0)));
}
