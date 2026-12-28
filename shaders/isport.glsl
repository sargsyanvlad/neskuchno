// Neskuchno ID8 SPORT, the plate (0.9.0, the look ID8M; redrawn Dec 6 2026 after the owner's picture "ID8 Sport", and 0.20.0 with its details, in
// Neskuchno's own drawing): a six-sided plate of deep blue glass pointing left and right, cut by two gaps that lean with the rev bar. Its glass is
// lighter along its top and bottom, more so to the right, and engraved with fine lines along the lean; left of the first gap a red stripe with a
// sharp left edge, brightest a third of the way down, that dissolves on its right into fine red, then blue lines; between the gaps a black band
// under the gear (D6), the speed under it on the blue; right of the second the plate's point. The edges light blue: the top, the bottom and the
// upper left one bright with a highlight, the lower ones dim, a faint reflection under the plate. The drive mode's box at the bottom left (its
// name is a text layer). On the tyres' page, round the car (the info layer's): rings of dots, a trail of light before it, a leader from each
// wheel to a line under its tyre's pressure (the lines plain, never green or yellow: no tyre status is read). The rev bar is isrev's, the gauges
// isgauge's. Until 0.20.0 AMBER's road and POKER's car were drawn here (now horizon's and isgauge's).
// Small and without a loop or a texture read, as cluster-render's author advises; every other look gives it a 1 px rectangle.
uniform vec4 u_ia;   // the layer's alpha, -, the drive box's half width (0: none), its middle x
uniform vec4 u_pa;   // the plate's left point x, y, its right point x, y
uniform vec4 u_pb;   // the plate's top y, bottom y, its top left corner's x, its bottom left corner's x
uniform vec4 u_pc;   // its top right corner's x, its bottom right corner's x, the first gap's x at the top y, the second's
uniform vec4 u_pd;   // the black band's top y, bottom y, the lean (px left per px down), the red stripe's left edge's x at the top y
uniform vec4 u_ic;   // the car's middle x, y, the drive box's middle y, the alpha of what is round the car (0 off the tyres' page)
uniform vec4 u_c0;   // ink (rgb), -
uniform vec4 u_c1;   // red (rgb), -
uniform vec4 u_c3;   // the edges' light blue (rgb), -
uniform vec4 u_c4;   // the plate's deep blue (rgb), -

// how far p is outside the line from a to b (the plate's corners go round clockwise)
float hp(vec2 p, vec2 a, vec2 b) { vec2 d = normalize(b - a); return (p.x - a.x) * d.y - (p.y - a.y) * d.x; }
// fine lines w px apart across x, each about a third of that wide
float fine(float x, float w) { return pow(0.5 + 0.5 * cos(x * TAU / w), 3.0); }
float seg(vec2 p, vec2 a, vec2 b) { vec2 pa = p - a, ba = b - a; return length(pa - ba * clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0)); }

void main() {
    vec2 px = u_box.xy + v_uv * u_box.zw, p = at(px);
    vec4 acc = vec4(0.0);
    vec3 lb = u_c3.rgb, R = u_c1.rgb;
    float k = u_pd.z, nk = inversesqrt(1.0 + k * k);
    // the plate, the gaps (s: x moved along the lean up to the top; g1, g2: from each gap, + right of it), the band; t: 0 at its top .. 1 at its foot
    float dA = max(max(u_pb.x - p.y, p.y - u_pb.y), max(max(hp(p, u_pa.xy, vec2(u_pb.z, u_pb.x)), hp(p, vec2(u_pc.x, u_pb.x), u_pa.zw)),
        max(hp(p, u_pa.zw, vec2(u_pc.y, u_pb.y)), hp(p, vec2(u_pb.w, u_pb.y), u_pa.xy))));
    float inA = cov(dA), s = p.x + (p.y - u_pb.x) * k, g1 = (s - u_pc.z) * nk, g2 = (s - u_pc.w) * nk;
    float og = cov(-min(abs(g1) - 4.5, abs(g2) - 3.0)), lf = step(g1, 0.0), t = (p.y - u_pb.x) / (u_pb.y - u_pb.x);
    float band = step(u_pd.x, p.y) * step(p.y, u_pd.y) * step(0.0, g1) * step(g2, 0.0);
    // the glass: the deep blue, lighter along the top and the foot (more to the right) and under the band's line; its engraved lines, clearest
    // near the top and the foot, coming and going across the plate
    float rx = sstep(u_pa.x, u_pa.z, p.x), up = exp(-(p.y - u_pb.x) / 44.0), dn = exp(-(u_pb.y - p.y) / 52.0);
    float f = 0.74 + 0.26 * rx + up * mix(0.35, 0.85, rx) + dn * mix(0.45, 1.05, rx);
    f += fine(s, 9.25) * (0.12 + 0.72 * (up + dn)) * (0.55 + 0.45 * sin(s * 0.013 + 1.5)) * mix(0.75, 1.0, rx) * step(-150.0, g1);
    put(acc, mix(u_c4.rgb * f, vec3(0.003, 0.005, 0.011), band), inA * og * 0.97);
    // the red stripe (x1: px right of its left edge), then its lines
    float x1 = s - u_pd.w, st = sstep(-0.5, 0.36, t) * sstep(1.0, 0.36, t) * lf * inA;
    put(acc, R * vec3(0.56, 0.3, 0.5), cov(-x1 * nk) * sstep(116.0, 88.0, x1) * st * (0.62 + 0.3 * sstep(0.0, 100.0, x1)));
    put(acc, mix(R, lb * 0.55, sstep(108.0, 128.0, x1)), fine(x1, 7.4) * sstep(40.0, 96.0, x1) * sstep(168.0, 124.0, x1) * st * 0.75);
    // the edges (e: how bright each is) with a highlight running along them and their glow inwards; each panel's edge right of a gap, brighter
    // upwards; the band's top and bottom, fading at their left end
    float e = max(mix(0.85, 0.32, sstep(0.42, 0.75, t)), step(u_pb.y - 3.0, p.y)), hl = pow(0.5 + 0.5 * sin(p.x * 0.0085 + 2.2 + t * 2.0), 6.0);
    put(acc, mix(lb, vec3(0.86, 0.95, 1.0), hl * 0.8), cov(abs(dA + 1.0) - 0.9) * e + exp(-abs(dA) / 5.0) * 0.2 * e);
    put(acc, lb, cov(min(abs(g1 - 5.4), abs(g2 - 3.9)) - 0.7) * inA * mix(1.0, 0.4, t));
    put(acc, mix(lb, vec3(0.86, 0.95, 1.0), hl * 0.6), (cov(min(abs(p.y - u_pd.x), abs(p.y - u_pd.y)) - 0.8) + exp(-min(abs(p.y - u_pd.x), abs(p.y - u_pd.y)) / 4.0) * 0.25)
        * step(4.5, g1) * step(g2, -3.0) * inA * sstep(0.0, 120.0, g1));
    // its reflection under it
    put(acc, lb * 0.5, exp(-abs(p.y - u_pb.y - 9.0) / 2.6) * 0.35 * step(u_pb.y + 2.0, p.y) * sstep(u_pb.w, u_pb.w + 200.0, p.x) * sstep(u_pc.y, u_pc.y - 60.0, p.x));
    // round the car (q: px from its middle): the rings of dots, 18.5 px apart, the trail of light; the leaders (lo: the rear ones; L: their height)
    // and the lines, each brighter at its left end
    vec2 q = p - u_ic.xy;
    float x = abs(q.x), r = length(q), n = floor(r / 18.5 + 0.5), lo = step(0.0, q.y), L = mix(-99.0, 119.0, lo), tx = q.x + (q.y + 118.0) * 0.5;
    put(acc, lb, u_ic.w * (cov(length(vec2(r - n * 18.5, (fract(atan(q.y, q.x) / TAU * floor(n * 19.4)) - 0.5) * 6.0)) - 0.7) * 0.6 * sstep(40.0, 90.0, r) * sstep(222.0, 120.0, r)
        + (0.09 + 0.12 * cov(abs(abs(tx) - 42.0) - 0.8)) * step(abs(tx), 43.0) * sstep(-212.0, -140.0, q.y) * step(q.y, -100.0)));
    vec2 b = vec2(x, q.y), h = vec2(86.0, L);
    put(acc, vec3(0.9, 0.93, 0.97), cov(min(seg(b, h, vec2(123.0, L)), seg(b, h, vec2(70.0, L + mix(26.0, -26.0, lo)))) - 0.8) * 0.9 * u_ic.w);
    put(acc, mix(vec3(0.78, 0.88, 1.0), vec3(0.3, 0.36, 0.44), (q.x + mix(219.0, -127.0, step(0.0, q.x))) / 92.0), cov(sdBox(vec2(x - 173.0, q.y - L), vec2(46.0, 1.7), 1.7)) * u_ic.w);
    // the drive mode's box, leaning, a little lighter at its top
    vec2 d = vec2(p.x - u_ia.w + (p.y - u_ic.z) * k, p.y - u_ic.z);
    float bx = sdBox(d, vec2(u_ia.z, 16.5), 5.0);
    put(acc, vec3(0.05, 0.06, 0.08), cov(bx) * sstep(16.0, -16.0, d.y) * step(1.0, u_ia.z));
    put(acc, u_c0.rgb * mix(0.95, 0.6, sstep(-16.0, 16.0, d.y)), (cov(abs(bx) - 0.8) + exp(-abs(bx) / 3.0) * 0.2) * step(1.0, u_ia.z));
    finish(acc * u_ia.x, u_t.y * lamps(px));
}
