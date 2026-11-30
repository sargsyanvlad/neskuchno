// ---------------------------------------------------------------------------------------------------------------
// glyph atlas (R8 signed distance field, 1024x1024, built by tools/bake_atlas.py): 20 glyph cells of 160x200 texels
// (5 per row: 0-9 P R N D M S E -) and fixed label strips (SP_* rectangles are #defined by tools/pack_shaders.js).
uniform sampler2D u_font;
const vec2 ATLAS = vec2(1024.0);
vec4 gcell(float i) { return vec4(mod(i, 5.0) * 160.0, floor(i / 5.0) * 200.0, 160.0, 200.0); }
// signed distance in screen px (+ inside, -64 outside the rectangle) of atlas rectangle c drawn centred on p = 0,
// s = screen px per texel, spread = the SDF range in texels (14 glyphs, 5 labels)
float sdfAt(vec2 p, vec4 c, float s, float spread) {
    vec2 q = p / s;
    vec2 h = c.zw * 0.5;
    if (abs(q.x) > h.x || abs(q.y) > h.y) return -64.0;
    return (texture2D(u_font, (c.xy + h + q) / ATLAS).r - 0.5) * 2.0 * spread * s;
}
float digit(vec2 p, float g, float s) { return g < 0.0 ? -64.0 : sdfAt(p, gcell(g), s, 14.0); }
// up to three glyphs of one readout: g = glyph indices (-1 none), o = x offsets in px from the readout's centre
float num3(vec2 p, vec3 g, vec3 o, float s) {
    return max(max(digit(p - vec2(o.x, 0.0), g.x, s), digit(p - vec2(o.y, 0.0), g.y, s)), digit(p - vec2(o.z, 0.0), g.z, s));
}
float label(vec2 p, vec4 c, float s) { return sdfAt(p, c, s, 5.0); }
