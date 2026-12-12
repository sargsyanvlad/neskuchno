// Neskuchno ID8 SPORT, the plate (0.9.0, the look ID8M; redrawn Dec 6 2026 after the owner's picture "ID8 Sport", in Neskuchno's own drawing):
//   a six-sided plate pointing left and right, cut by two gaps that lean with the rev bar. Left of the first: the car seen from above (the
//   one car of every look since Dec 6 2026, shaders/car.glsl), a red stripe fading downwards (0.10.2, the owner: the TPMS widget laconic:
//   the dotted rings round the car and the tyres' lines and leaders went; the numbers round it are text layers). Between
//   the gaps a black band under the gear (D6), the speed under it on the blue; right of the second the plate's point. Light blue edges.
//   The drive mode's box at the bottom left (its name is a text layer). The rev bar and the gauges are the isrev layer's.
// 0.11.0: LENS's road at night between its dials (the shift layer's, with the horizon) in the same layer (64 of 64 layers; ID8 SPORT and
//   LENS never show together, a morph fades one into the other): dashed lane lines in perspective, a car from behind in Neskuchno's own
//   drawing (its shadow, tyres, body and cabin, the rear window, the tail lights, the bumper, the exhausts), in the picture's px pressed to
//   0.97 of its height about its top (as the dials).
// POKER (0.18.0): LENS's car alone (no horizon, road or lane lines: its own are the bg layer's), u_lv.z times as large, its middle at y u_lv.w,
//   on the road between its dials' feet, as the owner's picture has one.
// Small and without a loop or a texture read, as cluster-render's author advises; every look without either gives it a 1 px rectangle.
uniform vec4 u_lv;   // LENS: alpha, amber (0..1: AMBER, 0.12.0; the horizon's warm glow); POKER (0.18.0): the car's scale (0: LENS's), its middle's y
uniform vec4 u_ia;   // the layer's alpha, the tyres shown (0 / 1; 0.10.2: not drawn here any more), the drive box's half width (0: none), its middle x
uniform vec4 u_pa;   // the plate's left point x, y, its right point x, y
uniform vec4 u_pb;   // the plate's top y, bottom y, its top left corner's x, its bottom left corner's x
uniform vec4 u_pc;   // its top right corner's x, its bottom right corner's x, the first gap's x at the top y, the second's
uniform vec4 u_pd;   // the black band's top y, bottom y, the lean (px left per px down), the red stripe's x at the top y
uniform vec4 u_ic;   // the car's middle x, y, the drive box's middle y, the car's alpha (0.9.4: 0 off the tyres' page)
uniform vec4 u_c0;   // ink (rgb), -
uniform vec4 u_c1;   // red (rgb), -
uniform vec4 u_c3;   // the edges' light blue (rgb), -
uniform vec4 u_c4;   // the plate's deep blue (rgb), -

// how far p is outside the line from a to b (the plate's corners go round clockwise)
float hp(vec2 p, vec2 a, vec2 b) { vec2 d = normalize(b - a); return (p.x - a.x) * d.y - (p.y - a.y) * d.x; }

void main() {
    vec2 p = u_box.xy + v_uv * u_box.zw;
    vec4 acc = vec4(0.0), l = vec4(0.0);
    if (u_ia.x > 0.0) {
    vec3 lb = u_c3.rgb;
    float k = u_pd.z, nk = inversesqrt(1.0 + k * k);
    // the plate, the gaps (s: x moved along the lean up to the top; g1, g2: from each gap, + right of it), the band
    float dA = max(max(u_pb.x - p.y, p.y - u_pb.y), max(max(hp(p, u_pa.xy, vec2(u_pb.z, u_pb.x)), hp(p, vec2(u_pc.x, u_pb.x), u_pa.zw)),
        max(hp(p, u_pa.zw, vec2(u_pc.y, u_pb.y)), hp(p, vec2(u_pb.w, u_pb.y), u_pa.xy))));
    float inA = cov(dA), s = p.x + (p.y - u_pb.x) * k, g1 = (s - u_pc.z) * nk, g2 = (s - u_pc.w) * nk;
    float og = cov(-min(abs(g1) - 4.5, abs(g2) - 3.0)), lf = step(g1, 0.0);
    float band = step(u_pd.x, p.y) * step(p.y, u_pd.y) * step(0.0, g1) * step(g2, 0.0);
    vec2 q = (p - u_ic.xy) / 1.12;                  // round the car in the picture's px: the plate is 1.12 times as large (IS_K, Dec 7 2026)
    float r = length(q);
    // the panels: deep blue, lighter round the car on the left, in fine lines along the lean on the right, lighter at the top; the band black
    vec3 c = u_c4.rgb * mix(0.9 + 0.16 * sin(s * 1.4), 0.48 + 0.8 * exp(-r / 110.0), lf) * mix(1.08, 0.95, sstep(u_pb.x, u_pb.y, p.y));
    put(acc, mix(c, vec3(0.004, 0.008, 0.018), band), inA * og * 0.97);
    // the red stripe, finely lined, fading downwards
    put(acc, u_c1.rgb * (0.7 + 0.3 * sin(s * 1.6)), sstep(51.5, 15.7, abs(s - u_pd.w) * nk) * sstep(602.0, 121.0, p.y) * lf * inA * 0.6);
    // the edges: the plate's (and its glow), each panel's right of a gap, the band's top and bottom
    put(acc, lb, cov(abs(dA + 1.0) - 0.8) * 0.85 + exp(-abs(dA) / 4.0) * 0.12);
    put(acc, lb, cov(min(abs(g1 - 5.2), abs(g2 - 3.6)) - 0.6) * inA * 0.75);
    put(acc, lb, cov(min(abs(p.y - u_pd.x), abs(p.y - u_pd.y)) - 0.7) * step(4.5, g1) * step(g2, -3.0) * inA * 0.8);
    // the car from above, its front up (shaders/car.glsl: Dec 6 2026, the owner: the same car in every look), 1.4 times M's, 7.83 px down
    carIcon(acc, q - vec2(0.0, 7.83), 1.4, u_ic.w);
    // the drive mode's box, leaning
    vec2 d = vec2(p.x - u_ia.w + (p.y - u_ic.z) * k, p.y - u_ic.z);
    float bx = sdBox(d, vec2(u_ia.z, 16.5), 5.0);
    put(acc, u_c0.rgb * 0.85, (cov(abs(bx) - 0.7) + exp(-abs(bx) / 3.0) * 0.2) * step(1.0, u_ia.z));
    acc *= u_ia.x;
    }
    if (u_lv.x > 0.0) {
        float pk = step(0.01, u_lv.z);                  // POKER: the car alone, smaller
        vec2 h = vec2(abs(p.x - 960.0), 52.0 + (p.y - 52.0) / 0.97), c = mix(vec2(h.x, h.y - 460.0), vec2(h.x, p.y - u_lv.w) / max(u_lv.z, 0.01), pk);     // about the middle; the car's
        float dy = h.y - 252.0, w = 72.0 + 0.34 * (c.y + 95.0), wm = u_lv.y, fx = smoothstep(560.0, 380.0, h.x) * (1.0 - pk);       // (w: the cabin's half width, narrower at the roof)
        // the horizon over the road (0.12.1: here from the shift layer): a blue haze (AMBER: a warm glow, taller, in the middle), the hills dark
        // against it
        put(l, mix(vec3(0.18, 0.25, 0.34), vec3(0.5, 0.41, 0.43), wm), exp((h.y - 296.0) / (36.0 + 4.0 * wm) - h.x * h.x * wm / 70000.0) * step(h.y, 298.0) * fx);
        put(l, vec3(0.03, 0.045, 0.065), cov(300.0 - 32.0 * exp(-(h.x - 280.0) * (h.x - 280.0) / 14000.0) - h.y) * step(h.y, 298.0) * fx);
        // the road under the horizon, darker nearer; its lane lines in perspective, dashed (shorter far away), fading out at the dials' foot
        put(l, vec3(0.07, 0.1, 0.135), fx * step(298.0, h.y) * exp((298.0 - h.y) / 160.0) * smoothstep(600.0, 560.0, h.y));
        put(l, vec3(0.86, 0.89, 0.93), cov(abs(h.x - 0.95 * dy) - 0.6 - dy * 0.016) * step(fract(620.0 / max(dy, 1.0)), 0.45)
            * smoothstep(300.0, 345.0, h.y) * smoothstep(595.0, 555.0, h.y) * 0.85 * (1.0 - pk));
        // the car from behind: its shadow, the tyres, the body and the cabin (the mirrors), lit along its top edges and the roof's
        put(l, vec3(0.0), exp(-max(max(c.x - 100.0, abs(c.y - 92.0) - 4.0), 0.0) / 9.0) * 0.7);      // (in the car's own px: POKER's smaller)
        put(l, vec3(0.012), cov(max(abs(c.x - 86.0) - 16.0, abs(c.y - 78.0) - 14.0)));
        float b = min(min(sdBox(c - vec2(0.0, 26.0), vec2(104.0, 50.0), 16.0), max((c.x - w) * 0.95, abs(c.y + 57.0) - 38.0)),
            max(abs(c.x - 104.0) - 10.0, abs(c.y + 34.0) - 6.0));
        put(l, mix(vec3(0.12, 0.13, 0.16), vec3(0.025, 0.028, 0.035), smoothstep(-30.0, 76.0, c.y)), cov(b));
        put(l, vec3(0.46, 0.49, 0.55), cov(abs(b + 0.8) - 0.7) * smoothstep(10.0, -60.0, c.y) + cov(abs(c.y + 93.0) - 1.5) * step(c.x, w - 6.0) * 0.6);
        // the rear window (lighter at its top), the tail lights wrapping round the corners, the bumper's line, the exhausts
        put(l, mix(vec3(0.1, 0.11, 0.13), vec3(0.01, 0.012, 0.016), smoothstep(-85.0, -40.0, c.y)), cov(max((c.x - w + 11.0) * 0.95, abs(c.y + 60.0) - 25.0)));
        float tl = min(max(abs(c.x - 74.0) - 28.0, abs(c.y + 8.0) - 2.2), max(abs(c.x - 99.5) - 2.5, abs(c.y + 2.0) - 8.0));
        put(l, vec3(1.0, 0.14, 0.1), cov(tl) + exp(-max(tl, 0.0) / 5.0) * 0.3);
        put(l, vec3(0.36, 0.38, 0.42), cov(abs(c.y - 46.0) - 0.6) * step(c.x, 92.0) * 0.6 + cov(max(abs(c.x - 62.0) - 10.0, abs(c.y - 62.0) - 3.0) - 0.5) * 0.8);
        l *= u_lv.x;
    }
    finish(l + acc * (1.0 - l.a), u_t.y);
}
