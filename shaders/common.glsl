// Neskuchno: shared GLSL ES 1.00 library for cluster-render effect layers (inlined into every layer's shader by
// tools/pack_shaders.js). Every layer is a rectangle on the 1920x720 panel; v_uv is 0..1 across it, (0,0) top-left.
// Output is straight alpha; inside a layer pieces are composited premultiplied in `acc` (see put / finish).
//
// Uniform contract (names are the same in every layer that declares them; the engine sends only what a shader has):
//   u_box  vec4  this layer's rectangle: x, y, w, h (px on the panel)   (set once, and when the rect changes)
//   u_t    vec4  x -, y reveal 0..1 (start-up), z brightness 0..1, w fade 0..1 (a mode change that swaps geometry dissolves the layer)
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
void put(inout vec4 a, vec3 c, float k) { k = clamp(k, 0.0, 1.0); a.rgb = a.rgb * (1.0 - k) + c * k; a.a = a.a + k * (1.0 - a.a); }
// straight-alpha output: brightness on the colour, the deadman and the start-up reveal on the alpha
void finish(vec4 a, float shown) { gl_FragColor = vec4(a.rgb / max(a.a, 0.0001) * u_t.z, a.a * u_a * shown * u_t.w); }
