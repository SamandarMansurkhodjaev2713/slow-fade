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

// this near each float is a plump oval of its own, spun from hairs that run round it on a slant. The
// crossings are the same as in weave()
vec3 spun(vec2 p, float w, out vec2 tilt) {
  p.x += (grain(vec2(p.x * .0137, p.y * .0021)).r - .5) * .55;
  p.y += (grain(vec2(p.x * .0023, p.y * .0171)).g - .5) * .4;
  vec2 c = floor(p), f = fract(p);
  float k = mod(c.x - c.y, 4.);
  bool warp = k > .5;
  // s runs along the float, u across it, both from -1 to 1
  float s = warp ? (3. - k + f.y) / 1.5 - 1. : f.x * 2. - 1., u = (warp ? f.x : f.y) * 2. - 1.;
  float along = warp ? p.y : p.x, id = warp ? c.x * .371 + floor((c.x - c.y) / 4.) * .213 : c.y * .291 + .5;
  vec4 own = grain(vec2(id, warp ? p.y * .0043 : c.x * .117));
  // it dives under its neighbour at both ends
  float s4 = s * s * s * s, wide = (warp ? .95 : .88) + .20 * (own.b - .5);
  wide *= sqrt(max(0., 1. - (warp ? s4 * s4 * .60 : s4 * .62)));
  float x = clamp(u / wide, -1., 1.), theta = asin(x);
  float round_ = sqrt(1. - x * x) * smoothstep(wide, wide * .94, abs(u));
  float high = round_ * sqrt(max(0., 1. - (warp ? s4 * s4 * .88 : s4 * .90)));
  // twist: hairs climb round the thread, and every few of them lie together
  float climb = theta * .62 + along * (warp ? .62 : .74) + own.g * 3.;
  vec4 a = grain(vec2(climb * .23, along * .013 + id * 3.1)), b = grain(vec2(climb * .71, along * .034 - id * 1.7));
  float lie = abs(fract(climb + (a.g - .5) * .5) - .5) * 2.;
  float groove = smoothstep(.0, .42, lie), hair = (a.r - .5) * .9 + (b.r - .5) * .8;
  // a float is a bow: rubbed at its top, blue where it goes under. In rows these bows are the twill
  float bow = warp ? 1. - .52 * s * s : .78 - .20 * s * s;
  float crown = high * bow * (.72 + .28 * groove) + hair * .20 * round_;
  float shade = .05 + .95 * smoothstep(.05, .92, crown);
  vec3 dyed = indigo(w * (.22 + 1.02 * smoothstep(.2, .95, crown)) + hair * .16 * smoothstep(0., .2, w)) * 1.3;
  vec3 plain = mix(vec3(.10, .13, .20), vec3(.60, .605, .59), .16 + .69 * smoothstep(0., .6, w)) * (1. + hair * .35);
  shade *= .84 + .34 * own.r;
  // a few hairs have come loose and lie over everything in long shallow bends
  float loose = 0., pale = 0., thin = .016 + length(fwidth(p));
  for (int i = 0; i < 2; i++) {
    vec2 cell = p / 5.3 + float(i) * vec2(.43, .57), id_ = floor(cell);
    vec4 fate = grain(id_ * .137 + float(i) * .31);
    float turn_ = fate.r * 40.;
    vec2 h = mat2(cos(turn_), sin(turn_), -sin(turn_), cos(turn_)) * (fract(cell) - .5) * 5.3;
    float off_ = abs(h.y - (fate.g - .5) * .9 * h.x * h.x * .35 + (fate.b - .5) * 1.2);
    float one = smoothstep(thin, thin * .35, off_) * smoothstep(2.2, 1.5, abs(h.x)) * step(.46, fate.a) * min(1., .05 / thin);
    if (one > loose) { loose = one; pale = fate.b; }
    shade *= 1. - .35 * smoothstep(.16, .0, off_) * smoothstep(2.2, 1.5, abs(h.x)) * step(.46, fate.a);
  }
  vec3 color = (warp ? dyed : plain) * shade;
  // between threads there is one and the same dark, whoever's cell it is
  color = mix(vec3(.0035, .0055, .012), color, smoothstep(.02, .42, crown));
  color = mix(color, mix(vec3(.15, .20, .29), vec3(.46, .49, .52), pale), loose * .6);
  float side = x * 1.15 + (lie - .5) * .45 * (1. - groove) + hair * .5, end = warp ? s * .62 : s * s * s * .75;
  tilt = warp ? vec2(side, end) : vec2(end, side);
  return color;
}

void main() {
  vec2 q = vPos.xy;
  vec3 V = normalize(cameraPosition - vPos);
  vec3 color;
  vec2 tilt;
  float fuzz = .5, open = 1.;
  float w = max(uWorn * (.72 + .56 * grain(q * 19.).b), .02 + texture(uClose, vec2(q.x, -q.y) / CLOSE_SIZE + .5).r * .95);
  float close_ = 1. - smoothstep(.020, .058, length(fwidth(q / PITCH)));
  // only where one weave goes over into the other are both of them needed
  if (close_ < 1.) {
    Cloth c = denim(q, w, 0.);
    color = c.color; tilt = c.tilt;
  }
  if (close_ > 0.) {
    vec2 bent;
    vec3 near_ = spun(q / PITCH, w, bent);
    color = close_ < 1. ? mix(color, near_, close_) : near_;
    tilt = close_ < 1. ? mix(tilt, bent, close_) : bent;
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

/** One thread, some hundreds of fibres, cut across so that you can see how deep the dye went. */
export const YARN_VERT = /* glsl */ `
in vec4 fibre; // distance from the middle, angle, thickness, chance
uniform vec3 uYarn; // twist, sway, loosened end
uniform mat4 uYarnAt;
out vec3 vPos, vNormal;
out vec4 vFibre;
out float vAlong;
out vec3 vEnd; // where on the cut end, and whether it is the end
flat out vec4 vOwn; // ripeness and three more things no other fibre has
flat out vec3 vTurn; // which way it lies, and how near it is
const float LONG = 9.;
// a disc pressed into the section of this fibre: flat and bent when it is unripe
vec2 section(float a, float r, vec4 own) {
  float flat_ = mix(.56, .95, own.x);
  r *= 1. + .075 * sin(a * 2. + own.y * 6.28) + .055 * sin(a * 3. + own.z * 6.28) + .028 * sin(a * 5. + own.w * 6.28) + .020 * sin(a * 11. + own.x * 40.);
  vec2 p = vec2(cos(a), sin(a) * flat_) * r;
  p.y += (.14 * own.y + .30 * (1. - own.x)) * (p.x * p.x - .42);
  return p / mix(.86, 1., flat_);
}
void main() {
  bool hair = position.z > 1.5;
  float around = position.x;
  float s = max(position.y, 0.) * (hair ? 0. : 1.), out_ = hair ? 1. : position.z;
  vec4 own = fract(sin(fibre.y * vec4(12.9898, 78.233, 37.719, 4.581) + 1.) * 43758.5453);
  own.x = smoothstep(0., 1., own.x);
  vec4 at = projectionMatrix * viewMatrix * uYarnAt * vec4(0., 0., 0., 1.);
  float size = length(uYarnAt[0].xyz) * fibre.z * projectionMatrix[1][1] / at.w; // its share of the screen
  vec3 any = fract(sin((position.x * 91.7 + own.xyz * 17.) * vec3(41.3, 17.9, 63.1)) * 9173.31);
  if (hair) around += (any.y - .5) * .16 + .09 * sin(position.x * 12.566 + own.w * 6.28); // tufts, not a comb
  float loose = exp(-s * LONG * 1.6) * uYarn.z;
  float r = fibre.x * (1. + loose * (.10 + .55 * fibre.w * fibre.x)) + step(.97, fibre.w) * .05 * sin(s * 31. + fibre.y * 5.);
  float angle = fibre.y + s * LONG * uYarn.x + sin(s * 7. + fibre.w * 6.28) * .05;
  float thick = fibre.z, round_ = around * 6.28318;
  float turn = fibre.w * 6.28 + s * 26., c = cos(turn), k = sin(turn);
  mat2 spin = mat2(c, k, -k, c);
  vec2 ring = section(round_, out_, own), ahead = section(round_ + .06, 1., own) - section(round_ - .06, 1., own);
  vec2 side = normalize(vec2(ahead.y, -ahead.x));
  vEnd = vec3(cos(round_) * out_, sin(round_) * out_, position.y < 0. && !hair ? 1. : 0.);
  // the knife went through at its own angle, pushed the wall over and left the rim uneven
  vec2 lean = (own.yz - .5) * .95;
  float torn = .13 * sin(round_ * 3. + own.w * 40.) + .09 * sin(round_ * 7. + own.y * 40.) + .10 * sin(round_ * 11. + own.z * 40.);
  float rim = smoothstep(.45, 1., out_), high = dot(ring, lean) + torn * out_ * out_ - .40 * rim * rim;
  vec3 n = vec3(side, 0.);
  if (s <= 0.) n = normalize(vec3(side * mix(rim * .70, 1.05, step(1., out_)) - lean * .8, 1. - .25 * step(1., out_)));
  float start = (fibre.w - .5) * .16 * (.4 + fibre.x);
  vec3 p = vec3(ring * thick, high * thick * exp(-s * LONG * 9.));
  if (hair) {
    // a torn end of one of its layers: thinner than you can see from afar, so it is not there from afar
    float t = position.z - 2., len = thick * (.16 + 1.05 * any.x * any.x * any.x) * smoothstep(.014, .05, size) * step(.12, fract(any.y * 7.7 + own.w));
    vec2 away = normalize(side + (any.yz - .5) * 2.2), across = vec2(-away.y, away.x);
    // it leaves the rim along the fibre, falls outwards and curls
    float curl = (any.z - .5) * 1.6;
    p += vec3(side * thick * -.04, thick * -.06) + len * vec3(away * (.30 * t + .55 * t * t) + across * curl * t * t, t * (.85 - (.5 + .9 * any.y) * t));
    p.xy += normalize(across - away * curl * t) * position.y * thick * (.009 + .010 * any.z) * (1. - t * .75) * step(1e-5, len);
    n = normalize(vec3(away * (.3 + t), .8));
    vEnd.xy = side;
  }
  p.xy = spin * p.xy + vec2(cos(angle), sin(angle)) * r;
  p.z += start - s * LONG;
  p.xy += vec2(sin(s * 2.2 + uYarn.y), cos(s * 1.7 + uYarn.y * .7)) * s * s * .9;
  vec4 w = uYarnAt * vec4(p, 1.);
  vPos = w.xyz;
  vNormal = normalize(mat3(uYarnAt) * vec3(spin * n.xy, n.z));
  vFibre = fibre; vOwn = own; vTurn = vec3(c, k, smoothstep(.03, .16, size));
  vAlong = -p.z;
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;

export const YARN_FRAG = /* glsl */ `
in vec3 vPos, vNormal;
in vec4 vFibre;
in float vAlong;
in vec3 vEnd;
flat in vec4 vOwn;
flat in vec3 vTurn;
out vec4 outColor;
uniform mat4 uYarnAt;
uniform float uDips, uDim, uRubbed;
// the hollow: a dot in a ripe fibre, a long crooked crease in a flat one, grown shut in every third.
// x how deep it is here, y the soft shade around it
vec2 hollow(vec2 e, vec4 lint) {
  float a = (vOwn.w - .5) * 1.1;
  e = mat2(cos(a), sin(a), -sin(a), cos(a)) * (e - (vOwn.zy - .5) * .34);
  e.y += .07 * sin(e.x * 6. + vOwn.z * 30.) + (lint.r - .5) * .22;
  float half_ = mix(.56, .02, vOwn.x) * (.6 + .7 * vOwn.y), wide = mix(.045, .15, vOwn.x * vOwn.w) * (.7 + .8 * lint.b);
  float d = length(vec2(max(abs(e.x) - half_, 0.), e.y));
  float grown = smoothstep(.36, .66, fract(vOwn.w * 7.3 + vOwn.y));
  return vec2(smoothstep(wide * 1.5, wide * .25, d), smoothstep(.45, 0., d)) * vec2(grown, .35 + .65 * grown);
}
// height of the cut across the fibre: the hollow, crumbs of the wall, and the short ends of its layers
float height(vec2 e, out vec2 deep) {
  vec2 q = e * .16 + vOwn.xy * 3.7;
  vec4 lint = grain(q), crumb = grain(q * 3.1 + .4);
  deep = hollow(e, lint);
  // the outer layers have let go of each other: splits that run in from the rim
  float far = length(e), split_ = smoothstep(.50, .78, grain(e / max(far, .01) * .21 + vOwn.yz * 2.3 + far * .03).g) * smoothstep(.66, 1., far);
  deep.y += split_ * 1.1;
  return (lint.g - .5) * .30 + (crumb.r - .5) * .055 + (crumb.b - .5) * .035 - deep.x * .20 - deep.y * .13;
}
void main() {
  vec3 N = normalize(vNormal), V = normalize(cameraPosition - vPos);
  float deep = 1. - vFibre.x;
  // every dip goes a little further in and leaves the skin a little darker
  float reach = .05 + .030 * uDips;
  float dye = smoothstep(reach + .05, reach - .09, deep + (vFibre.w - .5) * .16) * (1. - exp(-uDips * .42));
  float rub = uRubbed * smoothstep(.62, .95, vFibre.x + .22 * (grain(vec2(vAlong * .09, vFibre.y * .31)).r - .5));
  // first it goes from black to blue like the cloth does, then the white comes through
  dye *= 1. - .9 * smoothstep(.55, .95, rub);
  vec3 white = mix(vec3(.72, .705, .655), vec3(.74, .74, .72), vOwn.z) * (.84 + .22 * vFibre.w);
  float shade = 1., press = 1.;
  if (vEnd.z > .5) {
    const float d = .035;
    vec2 in_, x_, e = vEnd.xy;
    float h = height(e, in_);
    vec2 slope = vec2(height(e + vec2(d, 0.), x_) - h, height(e + vec2(0., d), x_) - h) / d * .36;
    slope = mat2(vTurn.x, vTurn.y, -vTurn.y, vTurn.x) * slope;
    N = normalize(N - mat3(uYarnAt) * vec3(slope, 0.) / length(uYarnAt[0].xyz));
    // the skin of the fibre takes the dye first, the wall round the hollow last
    float skin = smoothstep(.55, 1., length(e));
    dye *= .99 + .01 * skin;
    shade = .95 - mix(.22, .60, vTurn.z) * in_.x - .15 * in_.y + .10 * skin + h * .22;
  } else {
    // the wall outside: fine wrinkles that run round it on a slant, as it dried
    vec4 dry = grain(vec2(vEnd.x * .10 + vAlong * .55, vEnd.y * .10 + vOwn.w + vAlong * .21)), fine = grain(vec2(vEnd.x * .4, vAlong * 1.6 + vEnd.y * .3) + vOwn.xy);
    float ragged = exp(-max(vAlong + (vFibre.w - .5) * .16 * (.4 + vFibre.x), 0.) * 16.); // the last of the wall is all splinters
    vec4 splint = grain(vec2(vEnd.x * .9 + vOwn.x, vEnd.y * .9 + vAlong * .35));
    shade = .90 + .26 * (dry.r - .5) + .20 * (fine.g - .5) - .55 * ragged * smoothstep(.48, .75, splint.r);
    N = normalize(N + mat3(uYarnAt) * vec3((dry.gb - .5) * .55 + (splint.gb - .5) * ragged * 1.1, (fine.r - .5) * .35) / length(uYarnAt[0].xyz));
  }
  vec3 color = mix(white, indigo(mix(.62, .04, dye * (1. - exp(-uDips * .22)) * 1.06) + rub * .95), dye) * shade;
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
