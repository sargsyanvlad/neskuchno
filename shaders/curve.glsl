// Neskuchno CURVE (0.10.0): the curved display's own cluster, drawn after the picture the owner sent (Dec 9 2026: "add a new cluster 1:1
// as in this picture"), measured on it (shared/nsk_model.js CV). One layer for both sides: the right half is the mirror image of the left
// (x -> 1920 - x); the left scale is the speed, the right one the rpm.
//   each side: a chevron, its outer silver edge (vertex u_ga.xy) and, inside it, the scale's band (blue glass with a lattice; lit white, warm
//     and rose from the foot up to the value) to the inner line (vertex u_ga.zw), then the glass panel to its right edge (vertex u_gb.xy):
//     dark above a fixed cut through that vertex along the upper arm, lit below it (a beam, pale near the cut a little off the inner line,
//     rose further out, dusk at the foot), as the picture (its cut does not follow the value: the band does); the top and bottom lines, the
//     ticks, the flare at the value; on the right the rpm's red end and the drive mode's box under the scale's 0 (from the outer edge across
//     the band, and into the glass as far as the name needs). Every edge has the same two slants (KU above the vertex, KL below it).
//   between them: a lattice of triangles (one family upright) round the cover, a teal haze at the foot, the song's cover (now playing).
// The numerals, the speed, the gear and every word are text layers. Small and without a loop or a texture read, as cluster-render's author
// advises; every other look gives it a 1 px rectangle.
uniform vec4 u_ga;   // the outer edge's vertex x, y; the inner line's vertex x, y (the left chevron)
uniform vec4 u_gb;   // the glass panel's right edge's vertex x, y; the top's y, the bottom's y
uniform vec4 u_gv;   // the speed's y on the left scale (-1: none), the rpm's on the right one, the right scale's 0, the layer's alpha
uniform vec4 u_gr;   // the rpm's red end (from this y up), the drive box's width across (0: none), its top, -
uniform vec4 u_tl;   // the left scale's ticks: y
uniform vec4 u_tm;   // its last two ticks, -, - (far off)
uniform vec4 u_tr;   // the right scale's ticks: y (far off: none)
uniform vec4 u_cc;   // the cover: its left, top, size, alpha

const float KU = -0.972, KL = 0.675, NU = 0.7171, NL = 0.8289;
// 0.10.2: the chevrons CK times the picture's size round CA (shared/nsk_model.js CV_K, CV_A: the same numbers); the uniforms are at its size.
// 0.13.0: CA 560 px further right, so both chevrons sat 39.2 px further out (the owner: "to the edges"); 0.23.1: 55 px back in (BMW's lamps)
const vec2 CA = vec2(-216.0, 245.0);
const float CK = 1.07;
// how far a point is inside (+) a chevron whose edge has its vertex at v: right of both arms, the corner rounded by r
float chev(vec2 p, vec2 v, float r) {
    vec2 d = p - v, a = r - vec2((d.x - KU * d.y) * NU, (d.x - KL * d.y) * NL);
    return r - length(max(a, 0.0)) - min(max(a.x, a.y), 0.0);
}

void main() {
    vec2 px = u_box.xy + v_uv * u_box.zw, p = at(px);
    float rt = step(960.0, p.x);
    vec2 q = CA + (vec2(mix(p.x, 1920.0 - p.x, rt), p.y) - CA) / CK, e = q - u_gb.xy;
    float yv = mix(u_gv.x, u_gv.y, rt), on = step(0.0, yv);
    float ao = chev(q, u_ga.xy, 12.0), ai = chev(q, u_ga.zw, 10.0), ar = chev(q, u_gb.xy, 0.0);
    float inY = step(u_gb.z, q.y) * step(q.y, u_gb.w);
    float band = cov(-ao) * cov(ai) * inY, glass = cov(-ai) * cov(ar) * inY;
    // how far a point is right of the glass's cut (px across): the line through its edge's vertex along the upper arm
    float dv = q.y - yv, dc = (e.x - KU * e.y) * NU, litB = on * step(0.0, dv) * step(q.y, mix(u_gb.w, u_gv.z, rt));
    vec4 acc = vec4(0.0);
    // the background: the lattice (bright in the middle and on the band's glass), the haze
    vec2 m = vec2((p.x - 960.0) * 0.5 + p.y * 0.866, p.x - 960.0) / 52.0;
    vec3 f3 = abs(fract(vec3(m, m.x - m.y)) - 0.5);
    float mesh = cov((0.5 - max(max(f3.x, f3.y), f3.z)) * 52.0 - 0.6);
    put(acc, vec3(0.05, 0.16, 0.2), sstep(460.0, 660.0, p.y) * (0.9 - abs(p.x - 960.0) / 1200.0) * (1.0 - u_t.x));      // (0.23.2: none while it makes room: it would end in a line)
    put(acc, vec3(0.4, 0.45, 0.5), mesh * 0.4 * exp(-abs(p.x - 960.0) / 240.0) * sstep(110.0, 220.0, p.y) * sstep(640.0, 480.0, p.y));
    // the band: glass (red at the rpm's end) above the value, the light below it
    vec3 warm = mix(mix(vec3(1.0, 0.97, 0.92), vec3(0.96, 0.72, 0.52), sstep(10.0, 120.0, dv)), vec3(0.4, 0.2, 0.18), sstep(80.0, 300.0, dv));
    vec3 gb = mix(vec3(0.12, 0.2, 0.26) + mesh * vec3(0.13, 0.17, 0.2), vec3(0.36, 0.08, 0.08), rt * step(q.y, u_gr.x) * 0.3);
    put(acc, mix(gb, warm, litB), band);
    vec4 ta = abs(q.y - mix(u_tl, u_tr, rt)), tb = abs(q.y - mix(u_tm, vec4(-1e4), rt)), tt = min(ta, tb);
    put(acc, mix(vec3(0.8, 0.86, 0.9), vec3(0.3, 0.2, 0.2), litB), cov(min(min(tt.x, tt.y), min(tt.z, tt.w)) - 1.2) * step(12.0, ao) * step(ao, 42.0) * inY);
    put(acc, vec3(1.0), cov(abs(dv) - 1.0) * band * on);
    // the glass panel: dark over the cut (warm near it, off the inner line); lit below it: a glint along the cut, the beam (pale, about
    // 100 px off the inner line, fading down), mauve further out, dusk at the foot, in shadow along the inner line (where the numerals are);
    // the cut's dark line off it (the exponents kept small: no overflow far from the cut)
    float bm = exp(-abs(ai - 100.0) / 32.0) * sstep(540.0, 290.0, q.y) + 0.6 * exp(-max(dc, 0.0) / 26.0);
    vec3 lit = mix(vec3(0.48, 0.36, 0.42) * mix(1.0, 0.5, sstep(380.0, 640.0, q.y)), vec3(1.0, 0.92, 0.78), min(bm, 1.0)) * mix(0.12, 1.0, sstep(20.0, 95.0, ai));
    vec3 pl = mix(vec3(0.05, 0.045, 0.045) + vec3(0.5, 0.4, 0.3) * exp(min(dc, 0.0) / 34.0 - abs(ai - 70.0) / 70.0), lit, step(0.0, dc));
    put(acc, pl * (0.85 + 0.25 * exp(ar / 70.0)), glass);
    put(acc, vec3(0.01), cov(abs(dc) - 1.8) * glass * sstep(72.0, 92.0, ai));
    // the edges: the inner line dark with a silver lip, the top and bottom lines (the bottom one's end lit); the outer one silver (brightest outside) over the box
    put(acc, vec3(0.02), cov(abs(ai + 1.2) - 1.3) * inY);
    put(acc, vec3(0.72, 0.75, 0.8), cov(abs(ai - 0.9) - 0.7) * inY * 0.8);
    put(acc, mix(vec3(0.62, 0.66, 0.72), vec3(1.0, 0.92, 0.84), step(u_gb.z + 9.0, q.y) * exp(ar / 30.0)), cov(min(abs(q.y - u_gb.z), abs(q.y - u_gb.w)) - 1.4) * cov(-ao - 3.0) * cov(ar));
    // the drive box (the right chevron's foot): dark blue, its blue frame; the outer edge is its fourth side
    float inb = min(min(ao, u_gr.y - ao), min(q.y - u_gr.z, u_gb.w - 3.0 - q.y)), box = rt * step(0.5, u_gr.y) * cov(-inb);
    put(acc, vec3(0.03, 0.07, 0.17), box);
    put(acc, vec3(0.24, 0.52, 0.98), box * (1.0 - cov(2.0 - inb)));
    put(acc, mix(mix(vec3(0.5, 0.56, 0.62), vec3(0.95, 0.96, 0.98), sstep(3.0, -3.0, ao)), vec3(1.0, 0.28, 0.2), rt * step(q.y, u_gr.x) * 0.5), cov(abs(ao) - 4.3) * inY);
    // the flare where the light ends on the outer edge
    vec2 fd = abs(q - vec2(u_ga.x + (yv < u_ga.y ? KU : KL) * (yv - u_ga.y), yv));
    put(acc, vec3(1.0, 0.97, 0.93), on * (exp(-fd.y / 1.6 - fd.x / 28.0) + exp(-fd.x / 1.6 - fd.y / 14.0) + 0.7 * exp(-length(fd) / 9.0)));
    // the cover: a sky, a rose plane, a slate one
    vec2 c = (p - u_cc.xy) / u_cc.z;
    vec3 art = mix(vec3(0.97, 0.84, 0.7), vec3(0.84, 0.63, 0.6), sstep(0.05, 0.6, c.y + 0.2 * c.x));
    art = mix(art, vec3(0.74, 0.54, 0.55), step(0.49 - 0.27 * c.x, c.y) * 0.75);
    art = mix(art, mix(vec3(0.42, 0.47, 0.58), vec3(0.24, 0.29, 0.42), sstep(0.5, 1.0, c.y + 0.3 * c.x)), step(0.53 + 0.22 * c.x, c.y));
    put(acc, art, step(0.0, min(c.x, c.y)) * step(max(c.x, c.y), 1.0) * u_cc.w);
    acc *= u_gv.w;
    finish(acc, u_t.y * lamps(px));
}
