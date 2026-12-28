// Neskuchno: the next turn of a route (0.9.10). The owner, Dec 8 2026: BMW's CarPlay turn box does not show over the panel, and a window
// onto it would show one look's layout through another's; so each look draws the turn itself, in its widget (shared/nsk_route.js reads the
// car's guidance). Neskuchno's own drawing: a turn (a stem, a bend, an arm at the turn's angle, its head), a U-turn, a roundabout (the ring,
// the way round it lit, the exit), a fork or a lane to keep (the road not taken dim), the destination's flag (checkered; plain for a stop on
// the way), the "follow the route" dot; under the distance a bar that empties over the last kilometre. White on a soft shadow, the bar in
// the look's accent. Small: no loop, no texture read; a 1 px rectangle while no route card shows. 0.17.3: HORIZON's trip card (no route) in
// the same places: a road for the arrow (kind 7; 0.17.2's range card's fuel pump went with the range, BMW's strip shows it), no bar.
// 0.23.0: the current consumption's bar in the widget of every look but M (whose is the horizon layer's), as the look's own bars are: a dim
// track, the consumption now, a mark at the average.
uniform vec4 u_ra;   // the arrow: x, y of its middle, half its height (px), alpha (0: none)
uniform vec4 u_rk;   // kind (1 turn, 2 U-turn, 3 roundabout, 4 fork, 5 flag, 6 dot, 7 a road), angle (rad, clockwise from straight on: a turn's, a
                     // roundabout's exit), the other angle (a fork: the road not taken; a flag: 1 checkered), the traffic side (+1 right, -1 left)
uniform vec4 u_rc;   // the arrow's colour (rgb), the dim parts' alpha
uniform vec4 u_rh;   // the bar's colour (rgb), its alpha
uniform vec4 u_rb;   // the bar: left x, y of its middle, width (0: none), how full 0..1
uniform vec4 u_ua;   // the consumption's bar: left x, y of its middle, width (0: none), how full 0..1 (-1: no value)
uniform vec4 u_ub;   // its colour (rgb), the average's place on it 0..1 (-1: none)
uniform vec4 u_uc;   // half its height, the length of its pieces (0: one piece), their lean, the lit share of that length

float seg(vec2 p, vec2 a, vec2 b) { vec2 pa = p - a, ba = b - a; return length(pa - ba * clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0)); }
// a head with its tip at t, pointing along d: 0.42 long, 0.36 to each side of its base
float head(vec2 p, vec2 t, vec2 d) { vec2 q = p - t; float u = -dot(q, d); return max((abs(q.x * d.y - q.y * d.x) * 0.42 - u * 0.36) / 0.553, u - 0.42); }
vec2 dir(float a) { return vec2(sin(a), cos(a)); }

void main() {
    vec2 p = at(u_box.xy + v_uv * u_box.zw);
    vec4 acc = vec4(0.0);
    float S = max(u_ra.z, 1.0), k = u_rk.x, T = 0.12, b = 1e4, dm = 1e4;
    vec2 q = vec2(p.x - u_ra.x, u_ra.y - p.y) / S, d = dir(u_rk.y), J = vec2(0.0, -0.1);       // the arrow's own units, y up
    if (k < 1.5) {                                        // a turn: centred on what it covers
        q.x += 0.38 * d.x;
        b = min(seg(q, vec2(0.0, -0.9), vec2(0.0)), seg(q, vec2(0.0), d * 0.42)) - T;
        b = min(b, head(q, d * 0.88, d));
    } else if (k < 2.5) {                                 // a U-turn: up, over the top, down (drawn left; mirrored for a right one)
        q.x *= -sign(u_rk.y);
        float top = mix(1e4, abs(length(q - vec2(0.0, 0.2)) - 0.35), step(0.2, q.y));
        b = min(min(seg(q, vec2(0.35, -0.85), vec2(0.35, 0.2)), seg(q, vec2(-0.35, 0.2), vec2(-0.35, -0.12))), top) - T;
        b = min(b, head(q, vec2(-0.35, -0.62), vec2(0.0, -1.0)));
    } else if (k < 3.5) {                                 // a roundabout: the ring dim, the way round it from the entry to the exit lit
        vec2 c = q - vec2(0.0, 0.08);
        float ring = abs(length(c) - 0.42), be = atan(c.x, c.y);
        dm = ring - 0.06;
        b = min(seg(q, vec2(0.0, -0.95), vec2(0.0, -0.34)), seg(c, d * 0.42, d * 0.68)) - 0.11;
        b = min(min(b, mix(1e4, ring - 0.11, step(0.0, u_rk.w * (be - u_rk.y)))), head(c / 0.7, d * 1.36, d) * 0.7);   // a smaller head
    } else if (k < 4.5) {                                 // a fork or a lane to keep: the road taken lit, the other dim
        q.x += 0.25 * d.x;
        b = min(seg(q, vec2(0.0, -0.9), J), seg(q, J, J + d * 0.36)) - T;
        b = min(b, head(q, J + d * 0.82, d));
        dm = seg(q, J, J + dir(u_rk.z) * 0.75) - T;
    } else if (k < 5.5) {                                 // the destination: a flag on its pole, checkered (a stop on the way: plain)
        float cl = sdBox(q - vec2(0.12, 0.55), vec2(0.44, 0.3), 0.04);
        float ch = mod(floor(q.x * 5.0 + 10.0) + floor(q.y * 5.0 + 10.0), 2.0) * step(0.5, u_rk.z);
        b = min(seg(q, vec2(-0.32, -0.9), vec2(-0.32, 0.85)) - 0.08, mix(cl, 1e4, ch));
        dm = cl;
    } else if (k < 6.5) {                                 // follow the route: a dot in a ring
        b = length(q) - 0.26;
        dm = abs(length(q) - 0.6) - 0.06;
    } else if (k < 7.5) {                                 // 0.17.3, HORIZON's trip card: a road running away, its edges and its middle line dashed
        b = min(seg(vec2(abs(q.x), q.y), vec2(0.62, -0.9), vec2(0.16, 0.85)) - 0.09,
            max(abs(q.x) - 0.07 + 0.03 * q.y, abs(fract(q.y * 1.6 + 0.25) - 0.5) - 0.22) * step(abs(q.y), 0.85) + 1e4 * step(0.85, abs(q.y)));
    }
    float sh = min(b, dm) * S;
    put(acc, vec3(0.0), exp(-max(sh, 0.0) / 6.0) * 0.45 * step(0.5, k) * u_ra.w);
    put(acc, u_rc.rgb, cov(dm * S) * (1.0 - cov((b - 0.06) * S)) * u_rc.w * u_ra.w);      // the dim parts, cut round the lit ones
    put(acc, u_rc.rgb, cov(b * S) * u_ra.w);
    // the bar: its track, and the part still to go in the accent
    vec2 bq = p - u_rb.xy;
    float on = step(1.0, u_rb.z), tr = sdBox(bq - vec2(0.5 * u_rb.z, 0.0), vec2(0.5 * u_rb.z, 1.5), 1.5);
    put(acc, vec3(1.0), cov(tr) * 0.16 * on);
    put(acc, u_rh.rgb, cov(tr) * step(bq.x, u_rb.z * u_rb.w) * u_rh.w * on);
    // the consumption's: its track, lit up to the value, in pieces where the look's bars are; the average's mark across it
    vec2 e = p - u_ua.xy;
    float w = u_ua.z, bar = cov(sdBox(e - vec2(0.5 * w, 0.0), vec2(0.5 * w, u_uc.x), 1.0)) * mix(1.0, step(fract((e.x + e.y * u_uc.z) / max(u_uc.y, 1.0)), u_uc.w), step(1.0, u_uc.y));
    vec4 c = vec4(0.0);
    put(c, vec3(1.0), bar * 0.18);
    put(c, u_ub.rgb, bar * step(e.x, w * u_ua.w) * step(0.0, u_ua.w));
    put(c, vec3(1.0), cov(abs(e.x - w * u_ub.w) - 1.2) * cov(abs(e.y) - u_uc.x - 5.0) * step(0.0, u_ub.w));
    acc = mix(acc, c + acc * (1.0 - c.a), step(1.0, w));
    finish(acc, u_t.y);
}
