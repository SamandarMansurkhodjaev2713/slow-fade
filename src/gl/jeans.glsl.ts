/** The pair follows one texture of points, written once a frame by the walk. */
export const PAIR_VERT = /* glsl */ `
uniform sampler2D uPlace;
uniform vec3 uStand;
const int ACROSS = 160;
void main() {
  vec3 p = texelFetch(uPlace, ivec2(gl_VertexID % ACROSS, gl_VertexID / ACROSS), 0).xyz + uStand;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
}
`;

export const SHADOW_FRAG = /* glsl */ `
precision highp float;
out vec4 c;
void main() { c = vec4(1); }
`;

/** What years do to a place on the cloth, from what the simulation measured there. */
export const WEAR = /* glsl */ `
uniform sampler2D uClose, uBody;
uniform float uYears;
uniform vec2 uKnee;
const float CLOSE_SIZE = .1, WORDS = .1;

float box(vec2 p, vec2 b, float r) { vec2 d = abs(p) - b + r; return length(max(d, 0.)) + min(max(d.x, d.y), 0.) - r; }
// height of what lies in the pocket, in metres: a phone, a key, a coin. Column 15 is the middle of the front
float carried(vec2 q) {
  vec2 a = q - vec2(-.012, -.185);
  a = mat2(.985, .17, -.17, .985) * a;
  float d = box(a, vec2(.0355, .073), .009);
  float h = smoothstep(.0045, -.0035, d) * .0050;
  vec2 k = mat2(.80, -.6, .6, .80) * (q - vec2(.064, -.205));
  float key = min(length(k - vec2(0, .021)) - .0125, box(k + vec2(0, .010), vec2(.0036, .024), .002));
  h = max(h, smoothstep(.003, -.002, key) * .0024);
  h = max(h, smoothstep(.003, -.002, length(q - vec2(.052, -.140)) - .0122) * .0020);
  return h;
}
`;

/** Matt, hairy, slightly see-through at the edges: how cotton takes light. */
export const COTTON = /* glsl */ `
vec3 cotton(vec3 pos, vec3 N, vec3 V, vec3 color, float fuzz, float open) {
  float nl = dot(N, uSun);
  float direct = max((nl + .12) / 1.12, 0.);
  if (direct > 0.) direct *= shaded(pos, N) * leaves(pos);
  float up = .5 + .5 * N.y;
  vec3 around = uSky * (.35 + .65 * up) + uBounce * (.55 * max(0., -N.x) + .35 * (1. - up));
  around *= open * open;
  float rim = pow(1. - clamp(dot(N, V), 0., 1.), 3.5) * fuzz;
  vec3 hair = (color * .6 + vec3(.035, .045, .07)) * rim;
  return color * (uSunColor * direct + around) + hair * (uSunColor * direct * 1.2 + around * .9);
}
`;
