// Neskuchno ID8 SPORT's coolant and fuel gauges (0.20.0: a layer of their own, isrev's until then; Dec 6 2026, after the owner's picture "ID8 Sport",
//   in Neskuchno's own drawing): two slanted glass bars, their top left corner cut, a bright line on the right with a gap before it, seven
//   segments lit from the foot, white at the level and greyer down, finely lined (whole segments, the model's; the coolant's red past its hot
//   end); without a value an empty dim track, never a mark that would read as a level; a thermometer in waves and a fuel pump beside them;
//   a thin leaning line between the two gauges.
// AMBER's and POKER's car from behind, in the same layer (0.20.0: from isport; ID8 SPORT and they never show together, a morph fades one into the
//   other), in Neskuchno's own drawing: its shadow, tyres, body and cabin, the rear window, the tail lights, the bumper, the exhausts. AMBER's
//   stands on the road between its dials (the horizon layer's), in the picture's px pressed to 0.97 of its height about its top (as the dials);
//   POKER's (0.18.0) u_lv.z times as large, its middle at y u_lv.w, on the road between its dials' feet.
// WHITE's ground (0.25.0), in the same layer, skipped while its alpha is 0: between its dials (the faces layer's) two dim slanted stripes and a white
//   line over BMW's strip, its ends turned down.
// Small and without a loop or a texture read; every other look gives it a 1 px rectangle.
uniform vec4 u_g0;   // the coolant gauge: its left edge's x at its foot, the foot's y, the top's y, its fill (fraction, whole sevenths, -1: none)
uniform vec4 u_g1;   // the fuel gauge, likewise
uniform vec4 u_gz;   // the gauges' alpha, the coolant's hot end (fraction, a segment's edge), the lean (px right per px up), their width
uniform vec4 u_c0;   // ink (rgb), -
uniform vec4 u_c1;   // red (rgb), -
uniform vec4 u_lv;   // the car from behind: its alpha, -, POKER's scale (0: AMBER's), its middle's y
uniform vec4 u_wg;   // WHITE's ground: its alpha, the line over BMW's strip's (0 under a message's card), -, -

float seg(vec2 p, vec2 a, vec2 b) { vec2 pa = p - a, ba = b - a; return length(pa - ba * clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0)); }

vec4 behind(vec2 p) {
    vec4 l = vec4(0.0);
    vec2 c = mix(vec2(abs(p.x - 960.0), (p.y - 52.0) / 0.97 - 408.0), vec2(abs(p.x - 960.0), p.y - u_lv.w) / max(u_lv.z, 0.01), step(0.01, u_lv.z));     // from its middle, in its own px
    float w = 72.0 + 0.34 * (c.y + 95.0);       // the cabin's half width, narrower at the roof
    // its shadow, the tyres, the body and the cabin (the mirrors), lit along its top edges and the roof's
    put(l, vec3(0.0), exp(-max(max(c.x - 100.0, abs(c.y - 92.0) - 4.0), 0.0) / 9.0) * 0.7);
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
    return l;
}

vec4 gauges(vec2 p) {
    vec4 acc = vec4(0.0);
    vec3 ink = u_c0.rgb;
    float k = u_gz.z, w = u_gz.w;
    // the thin line between the two (43 px right of the coolant's), and which gauge p belongs to (R: 0 the coolant's, 1 the fuel's)
    float y = u_g0.y - p.y, h = u_g0.y - u_g0.z, t = y / h, gu = p.x - u_g0.x - y * k - w - 43.0, R = step(0.0, gu);
    put(acc, vec3(0.32, 0.42, 0.56), cov(abs(gu) * 0.87 - 0.6) * clamp(4.4 * t * (1.0 - t), 0.0, 1.0) * 0.9);
    // the gauge: u px right of its left edge, t 0 at its foot .. 1 at its top (both stand on one line), d how far outside it
    vec4 g = mix(u_g0, u_g1, R);
    float u = p.x - g.x - y * k, has = 0.45 + 0.55 * step(-0.5, g.w), lit = step(t, g.w);
    float d = max(max(abs(u - w * 0.5) - w * 0.5, abs(y - h * 0.5) - h * 0.5), (y - h - u + 9.0) * 0.7);
    put(acc, vec3(0.02, 0.024, 0.032), cov(d));
    // its segments (4 px of black before the bright line on the right); its outline: the left edge thin, the right one and the top bright
    vec3 c = mix(vec3(0.17, 0.18, 0.21) * (1.15 - 0.5 * u / w), ink * (0.36 + 0.64 * pow(clamp(t / max(g.w, 0.01), 0.0, 1.0), 1.3)) * (0.88 + 0.12 * sin(p.y * 2.1)), lit);
    put(acc, mix(c, u_c1.rgb * (0.7 + 0.3 * t), step(u_gz.y + 2.0 * R, t) * lit), cov(max(d + 2.0, u - w + 6.0)) * step(2.5, fract(t * 7.0) * h / 7.0) * mix(0.55, 1.0, has));
    put(acc, ink * has, cov(abs(d) - 0.7) * mix(0.5, 0.95, max(step(w * 0.5, u), step(h - 10.0, y))));
    // its icon, 46 px left of it and 50 over its foot: a thermometer with its marks over two waves; a fuel pump (body, foot, hose, window)
    vec2 v = (p - vec2(g.x + 50.0 * k - 46.0, g.y - 50.0)) * 0.8, f = v + vec2(3.0, 0.0);
    float wy = v.y - 1.5 * sin(v.x * 0.7), tk = max(abs(v.x - 4.5) - 3.0, abs(mod(v.y + 14.0, 5.0) - 1.0) - 0.8);
    put(acc, ink, (cov(min(sdBox(v + vec2(0.0, 5.0), vec2(1.8, 9.5), 1.8), length(v - vec2(0.0, 6.0)) - 3.8))
        + cov(tk) * step(-14.5, v.y) * step(v.y, 0.5) + cov(min(abs(wy - 13.0), abs(wy - 17.5)) - 0.8) * step(abs(v.x), 15.0)) * (1.0 - R));
    float pump = min(max(sdBox(f, vec2(7.0, 11.0), 1.5), 0.5 - sdBox(f + vec2(0.0, 5.0), vec2(4.5, 3.5), 1.0)), sdBox(f - vec2(0.0, 11.0), vec2(9.0, 1.2), 0.5));
    put(acc, ink, cov(min(pump, min(min(seg(v, vec2(4.0, -7.0), vec2(9.0, -4.0)), max(abs(v.x - 9.0), abs(v.y - 1.5) - 5.5)), seg(v, vec2(9.0, 7.0), vec2(6.5, 9.5))) - 1.0)) * R);
    return acc;
}

vec4 ground(vec2 p) {
    vec4 z = vec4(0.0);
    float x = p.x + 0.55 * p.y - 1240.0;
    put(z, mix(vec3(0.02, 0.3, 0.38), vec3(0.42, 0.04, 0.09), step(0.0, x)), cov(abs(abs(x) - 28.0) - 21.0) * sstep(129.0, 160.0, p.y) * sstep(330.0, 170.0, p.y) * 0.6);
    put(z, vec3(0.8), cov(abs(length(vec2(max(abs(p.x - 960.0) - 300.0, 0.0), p.y - 654.0)) - 10.0) - 0.9) * step(p.y, 652.0) * u_wg.y);
    return z;
}

void main() {
    vec2 p = u_box.xy + v_uv * u_box.zw;
    vec4 acc = vec4(0.0);
    if (u_gz.x > 0.0) acc = gauges(p) * u_gz.x;
    if (u_lv.x > 0.0) { vec4 l = behind(p) * u_lv.x; acc = l + acc * (1.0 - l.a); }
    if (u_wg.x > 0.0) { vec4 l = ground(p) * u_wg.x; acc = l + acc * (1.0 - l.a); }
    finish(acc, u_t.y);
}
