import { LEDGE } from './ledge.glsl';

/** What a visitor and a pocket leave on the cloth. */
export const WEAR = /* glsl */ `
uniform sampler2D uClose, uBody;
uniform float uYears;
uniform vec2 uKnee;
const float CLOSE_SIZE = .1, WORDS = .1;

float box(vec2 p, vec2 b, float r) { vec2 d = abs(p) - b + r; return length(max(d, 0.)) + min(max(d.x, d.y), 0.) - r; }
// distance to the outline of what lies in the pocket: x a phone, y a door key, z a coin. Metres
// from the top of the front
vec3 carried(vec2 q) {
  vec2 a = q - vec2(-.012, -.182);
  a = mat2(.993, .118, -.118, .993) * a;
  float phone = box(a, vec2(.0355, .0725), .0085);
  // a key: round bow with a hole in it, a stem, and three teeth of different length on one side
  vec2 k = mat2(.90, -.436, .436, .90) * (q - vec2(.061, -.208));
  float bow = length(k - vec2(0, .021));
  float key = max(bow - .0112, .0040 - length(k - vec2(0, .0245)));
  key = min(key, box(k + vec2(0, .0090), vec2(.0026, .0215), .001));
  key = min(key, box(k - vec2(.0042, -.0275), vec2(.0036, .0017), .0004));
  key = min(key, box(k - vec2(.0034, -.0228), vec2(.0028, .0013), .0004));
  key = min(key, box(k - vec2(.0039, -.0186), vec2(.0033, .0011), .0004));
  return vec3(phone, key, length(q - vec2(.054, -.138)) - .0116);
}
// how far it stands out under the cloth: denim is thick, it rounds off every edge
float bulge(vec2 q) {
  vec3 d = carried(q);
  return max(max(smoothstep(.0030, -.0030, d.x) * .0052, smoothstep(.0022, -.0016, d.y) * .0026), smoothstep(.0030, -.0020, d.z) * .0010);
}
`;

/** Matt, hairy, slightly see-through at the edges: how cotton takes light. */
export const COTTON = /* glsl */ `
uniform vec2 uLedge;
uniform vec3 uSat;
// cloth that lies on stone gets no sky from below, and least of all along the line where they touch
float rests(vec3 pos) {
  if (uLedge.x * uSat.y <= 0.) return 1.;
  float over = max(pos.y - ${LEDGE.high.toFixed(4)}, 0.), before = max(pos.x - ${LEDGE.front.toFixed(4)}, 0.);
  return 1. - uSat.y * (.40 * exp(-length(vec2(over, before)) * 16.) + .45 * exp(-length(vec2(over, before)) * 70.));
}
vec3 cotton(vec3 pos, vec3 N, vec3 V, vec3 color, float fuzz, float open) {
  float nl = dot(N, uSun);
  float direct = max((nl + .06) / 1.06, 0.);
  if (direct > 0.) direct *= shaded(pos, N) * leaves(pos);
  float up = .5 + .5 * N.y;
  vec3 around = uSky * (.35 + .65 * up) + uBounce * (.55 * max(0., -N.x) + .35 * (1. - up));
  // and the last hand's breadth above the slabs stands in its own shade
  float touch = rests(pos) * mix(.50, 1., smoothstep(-.005, .075, pos.y));
  around *= open * open * touch;
  direct *= mix(1., touch, .5);
  // sun on the slabs in front comes back up from below: the side away from the sky is never black
  around += uSunColor * vec3(.120, .117, .112) * max(0., dot(N, vec3(.50, -.42, .76))) * (.25 + .75 * open) * smoothstep(1.6, .1, pos.y);
  if (uNight > 0.) {
    // at night the cloth keeps its blue; warm is only the side that is turned to the lit window
    vec3 L = vec3(-1.15, 1.2, uWindow) - pos;
    float d2 = dot(L, L);
    around += vec3(1.5, .74, .25) * uNight * max(dot(N, L) / sqrt(d2) + .12, 0.) / (.35 + d2) * 1.5;
  }
  float rim = pow(1. - clamp(dot(N, V), 0., 1.), 3.5) * fuzz;
  vec3 hair = (color * .6 + vec3(.035, .045, .07)) * rim;
  // starch: stiff new cloth has a dull sheen along the top of every fold
  float sheen = pow(max(dot(N, normalize(uSun + V)), 0.), 14.) * fuzz * .034;
  return color * (uSunColor * direct + around) + hair * (uSunColor * direct * 1.2 + around * .9) + vec3(.42, .64, 1.) * sheen * uSunColor * direct;
}
`;
