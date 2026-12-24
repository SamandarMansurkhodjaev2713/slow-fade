/** The workbench: a sheet of denim under the lens, worn through and darned. Metres. */
export const BENCH_VERT = /* glsl */ `
out vec3 vPos;
void main() {
  vPos = vec3(position.xy, 0.);
  gl_Position = projectionMatrix * viewMatrix * vec4(vPos, 1.);
}
`;

export const BENCH_FRAG = /* glsl */ `
in vec3 vPos;
out vec4 outColor;
uniform float uDim, uHole, uQuiet, uWorn, uOver;
uniform sampler2D uDarn;

void main() {
  vec2 q = vPos.xy;
  vec3 V = normalize(cameraPosition - vPos);
  vec3 color;
  vec2 tilt;
  float fuzz = .5, open = 1.;
  float w = max(uWorn * (.72 + .56 * grain(q * 19.).b), .02 + texture(uClose, vec2(q.x, -q.y) / CLOSE_SIZE + .5).r * .95);
  Cloth c = denim(q, w, 0.);
  color = c.color; tilt = c.tilt;
  float close_ = 1. - smoothstep(.004, .016, length(fwidth(q / PITCH)));
  if (close_ > 0.) {
    // this near a thread is no longer a thread but a bundle of hairs, each with its own light and shade
    float up = weave(q / PITCH, 0.).y;
    vec2 t = q / PITCH;
    vec2 run = up > .5 ? vec2(t.x + .05 * sin(t.y * 2.3), t.y) : vec2(t.y + .05 * sin(t.x * 2.1), t.x);
    vec4 a = grain(vec2(run.x * .31, run.y * .019)), b = grain(vec2(run.x * .87 + run.y * .02, run.y * .031));
    float hair = (a.r - .5) * 1.5 + (b.g - .5) * 1.2;
    color *= 1. + hair * close_;
    tilt += (up > .5 ? vec2(1, 0) : vec2(0, 1)) * (a.b - .5 + (b.r - .5) * .8) * 1.3 * close_;
  }
  if (uHole > 0.) {
    // weft hangs on longer than warp, so a hole is first a ladder of white threads
    vec2 h = q / vec2(.017, .0125);
    float ragged = (grain(q * 19.).r - .5) * .55 + (grain(vec2(q.x / PITCH.x * .137, q.y * 8.)).g - .5) * .35;
    float in_ = smoothstep(1.04, .96, length(h) + ragged * .6) * uHole;
    float rim = smoothstep(1.55, .9, length(h) + ragged * .5) * uHole;
    color = mix(color, color * 1.6 + vec3(.10, .12, .15), rim * .55);
    if (in_ > 0.) {
      float row = q.y / PITCH.y, id = floor(row);
      float torn = grain(vec2(id * .083, .4)).r;
      float sag = (grain(vec2(q.x * 7., id * .13)).b - .5) * 1.5;
      float u = fract(row + sag) * 2. - 1.;
      float span_ = step(.52, torn) + step(torn, .52) * step(.45 + torn * .8, abs(h.x));
      float strand = sqrt(max(0., 1. - u * u * 1.7)) * min(1., span_) * step(.40, grain(vec2(id * .137, .8)).g);
      vec3 inside = vec3(.0035, .005, .010) + vec3(.60, .61, .60) * strand * (.55 + .5 * grain(vec2(q.x * 60., row * .2)).r);
      color = mix(color, inside, in_);
      tilt = mix(tilt, vec2(0., -u * .7) * strand, in_);
      open *= mix(1., .55 + .45 * strand, in_);
    }
    // darning: the visitor's own rows of red thread
    vec4 darn = texture(uDarn, q / vec2(.05, .0366) + .5);
    float lift = darn.a;
    color = mix(color, vec3(.29, .017, .014) * (.30 + 1.15 * darn.r) * (.62 + .76 * grain(q * vec2(260., 900.)).r), smoothstep(.35, .6, lift));
    open *= 1. - .35 * (1. - smoothstep(.35, .6, lift)) * smoothstep(.02, .3, lift);
  }
  vec3 N = normalize(vec3(tilt, 1.));
  vec3 lit = cotton(vPos, N, V, color, fuzz, sqrt(open)) * (.35 + .65 * open);
  // the pair is seen through the same lens
  if (uWorn > 0.) lit *= 1. + 1.35 * exp(-luma(lit) * 24.);
  outColor = vec4(develop(lit * uDim * uQuiet), 1.) * uOver;
}
`;

/** One thread, two hundred and some fibres, cut across so that you can see how deep the dye went. */
export const YARN_VERT = /* glsl */ `
in vec4 fibre; // distance from the middle, angle, thickness, chance
uniform vec3 uYarn; // twist, sway, loosened end
uniform mat4 uYarnAt;
out vec3 vPos, vNormal;
out vec4 vFibre;
out float vAlong;
out vec3 vEnd; // where on the cut end, and whether it is the end
const float LONG = 9.;
void main() {
  // position: x round the fibre, y along it from the cut, z 1 for the cap over the cut
  float s = position.y;
  float loose = exp(-max(s, 0.) * LONG * 1.6) * uYarn.z;
  float r = fibre.x * (1. + loose * (.10 + .55 * fibre.w * fibre.x)) + step(.97, fibre.w) * .05 * sin(s * 31. + fibre.y * 5.);
  float angle = fibre.y + s * LONG * uYarn.x + sin(s * 7. + fibre.w * 6.28) * .05;
  float thick = fibre.z * position.z;
  float round = position.x * 6.28318;
  // cotton is a collapsed tube, not a round one
  vec2 ring = vec2(cos(round), sin(round) * (.62 + .3 * fibre.w));
  vEnd = vec3(cos(round), sin(round), 1.) * position.z;
  vEnd.z = s <= 0. ? 1. : 0.;
  float turn = fibre.w * 6.28 + max(s, 0.) * 26.;
  ring = mat2(cos(turn), sin(turn), -sin(turn), cos(turn)) * ring;
  float start = (fibre.w - .5) * .16 * (.4 + fibre.x);
  vec3 p = vec3(cos(angle) * r + ring.x * thick, sin(angle) * r + ring.y * thick, start - s * LONG);
  p.xy += vec2(sin(s * 2.2 + uYarn.y), cos(s * 1.7 + uYarn.y * .7)) * s * s * .9;
  vec3 n = position.z > .5 && position.y > 0. ? vec3(ring, 0.) : normalize(vec3(ring * position.z * 1.1, 1.05 - position.z * .75));
  vec4 w = uYarnAt * vec4(p, 1.);
  vPos = w.xyz;
  vNormal = normalize(mat3(uYarnAt) * n);
  vFibre = fibre;
  vAlong = s * LONG - start;
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;
export const YARN_FRAG = /* glsl */ `
in vec3 vPos, vNormal;
in vec4 vFibre;
in float vAlong;
in vec3 vEnd;
out vec4 outColor;
uniform float uDips, uDim, uRubbed;
void main() {
  vec3 N = normalize(vNormal), V = normalize(cameraPosition - vPos);
  float deep = 1. - vFibre.x;
  // every dip goes a little further in and leaves the skin a little darker
  float reach = .05 + .030 * uDips;
  float dye = smoothstep(reach + .05, reach - .09, deep + (vFibre.w - .5) * .16) * (1. - exp(-uDips * .42));
  float rub = uRubbed * smoothstep(.62, .95, vFibre.x + .22 * (grain(vec2(vAlong * .09, vFibre.y * .31)).r - .5));
  dye *= 1. - rub * .9;
  vec3 white = vec3(.72, .72, .69) * (.86 + .2 * vFibre.w);
  vec3 color = mix(white, indigo(mix(.62, .04, dye * (1. - exp(-uDips * .22)) * 1.06)), dye);
  // ripe cotton has a hollow in the middle, pressed to a slit, and its walls have grown ring by ring
  // no two are pressed alike: some gape, some are shut to a hair, some are bent
  float a = fract(vFibre.w * 17.3), b_ = fract(vFibre.w * 41.7), d_ = fract(vFibre.w * 73.1);
  vec2 e = vEnd.xy + vec2((a - .5) * .3, (b_ - .5) * .3);
  e.y += (b_ - .5) * 1.3 * e.x * e.x + (grain(vec2(e.x * .3, vFibre.w * 9.)).r - .5) * .16;
  float slit = smoothstep(.02 + .15 * a * a, .0, abs(e.y) + .16 * smoothstep(.10 + .35 * d_, .30 + .45 * d_, abs(e.x))) * (.25 + .75 * b_) * vEnd.z;
  float ringed = sin(length(e) * 34. + vFibre.y * 7.) * .5 + .5;
  vec4 lint = grain(vEnd.xy * .22 + vFibre.w * 3.7);
  color *= 1. - .62 * slit - vEnd.z * (.07 * ringed + .16 * (lint.r - .45));
  N = normalize(N + vEnd.z * vec3((lint.gb - .5) * .5, 0.));
  float end = exp(-max(vAlong, 0.) * 5.);
  float gap = smoothstep(-.4, .75, dot(N, V));
  float open = mix(smoothstep(.55, 1., vFibre.x), .82, end) * (.35 + .65 * gap);
  vec3 c = cotton(vPos, N, V, color, .7, open);
  // light gets into cotton and comes out next to where it went in
  c += white * (1. - dye) * uSunColor * .055 * (1. - gap) * open;
  c *= mix(.30, 1., open);
  outColor = vec4(develop(c * uDim), 1.);
}
`;
