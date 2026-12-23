/**
 * One leg for close-ups. Cloth is measured the way a cutter does: x round the leg from the middle of
 * the front, y down from the top of the waistband, metres. Folds are baked once into a texture.
 */
export const LEG_SHAPE = /* glsl */ `
uniform vec4 uCut; // radius at the thigh, knee and hem, length
const float SPAN = .34, DOWN = 1.10;
const float SEAM = 1.62, INSEAM = -1.28, BAND = .042, CUFF = .046;
float girth(float v) {
  float r = v < .56 ? mix(uCut.x, uCut.y, smoothstep(.26, .56, v)) : mix(uCut.y, uCut.z, smoothstep(.56, .96, v));
  return r + .034 * smoothstep(.30, .02, v);
}
vec2 cell(vec2 q) { return vec2(q.x / SPAN * .5 + .5, q.y / DOWN); }
`;

/** Folds. Denim is stiff: it breaks into sharp crests with wide valleys, and crests meet in diamonds. */
export const FOLDS_FRAG = /* glsl */ `
precision highp float;
uniform sampler2D uNoise;
uniform vec4 uCut;
in vec2 vUv;
out vec4 outColor;
const float SPAN = .34, DOWN = 1.10;
const int N = 41;
// from x, from y, to x, to y
const vec4 LINE[N] = vec4[N](
  vec4(-.13, .262, .10, .176), vec4(-.13, .276, .125, .214), vec4(-.13, .288, .14, .254), vec4(-.12, .302, .12, .300), vec4(-.12, .318, .07, .342), vec4(-.115, .335, .02, .392),
  vec4(.07, .150, .155, .205), vec4(.10, .240, .19, .285),
  vec4(-.05, .33, .035, .47), vec4(.095, .33, .035, .49), vec4(.02, .37, .085, .455),
  vec4(.055, .468, .205, .492), vec4(.060, .520, .150, .500), vec4(.150, .500, .245, .535), vec4(.075, .553, .160, .572), vec4(.160, .572, .245, .535), vec4(.050, .585, .160, .572), vec4(.160, .575, .245, .612), vec4(.090, .640, .245, .612),
  vec4(-.055, .468, -.205, .492), vec4(-.060, .525, -.150, .505), vec4(-.150, .505, -.245, .535), vec4(-.075, .553, -.160, .572), vec4(-.160, .572, -.245, .535), vec4(-.045, .590, -.170, .575),
  vec4(-.045, .640, .055, .735), vec4(.095, .675, .010, .775), vec4(-.085, .700, -.015, .800), vec4(.120, .720, .165, .830),
  vec4(-.140, .842, -.030, .868), vec4(-.030, .868, .070, .846), vec4(.070, .846, .180, .872),
  vec4(-.100, .892, .010, .876), vec4(.010, .900, .110, .884), vec4(.110, .884, .200, .908),
  vec4(-.160, .918, -.055, .908), vec4(-.055, .922, .050, .914), vec4(.050, .930, .150, .918),
  vec4(-.12, .944, .02, .940), vec4(.02, .950, .14, .942), vec4(-.02, .80, .09, .83)
);
// height and width, millimetres
const vec2 SIZE[N] = vec2[N](
  vec2(2.6, 6.), vec2(4.2, 6.5), vec2(4.8, 6.), vec2(4.2, 7.), vec2(3.2, 8.), vec2(2.2, 10.),
  vec2(1.6, 9.), vec2(1.8, 9.),
  vec2(1.7, 15.), vec2(1.9, 14.), vec2(1.1, 9.),
  vec2(3.2, 9.), vec2(4.2, 6.5), vec2(5.0, 6.5), vec2(3.8, 6.5), vec2(5.4, 6.), vec2(3.6, 7.), vec2(5.0, 7.), vec2(3.6, 9.),
  vec2(3.2, 9.), vec2(4.2, 6.5), vec2(5.0, 6.5), vec2(3.8, 6.5), vec2(5.4, 6.), vec2(3.6, 7.),
  vec2(1.8, 13.), vec2(2.2, 13.), vec2(1.7, 12.), vec2(2.0, 11.),
  vec2(4.6, 8.), vec2(5.2, 7.5), vec2(4.4, 8.),
  vec2(4.0, 7.), vec2(5.4, 6.5), vec2(4.6, 7.),
  vec2(4.0, 6.), vec2(4.4, 6.), vec2(4.0, 6.),
  vec2(3.0, 5.), vec2(3.2, 5.), vec2(1.8, 10.)
);
void main() {
  vec2 q = vec2((vUv.x - .5) * 2. * SPAN, vUv.y * DOWN);
  vec4 a = texture(uNoise, q * .9), b = texture(uNoise, q * 3.1);
  vec2 p = q + (a.xy - .5) * .034 + (b.xy - .5) * .007;
  float h = 0.;
  for (int i = 0; i < N; i++) {
    vec2 from = LINE[i].xy, way = LINE[i].zw - from;
    float len = length(way), t = dot(p - from, way) / (len * len);
    float k = clamp(t, 0., 1.);
    // a fold sags a little between its ends
    vec2 on = from + way * k + vec2(0., .012 * sin(3.14159 * k) * len / .2);
    float side = dot(p - on, vec2(-way.y, way.x) / len), d = length(p - on);
    float w = SIZE[i].y * .00115 * (.75 + .5 * sin(3.14159 * k));
    float high = SIZE[i].x * .00155 * pow(max(0., sin(3.14159 * mix(.12, .88, k))), .7);
    // steep above, long below: the cloth hangs from its crest
    float s = d / (side < 0. ? w * .62 : w * 1.35);
    // the crest itself is round: two layers of fourteen-ounce cloth cannot turn on a pin
    float one = high * (1.16 / (1. + s * s * 1.2) - .16 * exp(-s * s * 5.));
    h = max(h, one) + min(h, one) * .25;
  }
  // what the body does under it, and what a stiff cloth does by itself
  h += .0045 * exp(-dot((q - vec2(0., .525)) / vec2(.05, .06), (q - vec2(0., .525)) / vec2(.05, .06)));
  h += (texture(uNoise, q * vec2(.8, .33) + .2).g - .5) * .010 + (a.b - .5) * .0045 + (b.b - .5) * .0011;
  outColor = vec4(h, 0., 0., 1.);
}
`;
/** Slope, crests that rub and hollows that light does not reach. */
export const SLOPE_FRAG = /* glsl */ `
precision highp float;
uniform sampler2D uHeight;
in vec2 vUv;
out vec4 outColor;
const float SPAN = .34, DOWN = 1.10;
void main() {
  vec2 px = 1. / vec2(textureSize(uHeight, 0)), size = vec2(2. * SPAN, DOWN) * px;
  float h = texture(uHeight, vUv).r;
  float l = texture(uHeight, vUv - vec2(px.x, 0)).r, r = texture(uHeight, vUv + vec2(px.x, 0)).r;
  float u = texture(uHeight, vUv - vec2(0, px.y)).r, d = texture(uHeight, vUv + vec2(0, px.y)).r;
  float around = 0., on = 0.;
  for (int i = 0; i < 48; i++) {
    float t = (float(i) + .5) / 48., a = float(i) * 2.39996;
    around += texture(uHeight, vUv + vec2(cos(a), sin(a)) * sqrt(t) * .019 / (size / px)).r;
    on += texture(uHeight, vUv + vec2(cos(a), sin(a)) * sqrt(t) * .0048 / (size / px)).r;
  }
  outColor = vec4(h, (r - l) / (2. * size.x), (d - u) / (2. * size.y), (on - around) / 48.);
}
`;
export const FULL_VERT = /* glsl */ `
precision highp float;
out vec2 vUv;
void main() {
  vUv = vec2(gl_VertexID == 1 ? 2. : 0., gl_VertexID == 2 ? 2. : 0.);
  gl_Position = vec4(vUv * 2. - 1., 0., 1.);
}
`;

export const LEG_VERT = /* glsl */ `
uniform sampler2D uFolds;
uniform float uRoll; // 0: the panel is still flat cloth
uniform vec3 uStep; // swing of the leg: angle, lift, push of the shin
uniform vec3 uCentre;
uniform vec2 uPlaced; // turned round its own axis, and how far it has walked ahead
out vec3 vPos, vNormal, vAcross;
out vec3 vCloth; // x, y, 1 on the turned-up part
${LEG_SHAPE}
void main() {
  // position: angle round the leg, y down, 1 for the turned-up hem
  float a = position.x, v = position.y, turned = position.z;
  float r = girth(v);
  vec2 q = vec2(a * r, v);
  vec4 f = textureLod(uFolds, cell(q), 0.);
  float hip = smoothstep(.30, .06, v) * smoothstep(.0, -1.2, a);
  float out_ = f.r * smoothstep(.0, .05, v) * uRoll;
  if (turned > .5) {
    // the turn-up is two more layers of cloth, a little wider than the leg and never quite level
    float t = (v - (uCut.w - CUFF)) / CUFF;
    out_ = textureLod(uFolds, cell(vec2(q.x, uCut.w - .10)), 1.5).r * .5 + .0042 + .0022 * (1. - t) + .0016 * sin(a * 2. + 1.) * (1. - t);
    float rim = smoothstep(.93, 1., t);
    out_ -= rim * rim * .0030;
  }
  float bend = max(uRoll, 1e-4) / r, angle = q.x * bend;
  float full = r + out_;
  vec3 n = vec3(sin(angle), 0., cos(angle));
  vec3 p = vec3(sin(angle) / bend, 0., (cos(angle) - 1.) / bend + r) + n * out_;
  p.x *= 1. + .75 * hip * uRoll;
  vec3 across = vec3(cos(angle), 0., -sin(angle));
  // slope of the folds, and of the leg itself
  float s = turned > .5 ? 0. : uRoll;
  vNormal = normalize(n - across * f.g * s + vec3(0, 1, 0) * f.b * s);
  float up = uCut.w - v;
  p.y = up;
  // the leg swings from the hip, the shin a moment later
  float below = max(0., v - .1), shin = max(0., v - .53);
  p.z += (uStep.x * below + uStep.z * shin) * uRoll;
  p.y += uStep.y * uRoll;
  float ct = cos(uPlaced.x), st = sin(uPlaced.x);
  mat3 turn = mat3(ct, 0., -st, 0., 1., 0., st, 0., ct);
  p = turn * p; vNormal = turn * vNormal; across = turn * across;
  p.z += uPlaced.y;
  vAcross = across;
  vCloth = vec3(q, turned);
  vPos = p + vec3(uCentre.x, .018, 0.);
  gl_Position = projectionMatrix * viewMatrix * vec4(vPos, 1.);
}
`;

export const LEG_FRAG = /* glsl */ `
in vec3 vPos, vNormal, vAcross;
in vec3 vCloth;
out vec4 outColor;
uniform sampler2D uFolds, uWords;
uniform float uDim, uWoven, uRoll;
${LEG_SHAPE}

struct Skin { vec3 color; vec2 tilt; float fuzz, open, metal; };

vec3 thread(vec2 p) { return mix(vec3(.50, .235, .055), vec3(.56, .33, .085), grain(p * 7.).r) * (.62 + .7 * grain(p * vec2(700., 1500.)).g); }

// lockstitch along y at x = 0: a thick thread that dives into the cloth every three millimetres
void stitch(inout Skin s, vec2 p, float len, vec2 way) {
  if (abs(p.x) > .0022) return;
  float n = floor(p.y / len), k = fract(p.y / len) - .5;
  vec4 luck = grain(vec2(n * .137, .37));
  vec2 d = vec2(p.x + (luck.r - .5) * .00024 + k * .00022, k * len);
  float body = length(vec2(d.x, max(abs(d.y) - len * .315, 0.)));
  float soft = max(fwidth(body), .00004);
  float on = smoothstep(.00037 + soft, .00037 - soft * .4, body);
  float round = sqrt(clamp(1. - pow(body / .00040, 2.), 0., 1.));
  // the cloth is pulled down along the row and pinched at every hole
  s.color *= 1. - .55 * smoothstep(.0011, .0003, body) * (1. - on);
  float dent = smoothstep(.0020, .0, abs(p.x)) * sign(p.x);
  s.tilt += way * dent * .38 * (1. - on) + way.yx * vec2(-1., 1.) * sin(p.y / len * 6.2832) * .10 * smoothstep(.0022, .0004, abs(p.x)) * (1. - on);
  float ply = .72 + .42 * abs(fract((p.y * 1.6 + d.x * 1.8) / .00075) - .5) * 2.;
  s.color = mix(s.color, thread(vec2(p.y, n * .01)) * ply * (.35 + .75 * round) * (.85 + .3 * luck.g), on);
  s.tilt = mix(s.tilt, way * d.x / .0004 * .8, on);
  s.fuzz = mix(s.fuzz, .25, on);
}
// a seam that lies over: the edge of the upper layer
void ledge(inout Skin s, float d, float high, vec2 way) {
  s.tilt += way * high * smoothstep(.0011, .0, abs(d - .0004));
  s.open *= 1. - .55 * smoothstep(-.0030, .0, d) * step(d, 0.);
}
// copper rivet with a burr in the middle, cloth pressed down round it
void rivet(inout Skin s, vec2 p, float old) {
  float r = length(p);
  if (r > .0105) return;
  vec2 to = p / max(r, 1e-5);
  s.tilt -= to * .55 * smoothstep(.0098, .0052, r) * smoothstep(.0046, .0054, r);
  s.open *= 1. - .6 * smoothstep(.0066, .0048, r + p.y * .10);
  if (r > .00475) return;
  float bump = r < .0014 ? r / .0014 : r < .0020 ? -.9 : r > .0040 ? (r - .0040) / .0008 : .16;
  s.tilt = to * bump * 1.1 + (grain(p * 90.).xy - .5) * .10;
  float dirt = smoothstep(.0011, .0, abs(r - .0021)) * .7 + smoothstep(.0008, .0, abs(r - .0040)) * .4;
  s.color = mix(vec3(.62, .29, .15), vec3(.24, .115, .065), clamp(dirt + (grain(p * 60.).r - .5) * .9 + old * .25, 0., 1.));
  s.metal = 1.; s.fuzz = 0.;
}

void main() {
  vec2 q = vCloth.xy;
  float r = girth(q.y), a = q.x / r;
  vec3 V = normalize(cameraPosition - vPos);
  bool face_ = gl_FrontFacing;
  vec3 N = normalize(vNormal), T = normalize(vAcross), B = vec3(0, 1, 0);
  if (!face_) {
    // the far wall of the tube, seen from inside
    Cloth c = denim(vec2(q.x, -q.y), .3, 1.);
    outColor = vec4(develop(cotton(vPos, -N, V, mix(c.color, indigo(.3), .25) * .5, .3, .35) * .4 * uDim), 1.);
    return;
  }
  Skin s;
  s.metal = 0.; s.open = 1.;
  float px = length(fwidth(q / PITCH));

  if (vCloth.z > .5) {
    // turned up: the pale side, the hem with its row of stitches, both edges of the cloth with the red thread
    float down = uCut.w - q.y, top = CUFF - down;
    Cloth c = denim(vec2(-q.x, down), .30 + .15 * uYears, 1.);
    s.color = mix(c.color * 1.05, indigo(.42), .17 + .12 * grain(q * 31.).r); s.tilt = c.tilt * .9; s.fuzz = .8;
    float hem = step(top, .0105);
    s.color *= 1. - .10 * hem;
    float d = abs(a - SEAM) * r;
    float tape = smoothstep(.0084, .0082, d);
    if (d < .012) {
      vec3 edge = vec3(.60, .61, .60) * (.62 + .45 * smoothstep(-.7, .7, sin(d / .00036 * 3.14159))) * (.85 + .3 * grain(q * vec2(90., 900.)).r);
      float red = smoothstep(.0009, .0007, abs(d - .0050));
      edge = mix(edge, vec3(.40, .022, .016) * (.7 + .6 * grain(q * vec2(300., 1200.)).g), red);
      s.color = mix(s.color, edge, tape);
      s.open *= 1. - .6 * smoothstep(.0011, .0, d) - .35 * smoothstep(.0030, .0, d - .0083) * step(.0083, d);
      s.tilt.x += sign(a - SEAM) * (smoothstep(.0008, .0, abs(d - .0082)) * .7 - smoothstep(.0022, .0, d) * .6);
    }
    stitch(s, vec2(top - .0086, q.x), .0031, vec2(0, -1));
    s.tilt.y += .8 * smoothstep(.0015, .0, top);
    // threads that have worked loose along the upper edge
    s.color = mix(s.color, vec3(.52, .54, .56), smoothstep(.0016, .0002, top + (grain(vec2(q.x * 60., .3)).r - .5) * .003) * .7);
    s.open *= .55 + .45 * smoothstep(.0, .010, down);
    s.color = mix(s.color, indigo(.55), smoothstep(.0035, .0, down) * .5);
  } else {
    vec4 fold = texture(uFolds, cell(q));
    float crest = smoothstep(.0002, .0040, fold.a), hollow = clamp(-fold.a / .0026, 0., 1.);
    float t = uYears;
    // dye leaves in patches along the crest, never in one drawn line
    vec4 patchy = grain(vec2(q.x * 3.1, q.y * 5.3) + .4), thready = grain(vec2(q.x * 120., q.y * 7.));
    float proud = crest * (.45 + 1.0 * patchy.r) * (.72 + .56 * thready.r);
    float thigh = exp(-pow((q.y - .36) / .13, 2.)) * smoothstep(1.35, .2, abs(a)), knee = exp(-pow((q.y - .53) / .05, 2.)) * smoothstep(1.1, .1, abs(a - .05));
    float w = .015 + .20 * t + t * (.40 * proud + .20 * thigh * (.6 + .8 * patchy.g) + .24 * knee * (.6 + .8 * patchy.b) - .10 * hollow);
    // what lies in the pocket draws itself from inside
    vec2 press = vec2(0);
    vec2 at = vec2(q.x - .072, -q.y - .012);
    if (q.y > .09 && q.y < .33 && a > 0. && a < SEAM) {
      const float e = .0012;
      float h = carried(at), hx = carried(at + vec2(e, 0)), hy = carried(at + vec2(0, e));
      press = vec2(h - hx, h - hy) / e;
      float grown = smoothstep(.12, .55, t);
      w += grown * (clamp(length(press) * .62, 0., 1.) * .26 * (.5 + patchy.r) * (.7 + .6 * thready.g) + h * 15.);
      press *= .18 + .82 * grown;
    }
    // the two seams, and the pocket: a curve from the waistband to the side seam
    float out_ = (a - SEAM) * r, in_ = (a - INSEAM) * r;
    vec2 edge = vec2(q.x - SEAM * r, q.y - BAND);
    const vec2 MOUTH = vec2(.088, .104);
    vec2 ring = edge / MOUTH;
    float off = length(ring) - 1.;
    vec2 steep = ring / MOUTH / max(length(ring), 1e-4);
    float cut = -off / length(steep); // more than 0: behind the cut, inside the pocket
    vec2 way = normalize(steep);
    float along = atan(-ring.x, max(ring.y, 1e-4)) * .098;
    bool bag = cut > 0. && edge.x < 0. && q.y > BAND;
    if (abs(out_) < .013) w += t * .30 * smoothstep(.0022, .0, abs(abs(out_) - .0085)) * (.5 + grain(q * 40.).r);
    if (abs(cut) < .003 && !bag) w += t * .42 * smoothstep(.0026, .0, -cut);
    // where the visitor has rubbed the first screen
    vec2 k = vec2(q.x, -q.y) - uKnee, c0 = k / CLOSE_SIZE + .5;
    float marks = all(greaterThan(c0, vec2(0))) && all(lessThan(c0, vec2(1))) ? texture(uClose, vec2(c0.x, 1. - c0.y)).r : 0.;
    marks = max(marks, texture(uBody, vec2((clamp(a / 6.2832 + .32, .004, .996) + 1.) * .5, clamp(q.y, 0., 1.))).r);
    w += marks * .95;
    vec2 m = vec2(k.x, (floor(k.y / PITCH.y) + .5) * PITCH.y) / WORDS + .5;
    float words = 0., halo = 0.;
    if (uWoven > 0. && all(greaterThan(m, vec2(0))) && all(lessThan(m, vec2(1)))) {
      words = texture(uWords, m).r;
      words = mix(step(.5, words), words, smoothstep(.4, 1., px)) * uWoven;
      halo = smoothstep(.02, .30, texture(uWords, k / WORDS + .5, 4.2).r) * (1. - words) * uWoven;
    }
    // each piece is cut from its own place in the cloth
    vec2 grainAt = vec2(q.x, -q.y);
    if (a > SEAM) grainAt = mat2(.9986, .052, -.052, .9986) * grainAt + .37;
    if (bag) { grainAt += vec2(.21, .13); w = .02 + .10 * t; }
    if (q.y < BAND) { grainAt = grainAt.yx + .71; w = .02 + .24 * t + t * .25 * smoothstep(.004, .0, min(q.y, BAND - q.y)); }
    Cloth c = denim(grainAt, w, words);
    s.color = mix(c.color, indigo(0.) * .55, halo * .86);
    s.tilt = (q.y < BAND ? c.tilt.yx : c.tilt) * (1. - halo * .6) + press * 1.6;
    s.fuzz = c.fuzz;
    // indigo that has been folded for months is not only paler on the crest but darker beside it
    s.color *= 1. - .22 * hollow * t;
    float ao = clamp(1. + fold.a * 170., .34, 1.);
    s.open = ao;
    // sun over the folds
    vec3 sun = vec3(dot(uSun, T), dot(uSun, B), max(dot(uSun, normalize(cross(T, B))), .05));
    vec2 run = vec2(sun.x, -sun.y) / sun.z;
    float lit = 1.;
    for (int i = 1; i <= 5; i++) {
      float far = float(i * i) * .00085;
      float over = textureLod(uFolds, cell(q + run * far), 0.).r - fold.r - far;
      lit = min(lit, 1. - smoothstep(-.0004, .0012 + far * .10, over));
    }
    s.open *= mix(1., mix(.45, 1., lit), uRoll);

    if (abs(in_) < .02) {
      // felled inseam: four layers, two rows, and it ropes a little
      float d = in_ + .0011 * sin(q.y * 70.) * .3;
      ledge(s, d + .0052, .75, vec2(-1, 0));
      s.tilt.x += .35 * smoothstep(.0030, .0, abs(d - .0052)) * sign(d - .0052);
      float rope = sin((q.y + d * .9) / .0085 * 6.2832);
      s.tilt.y += rope * .09 * smoothstep(.0080, .0, abs(d));
      stitch(s, vec2(d + .0030, q.y), .0031, vec2(1, 0));
      stitch(s, vec2(d - .0030, q.y + .001), .0031, vec2(1, 0));
    }
    if (abs(out_) < .02 && !bag) {
      s.open *= 1. - .62 * smoothstep(.0013, .0, abs(out_));
      s.tilt.x += -out_ / .0016 * .55 * smoothstep(.0030, .0008, abs(out_)) + .22 * sign(out_) * smoothstep(.0020, .0, abs(abs(out_) - .0088));
      if (out_ < 0. && q.y < .245 && q.y > .148) stitch(s, vec2(out_ + .0028, q.y), .0031, vec2(1, 0));
    }
    if (q.y > BAND && edge.x < .004 && edge.x > -.094 && abs(cut) < .03) {
      if (bag) {
        s.open *= mix(.40, 1., smoothstep(.0, .012, cut));
        s.color *= .9;
      } else {
        s.tilt += vec2(way.x, -way.y) * -.9 * smoothstep(.0012, .0, -cut);
        stitch(s, vec2(-cut - .0026, along), .0031, vec2(way.x, -way.y));
        stitch(s, vec2(-cut - .0086, along + .001), .0031, vec2(way.x, -way.y));
      }
    }
    if (bag) {
      // the small pocket for a watch nobody carries any more
      float x = edge.x + .012, y = edge.y - .040;
      if (y > -.002) {
        ledge(s, y, .8, vec2(0, 1));
        stitch(s, vec2(y - .0028, x), .0031, vec2(0, -1));
        stitch(s, vec2(y - .0085, x + .001), .0031, vec2(0, -1));
      }
    }
    if (q.y < BAND + .004) {
      ledge(s, q.y - BAND < 0. ? -(q.y - BAND) * -1. : q.y - BAND, .0, vec2(0, 1));
      s.open *= 1. - .5 * smoothstep(.0035, .0, q.y - BAND) * step(BAND, q.y);
      s.tilt.y += .8 * smoothstep(.0013, .0, abs(q.y - BAND + .0006)) * -1. + .9 * smoothstep(.0016, .0, q.y);
      stitch(s, vec2(q.y - BAND + .0030, q.x), .0031, vec2(0, -1));
      stitch(s, vec2(q.y - .0030, q.x), .0031, vec2(0, -1));
    }
    // belt loop: folded strip, tacked down with a tight zigzag at both ends
    float bx = q.x - .052, by = q.y - .024;
    if (abs(bx) < .012 && abs(by) < .032) {
      float inside = max(abs(bx) - .0062, abs(by) - .0235);
      s.open *= 1. - .6 * smoothstep(.0045, .0, inside - bx * .15) * step(0., inside);
      if (inside < 0.) {
        Cloth l = denim(q.yx + .53, .03 + .30 * t + .3 * t * smoothstep(.0014, .0, -inside), 0.);
        s.color = l.color; s.tilt = l.tilt + vec2(sign(bx) * .8 * smoothstep(.0014, .0, -inside), 0.);
        s.open = .75 + .25 * smoothstep(.028, .010, abs(by));
        stitch(s, vec2(abs(bx) - .0036, q.y), .0029, vec2(1, 0));
        float tack = smoothstep(.0021, .0018, abs(abs(by) - .0205));
        if (tack > 0.) {
          float z = fract(bx / .00052 + abs(by) * 200.) - .5;
          s.color = mix(s.color, thread(q) * (.4 + .8 * sqrt(max(0., 1. - z * z * 3.6))), tack);
          s.tilt = mix(s.tilt, vec2(z * .8, 0.), tack); s.metal = 0.;
        }
      }
    }
    if (a > .2 && a < SEAM + .1 && q.y < .17) {
      rivet(s, vec2(edge.x + .0955, -(edge.y - .0085)), t);
      rivet(s, vec2(edge.x + .0085, -(edge.y - .1105)), t);
    }
    // the turned-up part keeps the light off the leg right above it
    s.open *= 1. - .62 * smoothstep(.014, .0, uCut.w - CUFF - q.y);
  }

  N = normalize(N + T * s.tilt.x + B * s.tilt.y * (vCloth.z > .5 ? 1. : 1.));
  vec3 c = cotton(vPos, N, V, s.color, s.fuzz, sqrt(s.open)) * (.30 + .70 * s.open);
  if (s.metal > .5) {
    // copper sees the street: sky above, slabs below, the white wall and the low sun
    vec3 R = reflect(-V, N);
    vec3 seen = mix(uBounce * .42, uSky * 1.7, smoothstep(-.15, .35, R.y)) + vec3(.8, .8, .78) * smoothstep(.2, .7, -R.x) * .6;
    seen += uSunColor * 5. * pow(max(dot(R, uSun), 0.), 34.);
    float f = pow(1. - max(dot(N, V), 0.), 5.);
    c = s.color * (seen + uSunColor * max(dot(N, uSun), 0.) * .35) * (1. + f) * (.35 + .65 * s.open);
  }
  outColor = vec4(develop(c * uDim), 1.);
}
`;
