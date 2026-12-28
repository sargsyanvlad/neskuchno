// Neskuchno: shared GLSL ES 1.00 library for cluster-render effect layers (inlined into every layer's shader by
// tools/pack_shaders.js). Every layer is a rectangle on the 1920x720 panel; v_uv is 0..1 across it, (0,0) top-left.
// Output is straight alpha; inside a layer pieces are composited premultiplied in `acc` (see put / finish).
//
// Uniform contract (names are the same in every layer that declares them; the engine sends only what a shader has):
//   u_box  vec4  this layer's rectangle: x, y, w, h (px on the panel)   (set once, and when the rect changes)
//   u_t    vec4  x how far the look makes room for BMW's messages 0..1 (0.23.1; 0.23.2: at()), y reveal 0..1 (start-up), z brightness 0..1, w shown 0..1 (0 while the layers give
//                way to a pop-up of BMW's own)
//   u_a    float alive 0..1: the deadman, animated by the renderer itself and multiplied into every alpha
precision highp float;
varying vec2 v_uv;
uniform vec4 u_box;
uniform vec4 u_t;
uniform float u_a;

const float PI = 3.14159265;
const float TAU = 6.28318531;

float cov(float d) { return clamp(0.5 - d, 0.0, 1.0); }               // AA coverage from a distance in px (negative inside)
float sstep(float a, float b, float x) { return clamp((x - a) / (b - a), 0.0, 1.0); }
float sdBox(vec2 p, vec2 b, float r) { vec2 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
// composite colour c with coverage k over the premultiplied accumulator
void put(inout vec4 a, vec3 c, float k) { k = clamp(k, 0.0, 1.0); a = vec4(mix(a.rgb, c, k), a.a + k - a.a * k); }
// 0.23.1 (shared/visible.js, held to it by test/model.test.js): what stays of a layer where BMW's cluster has its lamps (AUTO H and PARK top right,
// the lane departure's top left, the brake's and the steering's under them), the panel being drawn over them: nothing outside the factory dials'
// outline (a parabola, 882 px either side of the middle at y 355), from 765 px off the middle, y 112..420
float lamps(vec2 p) {
    float x = abs(p.x - 960.0), y = p.y - 355.0;
    return clamp(1.0 - 0.25 * min(min(x - 765.0, x - 882.0 + 0.0033 * y * y), min(y + 243.0, 65.0 - y)), 0.0, 1.0);
}
// 0.23.2 (the owner: "if the looks are cut off for BMW's lamps and messages, that is bad"): the place of a pixel of the panel in the look's own
// drawing. While BMW has a message to show (Check Control: x 690..1280 from y 588 down) the whole look makes room for it: 0.88 of its size
// about (960, 100), so it ends at y 586, whole; the model puts the layers' rectangles and the text layers at the same places (nsk_model.js ROOM)
vec2 at(vec2 p) { vec2 o = vec2(960.0, 100.0); return o + (p - o) * (1.0 + 0.13636 * u_t.x); }
// straight-alpha output: brightness on the colour, the deadman and the start-up reveal on the alpha
void finish(vec4 a, float shown) {
    gl_FragColor = vec4(a.rgb / max(a.a, 0.0001) * u_t.z, a.a * u_a * shown * u_t.w);
}
