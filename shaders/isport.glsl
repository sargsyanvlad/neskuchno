// Neskuchno ID8 SPORT (0.9.0, the look ID8M; after the owner's picture of a curved-display sport view, in Neskuchno's own drawing):
//   the arrow: a wide band pointing right (its left side straight, its right side a point). Left of a divide that leans with the rev bar,
//     parallelogram tiles in deep blues, lighter round the car seen from above (the tyres round it are text layers); a red stripe on the
//     divide; right of it a dark plate under the gear and the speed (text layers); a light edge along the point;
//   the rev bar: a tall slanted bar right of the arrow, lit red from the bottom up to the rpm, white at the shift point, its top from the
//     ceiling in a brighter red, amber dashes from a lower predicted limit, ticks at its right edge (the numerals are text);
//   the coolant and oil bars on the right.
// Small and without a loop or a texture read, as cluster-render's author advises; every other look gives it a 1 px rectangle.
uniform vec4 u_ia;   // the layer's alpha, the rpm fraction (-1: none), the red end's start, the predicted limit (fractions)
uniform vec4 u_ib;   // the arrow: left x, the x where its point starts, top y, bottom y
uniform vec4 u_ic;   // the arrow's tip x, the tiles' width, the car's middle x, y
uniform vec4 u_ir;   // the rev bar's middle line: bottom x, bottom y, top x, top y
uniform vec4 u_iw;   // the rev bar's width, the shift flash 0..1, the steps of its scale, the divide's x on the arrow's middle line
uniform vec4 u_b0;   // the coolant bar: x, y, width, fill (-1: none)
uniform vec4 u_b1;   // the oil bar
uniform vec4 u_bz;   // the coolant bar's red start, the oil bar's, the bars' alpha, the oil bar's warm mark (-1: none)
uniform vec4 u_c0;   // ink (rgb), -
uniform vec4 u_c1;   // red (rgb), -
uniform vec4 u_c2;   // amber (rgb), -
uniform vec4 u_c3;   // the tiles' light blue (rgb), -
uniform vec4 u_c4;   // the tiles' deep blue and the plate (rgb), -
uniform vec4 u_c5;   // the car (rgb), -

void bar(inout vec4 acc, vec2 q, vec4 b, float red, float wm, float a) {
    q -= b.xy;
    float inb = step(0.0, q.x) * step(q.x, b.z);
    put(acc, vec3(0.45), cov(abs(q.y) - 1.0) * inb * a);
    put(acc, u_c1.rgb, cov(abs(q.y) - 2.0) * step(red * b.z, q.x) * inb * a);
    put(acc, u_c0.rgb, cov(abs(q.y) - 3.0) * cov(q.x - max(b.w, 0.0) * b.z) * step(0.0, q.x) * step(0.0, b.w) * a);
    put(acc, u_c2.rgb, step(abs(q.x - wm * b.z), 1.0) * step(abs(q.y), 6.0) * step(0.0, wm) * a);
}

void main() {
    vec2 p = u_box.xy + v_uv * u_box.zw;
    vec4 acc = vec4(0.0);
    // the arrow: straight on the left, a point on the right
    float my = 0.5 * (u_ib.z + u_ib.w), hh = 0.5 * (u_ib.w - u_ib.z), ay = abs(p.y - my);
    float k = (u_ic.x - u_ib.y) / hh;
    float dA = max(max(u_ib.x - p.x, ay - hh), (p.x + ay * k - u_ic.x) / sqrt(1.0 + k * k)), inA = cov(dA);
    // the divide and the tiles lean with the rev bar: sx is x moved along that lean to the middle line
    float sl = (u_ir.z - u_ir.x) / (u_ir.y - u_ir.w);
    float sx = p.x + (p.y - my) * sl, dv = (sx - u_iw.w) / sqrt(1.0 + sl * sl);
    vec2 t = vec2(sx / u_ic.y, p.y / (u_ic.y * 0.62));
    t.x += 0.5 * mod(floor(t.y), 2.0);
    vec2 f = fract(t);
    float h = fract(sin(dot(floor(t), vec2(12.9898, 78.233))) * 43758.5453);
    float gap = min(min(f.x, 1.0 - f.x) * u_ic.y, min(f.y, 1.0 - f.y) * u_ic.y * 0.62);
    vec2 q = p - u_ic.zw;
    float lt = exp(-length(q * vec2(0.7, 1.0)) / 230.0);
    vec3 tile = mix(u_c4.rgb * 1.7, u_c3.rgb, clamp(h * 0.6 + lt * 0.9 - 0.2, 0.0, 1.0));
    put(acc, tile, inA * cov(dv + 14.0) * mix(0.25, 0.85, cov(1.5 - gap)));
    put(acc, u_c4.rgb * mix(1.4, 0.6, sstep(u_ib.z, u_ib.w, p.y)), inA * cov(5.5 - dv) * 0.95);
    put(acc, u_c1.rgb * 0.9, inA * cov(abs(dv + 5.0) - 4.0));
    put(acc, u_c3.rgb * 1.2, cov(abs(dA + 1.0) - 0.8) * 0.5);
    // the car from above: its shadow, wheels, body (lit from the front), glass
    float body = sdBox(q, vec2(38.0, 86.0), 24.0);
    put(acc, vec3(0.0), exp(-max(body, 0.0) / 10.0) * 0.5);
    put(acc, vec3(0.02), cov(sdBox(vec2(abs(q.x) - 41.0, abs(q.y) - 50.0), vec2(6.0, 15.0), 3.0)));
    put(acc, u_c5.rgb * mix(1.25, 0.75, (q.y + 86.0) / 172.0), cov(body));
    put(acc, u_c4.rgb * 0.6, cov(sdBox(q - vec2(0.0, -6.0), vec2(28.0, 38.0), 12.0)) * 0.85);
    // the rev bar: lit from the bottom, its red end, the limit dashes, ticks on its right edge
    vec2 B = u_ir.xy;
    float H = B.y - u_ir.w, s = (B.y - p.y) / H, dx = p.x - mix(B.x, u_ir.z, s), w = u_iw.x * 0.5;
    float dR = max(abs(dx) - w, max(-s, s - 1.0) * H);
    float rpm = u_ia.y, lit = step(0.0, rpm) * step(s, rpm), redz = step(u_ia.z, s);
    vec3 hot = mix(mix(u_c1.rgb * 0.85, u_c1.rgb * 1.25, redz), vec3(1.0), u_iw.y * 0.7);
    put(acc, mix(u_c1.rgb * 0.16, u_c1.rgb * 0.32, redz), cov(dR) * 0.95);
    put(acc, hot * mix(0.75, 1.05, sstep(rpm - 0.25, rpm, s)), cov(dR) * lit);
    put(acc, mix(hot, vec3(1.0), 0.5), cov(abs(s - rpm) * H - 1.5) * cov(dR) * step(0.0, rpm));
    put(acc, u_c1.rgb, cov(abs(dR) - 1.0) * 0.8);
    put(acc, u_c2.rgb, cov(abs(dx + w + 5.0) - 2.0) * step(u_ia.w, s) * step(s, u_ia.z) * step(fract(s * 40.0), 0.5));
    float n = u_iw.z * 2.0, ts = s * n, dk = (ts - floor(ts + 0.5)) / n * H, maj = 1.0 - mod(floor(ts + 0.5), 2.0);
    put(acc, u_c0.rgb * mix(0.6, 1.0, maj), cov(abs(dk) - mix(0.8, 1.2, maj)) * step(w + 3.0, dx) * step(dx, w + 9.0 + 7.0 * maj) * step(-0.01, s) * step(s, 1.01));
    // the coolant and oil bars
    bar(acc, p, u_b0, u_bz.x, -1.0, u_bz.z);
    bar(acc, p, u_b1, u_bz.y, u_bz.w, u_bz.z);
    acc *= u_ia.x;
    finish(acc, u_t.y);
}
