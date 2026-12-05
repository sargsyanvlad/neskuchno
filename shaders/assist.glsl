// Neskuchno: the driving assistants (0.9.0; the owner: the cruise control and the lane keeping were not shown, the panel covers BMW's own
// marks). Neskuchno's own drawing: the cruise control's symbol, a small speedometer (an open arc and a needle; green while the cruise control
// holds the speed, grey in standby; the speed limiter's with a stop bar at the needle's tip, white), the speed limit sign (a white disc in a
// red ring) and the lane keeping (a steering wheel between two lane lines, each green or grey, solid or dashed, as the car's own).
// The set speed and the sign's number are text layers. Small and without a loop or a texture read; a 1 px rectangle while none shows.
uniform vec4 u_sa;   // the sign: x, y of its middle, radius, alpha (0: none)
uniform vec4 u_ca;   // the symbol: x, y of its middle, radius, alpha (0: none)
uniform vec4 u_cc;   // the symbol's colour (rgb), 1: the speed limiter's stop bar
uniform vec4 u_la;   // the lane keeping: x, y of its middle, half height, alpha (0: none)
uniform vec4 u_lc;   // the left lane line's colour (rgb), -1: none, 0: solid, 1: dashed
uniform vec4 u_rc;   // the right one's
uniform vec4 u_wc;   // the steering wheel's colour (rgb), alpha (0: none)

void main() {
    vec2 p = u_box.xy + v_uv * u_box.zw;
    vec4 acc = vec4(0.0);
    // the sign: a soft shadow, the red ring, the white disc
    float d = length(p - u_sa.xy) - u_sa.z;
    put(acc, vec3(0.0), exp(-max(d, 0.0) / 5.0) * 0.55 * u_sa.w);
    put(acc, vec3(0.85, 0.08, 0.07), cov(d) * u_sa.w);
    put(acc, vec3(0.96), cov(d + u_sa.z * 0.19) * u_sa.w);
    // the symbol: an arc open at the bottom, a needle up to the right, its hub; the limiter's bar across the needle's tip
    vec2 q = p - u_ca.xy;
    float R = u_ca.z, r = length(q), a = atan(q.x, -q.y);
    float arc = cov(abs(r - R) - 1.1) * step(abs(a), 2.27);
    vec2 nd = vec2(0.643, -0.766), tq = q - nd * R * 0.8;
    float nl = cov(length(q - nd * clamp(dot(q, nd), 0.0, R * 0.78)) - 1.2) + cov(r - R * 0.16);
    float lb = cov(abs(dot(tq, nd)) - 1.3) * cov(abs(dot(tq, vec2(-nd.y, nd.x))) - R * 0.34) * u_cc.w;
    put(acc, u_cc.rgb, clamp(arc + nl + lb, 0.0, 1.0) * u_ca.w);
    // the lane keeping: two lane lines narrowing upwards (dashed where the car's are), the steering wheel between them
    vec2 l = p - u_la.xy;
    float S = u_la.z;
    vec2 m = vec2(abs(l.x), l.y), a0 = vec2(S * 0.95, S), ab = vec2(-S * 0.55, -2.0 * S);
    float h = clamp(dot(m - a0, ab) / dot(ab, ab), 0.0, 1.0);
    vec4 lc = l.x < 0.0 ? u_lc : u_rc;
    float ln = cov(length(m - a0 - ab * h) - 1.5) * step(0.0, lc.w) * mix(1.0, step(fract(h * 3.0 + 0.2), 0.6), lc.w);
    put(acc, lc.rgb, ln * u_la.w);
    vec2 w = l - vec2(0.0, S * 0.15);
    float W = S * 0.42, wr = length(w);
    float wh = cov(abs(wr - W) - 1.3) + (cov(abs(w.y) - 1.2) + cov(abs(w.x) - 1.2) * step(0.0, w.y)) * step(wr, W);
    put(acc, u_wc.rgb, clamp(wh, 0.0, 1.0) * u_wc.w * u_la.w);
    finish(acc, u_t.y);
}
