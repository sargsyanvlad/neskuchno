// Neskuchno info block (0.3.0): up to three translucent cards under the info block's text, in the ribbons' plate colour, lighter at
// the top, with a faint edge, a hairline on top and a short accent mark before each card's label; a small car seen from above between
// the four tyre pressures (Dec 6 2026: the one car of every look, shaders/car.glsl; an outline before), a ring before now playing (the APEX
// design's hairline went in 0.9.12); for a moment after a BC press (0.9.4; WHITE RING always, twice as large) the page dots: the page shown
// filled, the others rings. A card with no height is not drawn. The words and numbers are drawn by cluster-render's own text layers (shared/nsk_textfont.js), not here.
// POKER (0.18.0): the four wheels before the tyres' pressures in the row under its right dial (u_ik), its page dots under its cards; its
// deck (0.16.0 to 0.17.3) went with its redrawing.
// One small layer of its own, as cluster-render's author advises: no texture read, no loop.
uniform vec4 u_c0;   // card colour (rgb), card alpha
uniform vec4 u_c1;   // accent colour (rgb), accent alpha
uniform vec4 u_r0;   // card 1: x, y, w, h
uniform vec4 u_r1;   // card 2
uniform vec4 u_r2;   // card 3
uniform vec4 u_ik;   // the car: its middle x, y, scale, alpha
uniform vec4 u_io;   // the ring: centre x, y, radius, alpha
uniform vec4 u_ps;   // the page dots' scale (1: 12 px apart; 0.9.12), -, -, -
uniform vec4 u_i1;   // corner radius, shown 0..1, edge brightness, the page dots' alpha
uniform vec4 u_pg;   // the page dots: their middle x, y, how many, the one shown

float card(vec2 p, vec4 r) { return r.w > 1.0 ? sdBox(p - r.xy - 0.5 * r.zw, 0.5 * r.zw, u_i1.x) : 1e4; }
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
    put(acc, u_c1.rgb, cov(abs(length(p - u_io.xy) - u_io.z) - 1.2) * u_io.w);       // the ring, and its dot
    put(acc, u_c1.rgb, cov(length(p - u_io.xy) - 0.3 * u_io.z) * 0.8 * u_io.w);
    // the page dots, 12 px apart (times their scale)
    float sc = max(u_ps.x, 1.0);                    // never 0 (a layer hidden from the start has no u_ps yet)
    vec2 dq = (p - u_pg.xy) / sc;
    float k = clamp(floor(dq.x / 12.0 + 0.5 * u_pg.z), 0.0, u_pg.z - 1.0), dd = length(dq - vec2((k + 0.5 - 0.5 * u_pg.z) * 12.0, 0.0)), on = step(abs(k - u_pg.w), 0.5);
    put(acc, mix(vec3(1.0), u_c1.rgb, on), mix(cov((abs(dd - 2.4) - 0.6) * sc) * 0.6, cov((dd - 3.2) * sc), on) * u_i1.w);
    finish(acc * u_i1.y, u_t.y);
}
