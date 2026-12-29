// Neskuchno info block (0.3.0): up to three translucent cards under the info block's text, in the ribbons' plate colour, lighter at
// the top, with a faint edge, a hairline on top and a short accent mark before each card's label; a small car seen from above between
// the four tyre pressures (Dec 6 2026: the one car of every look, shaders/car.glsl; an outline before); for a moment after a BC press
// (0.9.4) the page dots: the page shown filled, the others hollow (the ring before now playing went with WHITE RING, 0.19.3). A card
// with no height is not drawn. The words and numbers are drawn by cluster-render's own text layers (shared/nsk_textfont.js), not here.
// POKER (0.18.0): the four wheels before the tyres' pressures in the row under its right dial (u_ik), its page dots under its cards; its
// deck (0.16.0 to 0.17.3) went with its redrawing.
// ID8 SPORT (0.20.0, after its picture; u_iv): on its tyres' page the whole car from above, blue, in Neskuchno's own drawing (no badge); the rings
// round it and the tyres' lines are the isport layer's.
// One small layer of its own, as cluster-render's author advises: no texture read, no loop.
uniform vec4 u_c0;   // card colour (rgb), card alpha
uniform vec4 u_c1;   // accent colour (rgb), accent alpha
uniform vec4 u_r0;   // card 1: x, y, w, h
uniform vec4 u_r1;   // card 2
uniform vec4 u_r2;   // card 3
uniform vec4 u_ik;   // the car: its middle x, y, scale, alpha
uniform vec4 u_iv;   // the whole car, ID8 SPORT's (0.25.0: WHITE's too): its middle x, y, its alpha, WHITE's scale (0: ID8 SPORT's, blue, at 1; else white)
uniform vec4 u_i1;   // corner radius, shown 0..1, edge brightness, the page dots' alpha
uniform vec4 u_pg;   // the page dots: their middle x, y, how many, the one shown

float card(vec2 p, vec4 r) { return r.w > 1.0 ? sdBox(p - r.xy - 0.5 * r.zw, 0.5 * r.zw, u_i1.x) : 1e4; }

float seg(vec2 p, vec2 a, vec2 b) { vec2 pa = p - a, ba = b - a; return length(pa - ba * clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0)); }

// ID8 SPORT's car, its front up, 108 x 272 px without its mirrors; q: px from its middle
vec4 suv(vec2 q) {
    vec4 a = vec4(0.0);
    float x = abs(q.x), y = q.y;
    // the body (b: its edge): the nose and the tail rounded, a little narrower at the doors; its shadow, the mirrors
    vec2 e = vec2(x - 57.0 + 2.6 * exp(-(y + 4.0) * (y + 4.0) / 1800.0) + 7.0 * sstep(-70.0, -138.0, y) + 5.0 * sstep(92.0, 138.0, y), max(-y + x * x * 0.004, y + x * x * 0.0035) - 137.0) + 17.0;
    float b = length(max(e, 0.0)) + min(max(e.x, e.y), 0.0) - 17.0;
    put(a, vec3(0.0), exp(-max(b, 0.0) / 12.0) * 0.8);
    float m = (length(vec2(x - 57.0, (y + 33.0 - (x - 57.0) * 0.55) * 2.2)) - 9.0) * 0.6;
    put(a, mix(vec3(0.03, 0.3, 0.6), vec3(0.25, 0.7, 1.0), cov(abs(m + 1.4) - 0.6)), cov(m));
    // the pillars and the roof's rails (pl: how far out), the roof between them
    float pl = 33.5 + max(-13.0 - y, 0.0) * 0.36 + 0.0003 * max(y + 13.0, 0.0) * max(y + 13.0, 0.0), roof = step(x, pl) * step(-13.0 + x * x * 0.003, y) * step(y, 121.0);
    // its paint: the bonnet brighter towards the windscreen, the sides darker under a bright shoulder, a reflection lying across the roof
    vec3 c = mix(vec3(0.02, 0.38, 0.75), vec3(0.06, 0.55, 0.98), sstep(-125.0, -62.0, y) * sstep(50.0, 12.0, x));
    c = mix(c, vec3(0.02, 0.43, 0.81) * (1.0 - 0.26 * sstep(-1.0, 1.0, q.x + 26.0 + (y - 70.0) * 0.42 - (y - 70.0) * (y - 70.0) * 0.0022)), roof) * (1.0 - 0.5 * sstep(46.0, 56.0, x));
    c += vec3(0.2, 0.42, 0.5) * (exp(-abs(b + 3.0) / 1.2) * 0.7 + cov(min(abs(x - 9.0 - (y + 106.0) * 0.3), abs(x - 36.0 - (y + 125.0) * 0.13)) - 0.5) * step(y, -57.0) * step(-122.0, y) * 0.35);
    put(a, c, cov(b));
    // the glass (gl: how far outside): the windscreen between the pillars, the side windows past them, the rear window; lighter at its top
    float gl = max(x - pl + 2.0, max(-54.0 + x * x * 0.005 - y, y + 15.0 - x * x * 0.003));
    gl = min(min(gl, sdBox(vec2(x, y - 79.0), vec2(31.0, 21.0), 5.0)), max(max(pl + 3.0 - x, x - 50.5 + 0.0009 * y * y), max(-35.0 - y, abs(y - 27.0) - 62.0)));
    put(a, mix(vec3(0.1, 0.13, 0.17), vec3(0.012, 0.016, 0.024), sstep(-55.0, -24.0, y) - 0.25 * sstep(62.0, 100.0, y)), cov(gl));
    put(a, vec3(0.45, 0.8, 1.0), cov(abs(x - pl) - 1.0) * step(-46.0, y) * step(y, 118.0) * 0.85);
    // the tail's line and dark strip, the lights at its corners; the headlights: dark, a bright edge
    put(a, vec3(0.02, 0.025, 0.035), cov(max(abs(y - 127.5 + x * x * 0.0035) - 4.0, x - 40.0)));
    put(a, vec3(0.35, 0.72, 1.0), cov(max(abs(y - 121.0 + x * x * 0.0035) - 0.7, x - 35.0)) * 0.8);
    put(a, vec3(0.95, 0.07, 0.1), cov(max(abs(b + 4.5) - 3.0, max(114.0 - y, 25.0 - x))));
    float hd = seg(vec2(x, y), vec2(36.0, -126.0), vec2(49.0, -110.0));
    put(a, vec3(0.02, 0.1, 0.2), cov(hd - 3.8) * 0.8);
    put(a, vec3(0.88, 0.95, 1.0), cov(hd - 1.6) * 0.95);
    return a;
}

void main() {
    vec2 p = u_box.xy + v_uv * u_box.zw;
    vec4 acc = vec4(0.0);
    float d0 = card(p, u_r0), d1 = card(p, u_r1), d2 = card(p, u_r2);
    vec4 r = d0 < d1 ? (d0 < d2 ? u_r0 : u_r2) : (d1 < d2 ? u_r1 : u_r2);           // the nearest card
    float d = min(min(d0, d1), d2);
    float fy = clamp((p.y - r.y) / max(r.w, 1.0), 0.0, 1.0);
    put(acc, u_c0.rgb * mix(1.2, 0.72, fy), cov(d) * u_c0.a);                       // the card
    put(acc, vec3(1.0), cov(abs(d) - 0.5) * 0.1 * u_i1.z);                          // its edge
    put(acc, vec3(1.0), cov(abs(p.y - r.y - 1.5) - 0.5) * cov(d + 6.0) * 0.24 * u_i1.z);
    put(acc, u_c1.rgb, cov(sdBox(p - vec2(r.x + 9.0, r.y + 19.0), vec2(1.5, 7.0), 1.0)) * u_c1.a);   // the accent mark
    carIcon(acc, p - u_ik.xy, u_ik.z, u_ik.w);                                     // the car (shaders/car.glsl, every look's since Dec 6 2026)
    if (u_iv.z > 0.0) {
        float w = step(0.01, u_iv.w);
        vec4 a = suv((p - u_iv.xy) / mix(1.0, u_iv.w, w)) * u_iv.z;
        a.rgb = mix(a.rgb, vec3(max(a.r, a.b)), w * step(a.r, a.b));
        acc = a + acc * (1.0 - a.a);
    }
    // the page dots, 12 px apart
    vec2 dq = p - u_pg.xy;
    float k = clamp(floor(dq.x / 12.0 + 0.5 * u_pg.z), 0.0, u_pg.z - 1.0), dd = length(dq - vec2((k + 0.5 - 0.5 * u_pg.z) * 12.0, 0.0)), on = step(abs(k - u_pg.w), 0.5);
    put(acc, mix(vec3(1.0), u_c1.rgb, on), mix(cov(abs(dd - 2.4) - 0.6) * 0.6, cov(dd - 3.2), on) * u_i1.w);
    finish(acc * u_i1.y, u_t.y);
}
