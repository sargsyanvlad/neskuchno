// Neskuchno background, as in the APEX prototype: a graphite-blue floor that darkens towards the edges, the faint accent
// glow behind the speed numeral, a vignette, two thin vertical rim lights at the panel edges and a brushed-metal grain.
// Whole since 0.3.0: the three windows of 0.2.x showed only bits of BMW's own gauges on the car, BMW's telltales are drawn over
// the panel anyway, and its media / trip widget cannot be shown through a window (shared/visible.js). The layer stops at
// y = 652: BMW's bottom strip (range, clock, drive mode, the gear letter) is never painted.
// M (Dec 5 2026, after the owner's ID7 Sport picture): two wings of dark glass behind the side readings, their top edge rising towards the rev
// counters (a cubic fitted to the picture), their inner side following the rev counters' housing; between the rev counters' feet the road
// running towards the speed: a glass shoulder each side and light streaks from a vanishing point under the speed. Still: nothing moves.
// HORIZON (0.15.0): its sky over the horizon's line (y = 468 + 16 ((x - 960) / 860)², shared/nsk_model.js's HZ), lighter downwards, its last
// band brighter still, a black floor under it with faint lines to the vanishing point (19, fainter outwards) and four across; still too (its
// light, the rpm, is the rings layer's).
// POKER (0.16.0; in lines since 0.16.1, the owner's pick of two line-style concepts): the card table (shared/nsk_model.js's PK) drawn
// with lines only, no felt and no wood: near black, a little lighter in the middle; the rail two gold lines; the betting line gold dots
// about 11 px apart round the play (a whole number of them a quarter round: they meet evenly); still. 0.17.2: the table whole in what the
// driver sees (the rail had run under the hood and the slanted corners: the owner, "the lines break off and go off the cluster").
uniform sampler2D u_grain;
uniform vec4 u_c0;   // floor colour in the middle (rgb), grain amount
uniform vec4 u_c1;   // floor colour at the edge (rgb), vignette strength
uniform vec4 u_c2;   // accent (rgb), glow strength
uniform vec4 u_c3;   // ambient (rgb), rim light strength
uniform vec4 u_w;    // start-up scan: x px, strength, grain visibility, -
uniform vec4 u_mw;   // M's wings' alpha, M's road's alpha, HORIZON's sky's alpha (0.15.0), POKER's table's (0.16.0)

// a streak of the road: a ray from the vanishing point with dx / dy = k, seen from y0 to y1, w px wide
float ray(float m, float dy, float k, float y0, float y1, float w) {
    return cov(abs(m - k) * dy - w) * sstep(y0 - 6.0, y0 + 12.0, dy + 448.4) * sstep(y1 + 3.0, y1 - 9.0, dy + 448.4);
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
    if (u_mw.x + u_mw.y > 0.0) {
        float x = min(p.x, 1920.0 - p.x), e = max(518.0 - x, 0.0), dt = p.y - 126.3 - e * (0.06326 + e * (-0.00044186 + e * 0.000003));
        float yd = p.y - 325.3, xi = 431.7 - 0.166 * yd + 0.67 * (sqrt(yd * yd + 4078.0) - 63.86);      // the rev counters' housing, less 45 px
        float k = cov(-dt) * sstep(105.0, 140.0, x) * sstep(605.0, 585.0, p.y) * sstep(xi, xi - 30.0, x) * u_mw.x;
        c = mix(c, vec3(0.059, 0.082, 0.114) * mix(0.35, 1.0, exp(-dt / 120.0)) * mix(0.5, 1.0, sstep(150.0, 350.0, x)), k * 0.95);
        c += vec3(0.24, 0.28, 0.345) * mix(0.6, 1.0, sstep(200.0, 320.0, x)) * cov(abs(dt - 1.1) - 1.1) * k;
        float dy = max(p.y - 448.4, 1.0), m = (960.0 - x) / dy, r = u_mw.y;
        c = mix(c, vec3(0.118, 0.165, 0.212), sstep(530.0, 590.0, p.y) * step(1.22, m) * step(m, 1.95) * 0.8 * r);     // the shoulder
        c += (vec3(0.247, 0.322, 0.369) * ray(m, dy, 1.95, 531.0, 581.0, 1.0) + vec3(0.141, 0.18, 0.22) * ray(m, dy, 1.83, 547.0, 586.0, 0.8)
            + vec3(0.325, 0.404, 0.471) * ray(m, dy, 1.52, 543.0, 608.0, 1.0) + vec3(0.569, 0.663, 0.725) * ray(m, dy, 1.22, 545.0, 633.0, 1.2)
            + vec3(0.81, 1.0, 1.0) * ray(m, dy, 1.08, 543.0, 578.0, 0.9) + vec3(1.0) * ray(m, dy, 1.16, 604.0, 645.0, 1.2)) * r;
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
    if (u_mw.w > 0.0) {             // POKER (0.16.1, in lines): near black, the rail two gold lines, the betting line gold dots
        vec2 o = p - vec2(960.0, 356.0), q = abs(o);
        float w1 = sdBox(o, vec2(866.0, 268.0), 268.0), w0 = sdBox(o, vec2(878.0, 280.0), 280.0), b = sdBox(o, vec2(848.0, 250.0), 250.0);
        float al = q.x < 598.0 ? q.x : 598.0 + 250.0 * atan(q.x - 598.0, q.y);      // along the betting line from the middle, the same in each quarter
        vec3 t = mix(vec3(0.039, 0.035, 0.027), vec3(0.0), clamp(length(p - vec2(960.0, 380.0)) / 1000.0, 0.0, 1.0));
        t = mix(t, vec3(0.831, 0.69, 0.416), clamp(cov(abs(w1) - 1.1) + cov(abs(w0) - 0.6) * 0.55, 0.0, 1.0));
        t = mix(t, vec3(0.361, 0.302, 0.184), cov(length(vec2(b, max(abs(fract(al / 11.0078) - 0.5) * 11.0078 - 1.0, 0.0))) - 0.7) * 0.9);
        c = mix(c, t, u_mw.w);
    }
    put(acc, c, 1.0);
    finish(acc, sstep(0.0, 0.3, u_t.y));
}
