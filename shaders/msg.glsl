// Neskuchno, BMW's own message drawn over the look (0.24.0; the owner, Dec 29 2026: "either read these messages and draw them on ours, or take
// them away"): over every other layer and word, a card at the bottom middle, over the upper half of BMW's own message box, which our layers cut in
// two: an icon and the car's own words (a text layer over this one). Below it, in BMW's strip, the box's lower half is covered in black, no wider than
// the box: BMW's clock, drive mode and gear stand beside it. Only while the car says that the message shows (shared/nsk_messages.js).
//   - the plate: opaque, darker downwards, its corners cut (u_ms.y) or round (u_ms.z), as the look's own cards; its edge in the message's colour (the
//     car's: red, yellow, green, white), with a glow under the upper one; a dark halo round it over the look;
//   - the icon: a triangle with "!" (red, yellow), a circle with "i" (white, green), or the car from above with what is open swung out.
// Also what the read and gear layers draw where there are no text layers: NO DATA while the speed is not valid, and the predicted limit chip.
// 0.25.0: and, under all of that, WHITE's needles and hubs: they pass over the dials' numerals, which are text layers, and this layer alone lies over those.
// The speed and the fuel on the left dial, the rpm and the oil on the right; a value that is not there has none.
uniform vec4 u_ul;   // NO DATA: x, y, px per texel, alpha
uniform vec4 u_lg;   // limit chip digit glyph indices x4 (tabular)
uniform vec4 u_lp;   // limit chip: centre x, y, digit height px, alpha (0 = none)
uniform vec4 u_lr;   // limit chip reason label (COLD OIL / HOT OIL): atlas rectangle
uniform vec4 u_c0;   // the chip's colour (rgb), -
uniform vec4 u_mb;   // the card: x, y, w, h
uniform vec4 u_ms;   // the card's alpha, its upper corners' cut and radius (px), the icon: 1 triangle, 2 circle, 3 the car
uniform vec4 u_mc;   // the plate's colour (rgb), the icon's middle: x
uniform vec4 u_me;   // the message's colour (rgb), -
uniform vec4 u_md;   // open doors: front left, front right, rear left, rear right
uniform vec4 u_w0;   // WHITE's needles' directions, the left dial's: the speed's sine and cosine from straight up, the fuel's from straight down (a cosine of 9: no value, no needle)
uniform vec4 u_w1;   // the right one's: the rpm's, the oil's
uniform vec4 u_wc;   // the needles' colour (rgb), WHITE's alpha
uniform vec4 u_mk;   // open tailgate, open bonnet; the box's lower half in BMW's strip: from x, to x

float num4(vec2 p, vec4 g, float h) {              // the chip's four digits, 0.76 of their height apart (nsk_model.js LIM_PITCH)
    float pw = 0.76 * h, i = clamp(floor(p.x / pw) + 2.0, 0.0, 3.0);
    return digit(p - vec2((i - 1.5) * pw, 0.0), i < 0.5 ? g.x : (i < 1.5 ? g.y : (i < 2.5 ? g.z : g.w)), h / 145.0);
}
float seg(vec2 p, vec2 a, vec2 b) { vec2 q = p - a, d = b - a; return length(q - d * clamp(dot(q, d) / dot(d, d), 0.0, 1.0)); }

// WHITE's: the needle p is nearer to (j 1: the small one, in the cone of the dial's foot), its hub at v = 0 (v up its scale's middle)
vec4 needles(vec2 p) {
    vec2 q = p - vec2(p.x < 960.0 ? 466.0 : 1454.0, 345.0);
    vec4 k = p.x < 960.0 ? u_w0 : u_w1;
    float j = step(max(abs(q.x) + 41.0, 70.0), q.y), n = mix(143.0, 83.0, j);
    vec2 v = vec2(q.x, mix(-q.y, q.y - 121.0, j)), e = mix(k.xy, k.zw, j);
    float l = dot(v, e) - n, h = length(v) - mix(45.0, 26.0, j);
    float d = min(h, max(abs(v.x * e.y - v.y * e.x) - (n - 0.75 * l) * 0.032, abs(l) - n)), a = cov(d);
    // the needle, silver at its hub; the hub: black, a grey ring, a lit edge; a soft shadow under both
    vec3 c = mix(mix(vec3(0.72, 0.76, 0.82), u_wc.rgb, sstep(4.0, 16.0, h)), mix(vec3(0.035), vec3(0.2), sstep(-17.0, -14.0, h)) + 0.35 * cov(abs(h + 1.4) - 0.7), cov(h - 1.0));
    return vec4(c * a, a + (1.0 - a) * exp(-max(d, 0.0) / 4.0) * 0.4);
}

void main() {
    vec2 p = u_box.xy + v_uv * u_box.zw;
    vec4 acc = vec4(0.0);
    if (u_wc.w > 0.0) acc = needles(p) * u_wc.w * u_t.y;
    if (u_ul.w > 0.01) put(acc, vec3(1.0, 0.72, 0.18), cov(-label(p - u_ul.xy, SP_NODATA, u_ul.z)) * u_ul.w);
    if (u_lp.w > 0.01 && abs(p.y - u_lp.y) < 24.0) {                       // one line: LIMIT 4250 COLD OIL
        float h = u_lp.z, ls = 0.42, pw = 0.76 * h;                        // ls: the label scale, nsk_model.js LBL.lim
        float dk = label(p - u_lp.xy + vec2(2.0 * pw + 0.5 * SP_LIMIT.z * ls + 7.0, 0.0), SP_LIMIT, ls);
        float dc = label(p - u_lp.xy - vec2(2.0 * pw + 0.5 * u_lr.z * ls + 7.0, 0.0), u_lr, ls);
        put(acc, u_c0.rgb, max(max(cov(-num4(p - u_lp.xy, u_lg, h) - 0.22), cov(-dc)), cov(-dk)) * 0.9 * u_lp.w);
    }
    if (u_ms.x > 0.0) {
        vec2 c = p - u_mb.xy - 0.5 * u_mb.zw, q = 0.5 * u_mb.zw - abs(c);      // from the card's middle; from its nearest corner, inwards
        float d = max(-min(q.x, q.y), (u_ms.y - q.x - q.y) * 0.7071), r = u_ms.z;      // its outline: px outside it
        if (max(q.x, q.y) < r) d = max(d, length(vec2(r) - q) - r);
        float in0 = cov(d), t = clamp(c.y / u_mb.w + 0.5, 0.0, 1.0);
        vec4 k = vec4(0.0);
        float halo = 0.62 * exp(-max(d, 0.0) / 9.0) * (1.0 - sstep(18.0, 26.0, d)) * (1.0 - step(652.0, p.y));
        put(k, vec3(0.0), p.y > 651.0 && p.x > u_mk.z && p.x < u_mk.w ? 1.0 : halo);      // (the box's lower half, in the strip)
        put(k, mix(u_mc.rgb, u_mc.rgb * 0.4, t), in0);
        put(k, u_me.rgb, exp(-max(-d, 0.0) / 14.0) * 0.34 * (1.0 - t) * in0);              // the glow under the upper edge
        put(k, u_me.rgb, cov(abs(d + 1.6) - 1.3) * mix(1.0, 0.45, t));                     // the edge
        float z = u_ms.w < 1.5 ? 0.84 : (u_ms.w < 2.5 ? 0.92 : 0.78);                       // the icon's size, of its own units
        vec2 i = (p - vec2(u_mc.w, u_mb.y + 0.5 * u_mb.w + (u_ms.w < 1.5 ? 5.5 : 0.0))) / z;
        float x = abs(i.x), ic = 1e3;
        if (u_ms.w < 1.5) {
            // the triangle's outline, round corners, and its exclamation mark
            ic = abs(max(i.y - 14.0, x * 0.866 - i.y * 0.5 - 14.0) - 1.0) - 2.2;
            ic = min(ic, min(max(x - 2.1, abs(i.y + 1.0) - 7.0), length(i - vec2(0.0, 9.6)) - 2.4));
        } else if (u_ms.w < 2.5) {
            ic = min(abs(length(i) - 21.0) - 1.8, min(max(x - 2.2, abs(i.y - 4.0) - 8.0), length(i + vec2(0.0, 9.5)) - 2.7));
        } else {
            // the car from above, its front up: the body, the two screens; a door swung out where one is open, a line where the tailgate or the bonnet is up
            ic = abs(sdBox(i, vec2(13.0, 28.0), 8.0)) - 1.3;
            ic = min(ic, min(sdBox(i + vec2(0.0, 10.0), vec2(9.0, 1.0), 0.5), sdBox(i - vec2(0.0, 17.0), vec2(8.5, 1.0), 0.5)));
            put(k, vec3(0.62, 0.66, 0.72), cov(ic * z));
            vec4 s = vec4(seg(i, vec2(-14.0, -7.0), vec2(-26.0, 0.0)), seg(i, vec2(14.0, -7.0), vec2(26.0, 0.0)), seg(i, vec2(-14.0, 5.0), vec2(-26.0, 12.0)), seg(i, vec2(14.0, 5.0), vec2(26.0, 12.0)));
            s += (1.0 - u_md) * 1e3;
            ic = min(min(s.x, s.y), min(s.z, s.w)) - 2.2;
            ic = min(ic, min(sdBox(i - vec2(0.0, 33.5), vec2(12.0, 2.2), 1.0) + (1.0 - u_mk.x) * 1e3, sdBox(i + vec2(0.0, 33.5), vec2(12.0, 2.2), 1.0) + (1.0 - u_mk.y) * 1e3));
        }
        put(k, u_me.rgb, cov(ic * z));
        acc = acc * (1.0 - k.a * u_ms.x) + k * u_ms.x;
    }
    finish(acc, 1.0);
}
