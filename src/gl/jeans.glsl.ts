/** Everything made of cloth follows one texture of points, written once a frame by the walk. */
export const PLACE = /* glsl */ `
uniform sampler2D uPlace, uFace;
const int ACROSS = 160;
vec4 place(int i) { return texelFetch(uPlace, ivec2(i % ACROSS, i / ACROSS), 0); }
vec3 face(int i) { return texelFetch(uFace, ivec2(i % ACROSS, i / ACROSS), 0).xyz; }
`;

export const JEANS_VERT = /* glsl */ `
in vec4 cloth;
in float down;
in vec2 wear;
out vec3 vPos, vNormal;
out vec4 vCloth;
out vec4 vWear;
${PLACE}
void main() {
  vec4 p = place(gl_VertexID);
  vPos = p.xyz;
  vNormal = face(gl_VertexID);
  vCloth = cloth;
  vWear = vec4(wear, p.w, down);
  gl_Position = projectionMatrix * viewMatrix * vec4(p.xyz, 1.);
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
float aged(vec4 cloth, vec4 wear, vec2 q, float side, out vec2 press) {
  float t = uYears;
  float proud = wear.x, flex = wear.y;
  float w = .02 + .27 * t;
  w += t * (.42 * proud * proud + .20 * flex * flex + .06 * flex);
  press = vec2(0);
  if (side > .5 && wear.w < .32 && cloth.x < 30.) {
    const float e = .0012;
    float h = carried(q), hx = carried(q + vec2(e, 0)), hy = carried(q + vec2(0, e));
    press = vec2(h - hx, h - hy) / e;
    float rim = clamp(length(press) * .62, 0., 1.);
    float grown = smoothstep(.12, .55, t);
    w += grown * (rim * .42 + h * 14.);
    press *= .25 + .75 * grown;
  }
  return w;
}
// where this visitor has rubbed
float rubbed(vec4 cloth, vec4 wear, vec2 q, float side) {
  float round = (cloth.x + 8.) / 76.;
  float a = texture(uBody, vec2((clamp(round, .004, .996) + side) * .5, clamp(wear.w / 1.0, 0., 1.))).r;
  vec2 k = q - uKnee;
  vec2 c = k / CLOSE_SIZE + .5;
  if (side > .5 && cloth.x < 30. && all(greaterThan(c, vec2(0))) && all(lessThan(c, vec2(1)))) a = max(a, texture(uClose, vec2(c.x, 1. - c.y)).r);
  return a;
}
`;

export const JEANS_FRAG = /* glsl */ `
in vec3 vPos, vNormal;
in vec4 vCloth, vWear;
out vec4 outColor;
uniform sampler2D uWords;
uniform float uDim, uWoven;

void main() {
  float side = vCloth.w, hand = side * 2. - 1.;
  float middle = vCloth.x < 30. ? 15. : 45.;
  vec2 q = vec2((vCloth.x - middle) * vCloth.z * hand, -vWear.w);
  vec3 V = normalize(cameraPosition - vPos);
  bool out_ = gl_FrontFacing;
  vec3 N = normalize(vNormal) * (out_ ? 1. : -1.);
  vec2 press;
  float w = aged(vCloth, vWear, q, side, press);
  float marks = rubbed(vCloth, vWear, q, side);
  w += marks * .95;
  vec2 m = (floor((q - uKnee) / PITCH) + .5) * PITCH / WORDS + .5;
  float words = side > .5 && vCloth.x < 30. && out_ && all(greaterThan(m, vec2(0))) && all(lessThan(m, vec2(1))) ? texture(uWords, m).r * uWoven : 0.;
  float px = length(fwidth(q / PITCH));
  words = mix(step(.5, words), words, smoothstep(.4, 1., px));
  Cloth c = denim(q, out_ ? w : .35, out_ ? words : 1.);
  if (!out_) c.color = mix(c.color, indigo(.3), .22) * .8;

  // the weave tilts the surface: find which way the threads run here
  vec3 dx = dFdx(vPos), dy = dFdy(vPos);
  vec2 qx = dFdx(q), qy = dFdy(q);
  float det = qx.x * qy.y - qx.y * qy.x;
  vec3 T = normalize((dx * qy.y - dy * qx.y) * sign(det) + 1e-9), B = normalize((dy * qx.x - dx * qy.x) * sign(det) + 1e-9);
  vec2 tilt = c.tilt + (out_ ? press * 1.6 : vec2(0));
  if (abs(vCloth.x - 30.) > .4) N = normalize(N + T * tilt.x + B * tilt.y);

  outColor = vec4(develop(cotton(vPos, N, V, c.color, c.fuzz, vWear.z * (out_ ? 1. : .34)) * uDim), 1.);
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
