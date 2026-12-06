// Neskuchno ID8 SPORT, the plate (0.9.0, the look ID8M; redrawn Dec 6 2026 after the owner's picture "ID8 Sport", in Neskuchno's own drawing):
//   a six-sided plate pointing left and right, cut by two gaps that lean with the rev bar. Left of the first: the car seen from above in
//   dotted rings, a red stripe fading downwards, the tyres' lines (neutral grey, brighter while the pressure is known: Neskuchno reads no
//   tyre status, so none of a status's green; the numbers are text layers). Between
//   the gaps a black band under the gear (D6), the speed under it on the blue; right of the second the plate's point. Light blue edges.
//   The drive mode's box at the bottom left (its name is a text layer). The rev bar and the gauges are the isrev layer's.
// Small and without a loop or a texture read, as cluster-render's author advises; every other look gives it a 1 px rectangle.
uniform vec4 u_ia;   // the layer's alpha, the tyres' lines shown (0 / 1), the drive box's half width (0: none), its middle x
uniform vec4 u_pa;   // the plate's left point x, y, its right point x, y
uniform vec4 u_pb;   // the plate's top y, bottom y, its top left corner's x, its bottom left corner's x
uniform vec4 u_pc;   // its top right corner's x, its bottom right corner's x, the first gap's x at the top y, the second's
uniform vec4 u_pd;   // the black band's top y, bottom y, the lean (px left per px down), the red stripe's x at the top y
uniform vec4 u_ic;   // the car's middle x, y, the drive box's middle y, -
uniform vec4 u_iv;   // a tyre's pressure known (1) or not (0): front left, front right, rear left, rear right
uniform vec4 u_c0;   // ink (rgb), -
uniform vec4 u_c1;   // red (rgb), -
uniform vec4 u_c3;   // the edges' light blue (rgb), -
uniform vec4 u_c4;   // the plate's deep blue (rgb), -
uniform vec4 u_c5;   // the car (rgb), -

// how far p is outside the line from a to b (the plate's corners go round clockwise)
float hp(vec2 p, vec2 a, vec2 b) { vec2 d = normalize(b - a); return (p.x - a.x) * d.y - (p.y - a.y) * d.x; }
float seg(vec2 p, vec2 a, vec2 b) { vec2 pa = p - a, ba = b - a; return length(pa - ba * clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0)); }

void main() {
    vec2 p = u_box.xy + v_uv * u_box.zw;
    vec4 acc = vec4(0.0);
    vec3 lb = u_c3.rgb, ink = u_c0.rgb;
    float k = u_pd.z, nk = inversesqrt(1.0 + k * k);
    // the plate, the gaps (s: x moved along the lean up to the top; g1, g2: from each gap, + right of it), the band
    float dA = max(max(u_pb.x - p.y, p.y - u_pb.y), max(max(hp(p, u_pa.xy, vec2(u_pb.z, u_pb.x)), hp(p, vec2(u_pc.x, u_pb.x), u_pa.zw)),
        max(hp(p, u_pa.zw, vec2(u_pc.y, u_pb.y)), hp(p, vec2(u_pb.w, u_pb.y), u_pa.xy))));
    float inA = cov(dA), s = p.x + (p.y - u_pb.x) * k, g1 = (s - u_pc.z) * nk, g2 = (s - u_pc.w) * nk;
    float og = cov(-min(abs(g1) - 4.5, abs(g2) - 3.0)), lf = step(g1, 0.0);
    float band = step(u_pd.x, p.y) * step(p.y, u_pd.y) * step(0.0, g1) * step(g2, 0.0);
    vec2 q = p - u_ic.xy;
    float r = length(q);
    // the panels: deep blue, lighter round the car on the left, in fine lines along the lean on the right, lighter at the top; the band black
    vec3 c = u_c4.rgb * mix(0.9 + 0.16 * sin(s * 1.4), 0.48 + 0.8 * exp(-r / 110.0), lf) * mix(1.08, 0.95, sstep(u_pb.x, u_pb.y, p.y));
    put(acc, mix(c, vec3(0.004, 0.008, 0.018), band), inA * og * 0.97);
    // the dotted rings round the car, brighter near it
    float dr = abs(fract(r / 24.0 + 0.5) - 0.5) * 24.0, da = abs(fract(atan(q.y, q.x) * r / 7.5 + 0.5) - 0.5) * 7.5;
    put(acc, lb, cov(length(vec2(dr, da)) - 1.1) * sstep(70.0, 100.0, r) * sstep(270.0, 120.0, r) * lf * inA * 0.75);
    // the red stripe, finely lined, fading downwards
    put(acc, u_c1.rgb * (0.7 + 0.3 * sin(s * 1.6)), sstep(46.0, 14.0, abs(s - u_pd.w) * nk) * sstep(600.0, 170.0, p.y) * lf * inA * 0.6);
    // the edges: the plate's (and its glow), each panel's right of a gap, the band's top and bottom
    put(acc, lb, cov(abs(dA + 1.0) - 0.8) * 0.85 + exp(-abs(dA) / 4.0) * 0.12);
    put(acc, lb, cov(min(abs(g1 - 5.2), abs(g2 - 3.6)) - 0.6) * inA * 0.75);
    put(acc, lb, cov(min(abs(p.y - u_pd.x), abs(p.y - u_pd.y)) - 0.7) * step(4.5, g1) * step(g2, -3.0) * inA * 0.8);
    // the car from above, its front up: shadow, body (lighter down the middle, narrower to its ends), windscreen (wider at its foot) and rear
    // window, the roof's line, the bonnet's ridge, mirrors, head and tail lights
    float body = sdBox(vec2(q.x * (1.0 + 0.1 * q.y * q.y / 14884.0), q.y), vec2(48.0, 122.0), 34.0);
    put(acc, vec3(0.0), exp(-max(body, 0.0) / 12.0) * 0.6 * inA);
    put(acc, u_c5.rgb * (1.3 - 0.6 * q.x * q.x / 2304.0 - 0.18 * q.y / 122.0), cov(body));
    put(acc, vec3(0.015, 0.03, 0.08), cov(min(sdBox(vec2(q.x * (1.0 + (q.y + 30.0) / 70.0), q.y + 30.0), vec2(36.0, 15.0), 8.0), sdBox(q - vec2(0.0, 72.0), vec2(32.0, 15.0), 7.0))));
    put(acc, u_c5.rgb * 1.6, cov(abs(q.x) - 7.0) * step(q.y, -55.0) * step(-112.0, q.y) * 0.35);
    put(acc, u_c5.rgb * 1.5, cov(abs(sdBox(q - vec2(0.0, 22.0), vec2(37.0, 33.0), 6.0)) - 0.8) * 0.6);
    put(acc, u_c5.rgb * 0.85, cov(sdBox(vec2(abs(q.x) - 53.0, q.y + 40.0), vec2(6.0, 4.0), 3.0)));
    put(acc, u_c1.rgb, cov(sdBox(vec2(abs(q.x) - 21.0, q.y - 111.0), vec2(10.0, 2.5), 2.0)));
    put(acc, vec3(0.85, 0.93, 1.0), cov(sdBox(vec2(abs(q.x) - 21.0, q.y + 109.0), vec2(9.0, 2.2), 2.0)) * 0.9);
    // the tyres' lines: a line (neutral, never a tyre status's green: brighter at its left end while the pressure is known) and a leader to the car
    vec2 a = abs(q - vec2(0.0, 10.0));
    float tv = mix(mix(u_iv.x, u_iv.y, step(0.0, q.x)), mix(u_iv.z, u_iv.w, step(0.0, q.x)), step(10.0, q.y));
    put(acc, ink * mix(0.45, 0.95 - 0.5 * sstep(125.0, 175.0, q.x + 309.0 * step(q.x, 0.0)), tv),
        cov(abs(a.y - 98.0) - 1.2) * step(114.0, a.x) * step(a.x, 195.0) * u_ia.y);
    put(acc, ink * 0.85, cov(min(seg(a, vec2(61.5, 74.5), vec2(80.5, 98.0)), seg(a, vec2(80.5, 98.0), vec2(108.0, 98.0))) - 0.75) * u_ia.y);
    // the drive mode's box, leaning
    vec2 d = vec2(p.x - u_ia.w + (p.y - u_ic.z) * k, p.y - u_ic.z);
    float bx = sdBox(d, vec2(u_ia.z, 16.5), 5.0);
    put(acc, ink * 0.85, (cov(abs(bx) - 0.7) + exp(-abs(bx) / 3.0) * 0.2) * step(1.0, u_ia.z));
    acc *= u_ia.x;
    finish(acc, u_t.y);
}
