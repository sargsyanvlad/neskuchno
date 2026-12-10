// Neskuchno info block (0.3.0): up to three translucent cards under the info block's text, in the ribbons' plate colour, lighter at
// the top, with a faint edge, a hairline on top and a short accent mark before each card's label; a small car seen from above between
// the four tyre pressures (Dec 6 2026: the one car of every look, shaders/car.glsl; an outline before), a ring before now playing (the APEX
// design's hairline went in 0.9.12); for a moment after a BC press (0.9.4; WHITE RING always, twice as large) the page dots: the page shown
// filled, the others rings. A card with no height is not drawn. The words and numbers are drawn by cluster-render's own text layers (shared/nsk_textfont.js), not here.
// POKER (0.16.0; in lines since 0.16.1): its deck on the left in this layer too (under the route layer's arrow; skipped while its alpha,
// u_ps.y, is 0): two cards, the top one dealt face up while a route runs (u_ps.z 1: an ivory outline, a red diamond's outline in its corner,
// the route layer draws the turn on it), else face down (a gold outline, an inner frame and a lattice of thin gold lines 12 px apart).
// One small layer of its own, as cluster-render's author advises: no texture read, no loop.
uniform vec4 u_c0;   // card colour (rgb), card alpha
uniform vec4 u_c1;   // accent colour (rgb), accent alpha
uniform vec4 u_r0;   // card 1: x, y, w, h
uniform vec4 u_r1;   // card 2
uniform vec4 u_r2;   // card 3
uniform vec4 u_ik;   // the car: its middle x, y, scale, alpha
uniform vec4 u_io;   // the ring: centre x, y, radius, alpha
uniform vec4 u_ps;   // the page dots' scale (1: 12 px apart; 0.9.12); POKER's deck's alpha, its top card face up (1) or down (0) (0.16.0), -
uniform vec4 u_i1;   // corner radius, shown 0..1, edge brightness, the page dots' alpha
uniform vec4 u_pg;   // the page dots: their middle x, y, how many, the one shown

float card(vec2 p, vec4 r) { return r.w > 1.0 ? sdBox(p - r.xy - 0.5 * r.zw, 0.5 * r.zw, u_i1.x) : 1e4; }
// POKER's playing card in lines (q: px from its middle): the table's black inside, its outline (ivory; a back's gold), a back's inner frame
// and lattice (b 1)
void deck(inout vec4 acc, vec2 q, float b) {
    float d = sdBox(q, vec2(63.0, 90.0), 9.0), f = sdBox(q, vec2(54.0, 81.0), 5.0);
    vec2 g = (0.5 - abs(fract(vec2(q.x + q.y, q.x - q.y) * 0.0589) - 0.5)) * 12.0;
    vec3 gd = vec3(0.831, 0.69, 0.416);
    put(acc, vec3(0.039, 0.035, 0.027), cov(d));
    put(acc, mix(vec3(0.965, 0.945, 0.894), gd, b), cov(abs(d) - 0.9));
    put(acc, gd, (cov(abs(f) - 0.6) * 0.8 + cov(min(g.x, g.y) - 0.5) * cov(f) * 0.55) * b);
}

void main() {
    vec2 p = u_box.xy + v_uv * u_box.zw;
    vec4 acc = vec4(0.0), k4 = vec4(0.0);
    if (u_ps.y > 0.0) {                             // POKER's deck: the card under, the top one; a face up card's diamond
        deck(k4, p - vec2(321.0, 320.0), 1.0);
        deck(k4, p - vec2(315.0, 326.0), 1.0 - u_ps.z);
        vec2 a = abs(p - vec2(270.0, 264.0));
        put(k4, vec3(1.0, 0.353, 0.353), cov(abs((a.x * 0.52 + a.y * 0.37 - 3.04) * 1.56) - 0.8) * u_ps.z);
        acc = k4 * u_ps.y;
    }
    float d0 = card(p, u_r0), d1 = card(p, u_r1), d2 = card(p, u_r2);
    vec4 r = d0 < d1 ? (d0 < d2 ? u_r0 : u_r2) : (d1 < d2 ? u_r1 : u_r2);           // the nearest card
    float d = min(min(d0, d1), d2);
    float fy = clamp((p.y - r.y) / max(r.w, 1.0), 0.0, 1.0);
    put(acc, u_c0.rgb * mix(1.2, 0.72, fy), cov(d) * u_c0.a);                       // the card
    put(acc, vec3(1.0), cov(abs(d) - 0.5) * 0.1 * u_i1.z);                          // its edge
    put(acc, vec3(1.0), cov(abs(p.y - r.y - 1.5) - 0.5) * cov(d + 6.0) * 0.24 * u_i1.z);
    put(acc, u_c1.rgb, cov(sdBox(p - vec2(r.x + 9.0, r.y + 19.0), vec2(1.5, 7.0), 1.0)) * u_c1.a);   // the accent mark
    carIcon(acc, p - u_ik.xy, u_ik.z, u_ik.w);                                     // the car (shaders/car.glsl, every look's since Dec 6 2026)
    put(acc, u_c1.rgb, cov(abs(length(p - u_io.xy) - u_io.z) - 1.2) * u_io.w);       // the ring, and its dot
    put(acc, u_c1.rgb, cov(length(p - u_io.xy) - 0.3 * u_io.z) * 0.8 * u_io.w);
    // the page dots, 12 px apart (times their scale)
    float sc = max(u_ps.x, 1.0);                    // never 0 (a layer hidden from the start has no u_ps yet)
    vec2 dq = (p - u_pg.xy) / sc;
    float k = clamp(floor(dq.x / 12.0 + 0.5 * u_pg.z), 0.0, u_pg.z - 1.0), dd = length(dq - vec2((k + 0.5 - 0.5 * u_pg.z) * 12.0, 0.0)), on = step(abs(k - u_pg.w), 0.5);
    put(acc, mix(vec3(1.0), u_c1.rgb, on), mix(cov((abs(dd - 2.4) - 0.6) * sc) * 0.6, cov((dd - 3.2) * sc), on) * u_i1.w);
    finish(acc * u_i1.y, u_t.y);
}
