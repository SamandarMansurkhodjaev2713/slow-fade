/** Where the stone lies, metres: out from the wall, up from the slabs, along the street from the last number. */
export const LEDGE = {
  wall: -1.15,
  front: -0.632,
  high: 0.3565,
  from: -0.62,
  to: 1.5,
  joint: 0.47,
} as const;

const n = (v: number): string => v.toFixed(4);
/** What the wall and the slabs know about it: its shade, and the sky it takes from the corner. */
export const LEDGE_SHADE = /* glsl */ `
uniform vec2 uLedge; // whether it is there, and where along the street
const vec3 LEDGE_A = vec3(${n(LEDGE.wall)}, 0., ${n(LEDGE.from)}), LEDGE_B = vec3(${n(LEDGE.front)}, ${n(LEDGE.high)}, ${n(LEDGE.to)});
// x how much sun gets past it, y how much sky
vec2 ledge(vec3 p) {
  if (uLedge.x < .5) return vec2(1);
  p.z -= uLedge.y;
  vec3 a = (LEDGE_A - p) / uSun, b = (LEDGE_B - p) / uSun, lo = min(a, b), hi = max(a, b);
  float in_ = max(max(lo.x, lo.y), max(lo.z, 0.)), out_ = min(hi.x, min(hi.y, hi.z));
  float beside = max(max(LEDGE_A.z - p.z, p.z - LEDGE_B.z), 0.);
  float off = length(vec2(beside, p.y < .01 ? max(p.x - LEDGE_B.x, 0.) : max(p.y - LEDGE_B.y, 0.)));
  return vec2(1. - smoothstep(.0, .015, out_ - in_), 1. - .62 * exp(-off * 13.));
}
`;

export const LEDGE_VERT = /* glsl */ `
in vec3 normal;
uniform vec2 uLedge;
out vec3 vPos, vNormal, vOwn;
void main() {
  vOwn = position;
  vPos = position + vec3(0., 0., uLedge.y);
  vNormal = normal;
  gl_Position = projectionMatrix * viewMatrix * vec4(vPos, 1.);
}
`;

export const LEDGE_FRAG = /* glsl */ `
in vec3 vPos, vNormal, vOwn;
out vec4 outColor;
uniform vec3 uSat; // where somebody sits: across the street, how heavily, along it
uniform float uTurn;
uniform vec4 uFeet2;
uniform float uDim, uBlur;
void main() {
  vec3 N = normalize(vNormal), V = normalize(cameraPosition - vPos);
  float top = smoothstep(.35, .9, N.y), front = smoothstep(.5, .95, N.x), arris = (1. - top) * (1. - front) * step(.02, N.x) * step(.02, N.y);
  vec2 q = top > .5 ? vOwn.xz : abs(N.z) > .7 ? vOwn.xy + 3.1 : vec2(vOwn.y, vOwn.z);
  float soft = uBlur * .6;
  vec4 big = texture(uNoise, q * .37, soft), mid = texture(uNoise, q * 1.7 + .3, soft), grit = texture(uNoise, q * 6.1, soft), sand = texture(uNoise, q * 17., soft);
  float near = exp(-length(cameraPosition - vPos) * .30);
  // two stones out of one quarry are still two colours
  float second = step(${n(LEDGE.joint)}, vOwn.z);
  vec3 color = mix(vec3(.47, .445, .395), vec3(.435, .425, .395), second) * (.80 + .28 * big.g + .20 * (mid.r - .5));
  // shells and small holes, the way limestone has them
  float hole = smoothstep(.70, .78, grit.g * .75 + mid.b * .30);
  color *= 1. - .42 * hole;
  color = mix(color, vec3(.60, .58, .53), .5 * smoothstep(.70, .80, grit.b * .8 + sand.r * .2));
  color *= 1. + (sand.g - .5) * .26 * near;
  // the mason's chisel: slanting strokes on the front, long gone from the top
  float stroke = sin((vOwn.z + vOwn.y * .34 + (mid.g - .5) * .012) * 430. + mid.r * 5.);
  N.z += stroke * .10 * front * smoothstep(.25, .55, big.b) * exp(-soft * 2.) * near;
  N += vec3((grit.x - .5) * .22 * top, (grit.y - .5) * .22 * front, (grit.z - .5) * .24) + (sand.xyz - .5) * .22 * near;
  N = normalize(N);
  // hands, trousers and rain have polished the edge and the place next to it
  float seat = arris + top * smoothstep(.30, .0, ${n(LEDGE.front)} - vOwn.x);
  color = mix(color, color * vec3(1.13, 1.12, 1.09), clamp(seat, 0., 1.) * .8);
  // the joint, black drips under it, moss and splashes at the foot
  float gap = abs(vOwn.z - ${n(LEDGE.joint)} + (mid.r - .5) * .004);
  float joint = smoothstep(.0045, .0015, gap);
  color *= 1. - .82 * joint;
  float drip = smoothstep(.56, .74, texture(uNoise, vec2(vOwn.z * 1.3, vOwn.y * .12) + .2, soft).g) * front;
  color *= 1. - .34 * drip * smoothstep(.02, .3, vOwn.y);
  float foot = smoothstep(.16, .0, vOwn.y + (mid.b - .5) * .16);
  color = mix(color * (1. - .45 * foot), vec3(.13, .15, .075) * (.7 + .7 * grit.r), foot * smoothstep(.45, .62, big.a) * .55 * (1. - top));
  color *= 1. - .40 * smoothstep(.09, .0, vOwn.x - ${n(LEDGE.wall)}) * top;
  float direct = max(dot(N, uSun), 0.);
  if (direct > 0.) direct *= shaded(vPos, normalize(vNormal)) * leaves(vPos);
  // under the thighs there is no sky, and in front of the stone hang two legs
  vec2 d = vPos.xz - uSat.xz, turn_ = vec2(cos(uTurn), sin(uTurn));
  d = abs(vec2(d.x * turn_.x - d.y * turn_.y, d.x * turn_.y + d.y * turn_.x));
  float from = length(max(d - vec2(.15, .12), 0.));
  // a dark line where cloth meets stone, and a wide soft shade round it
  float open = 1. - uSat.y * mix(.7, 1., top) * (.50 * exp(-from * 9.) + .42 * exp(-from * 55.));
  d = vPos.xz - uFeet2.xy;
  open *= 1. - .25 * exp(-dot(d, d) * 14.) * front;
  open *= .60 + .40 * smoothstep(0., .22, vOwn.y);
  vec3 lit = uSunColor * direct + (uSky * (.55 + .45 * N.y) + uBounce * .45 * max(0., .5 - N.y * .4)) * open;
  lit += uSunColor * vec3(.10, .098, .092) * front * open * smoothstep(.5, .0, vOwn.y);
  float shine = pow(max(dot(N, normalize(uSun + V)), 0.), 24.) * clamp(seat, 0., 1.) * .10 * direct;
  outColor = vec4(develop((color * lit + uSunColor * shine) * uDim), 1.);
}
`;
