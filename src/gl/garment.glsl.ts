/**
 * The pair hangs on tables of points: the first half holds places and open sky, the second normals and
 * wear. Two tables and a share between them turn one cut into another; a third one lays the knee flat.
 */
const ON = /* glsl */ `
uniform sampler2D uFrom, uTo, uLaid, uStepA, uStepB;
uniform int uRows;
uniform float uYaw, uMorph, uFlat, uStep, uStepMix;
uniform vec3 uStand, uSheet;
uniform float uTime, uRoll;
const int ACROSS = 128;
struct Cloth { vec3 p, n; float open; vec2 wear; };
vec2 wear(float w) { return vec2(floor(w) / 255., fract(w) * 1.0039); }
Cloth cloth(uint i) {
  ivec2 at = ivec2(int(i) % ACROSS, int(i) / ACROSS), up = at + ivec2(0, uRows);
  vec4 p = texelFetch(uFrom, at, 0), n = texelFetch(uFrom, up, 0);
  vec2 w = wear(n.w);
  if (uMorph > 0.) {
    vec4 q = texelFetch(uTo, up, 0);
    p = mix(p, texelFetch(uTo, at, 0), uMorph);
    n.xyz = mix(n.xyz, q.xyz, uMorph);
    w = mix(w, wear(q.w), uMorph);
  }
  if (uStep > 0.) {
    vec4 q = mix(texelFetch(uStepA, at, 0), texelFetch(uStepB, at, 0), uStepMix);
    p = mix(p, q, uStep);
    n.xyz = mix(n.xyz, mix(texelFetch(uStepA, up, 0).xyz, texelFetch(uStepB, up, 0).xyz, uStepMix), uStep);
  }
  if (uFlat > 0.) {
    vec4 k = texelFetch(uLaid, at, 0);
    float f = k.z * uFlat;
    p.xyz = mix(p.xyz, uSheet + vec3(k.xy, 0.), f);
    n.xyz = mix(n.xyz, vec3(0., 0., 1.), f);
  }
  return Cloth(p.xyz, n.xyz, p.w, w);
}
vec3 turn(vec3 v) { float c = cos(uYaw), s = sin(uYaw); return vec3(v.x * c + v.z * s, v.y, -v.x * s + v.z * c); }
// a street is never quite still: the legs give a few millimetres to the air, the waist and the hem do not
vec3 street(vec3 p) {
  float k = smoothstep(.03, .30, p.y) * smoothstep(.92, .60, p.y) * uRoll * .0026, t = uTime * 1.25 + step(0., p.x) * .9;
  p.x += (sin(t + p.y * 4.) * .6 + sin(t * 1.7 + p.y * 9.) * .4) * k;
  p.z += cos(t * .8 + p.y * 5.) * k;
  return turn(p) + uStand;
}
void send(vec3 p) { gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.); }
// three points of cloth make a small floor with a direction: what is sewn to them keeps its place on it
struct Floor { vec3 o, t, b, n; float open; };
Floor floor_(uvec3 on, vec2 share) {
  vec3 w = vec3(1. - share.x - share.y, share);
  Cloth a = cloth(on.x), b = cloth(on.y), c = cloth(on.z);
  vec3 n = normalize(a.n * w.x + b.n * w.y + c.n * w.z), t = b.p - a.p;
  t = normalize(t - n * dot(t, n));
  return Floor(a.p * w.x + b.p * w.y + c.p * w.z, t, cross(n, t), n, a.open * w.x + b.open * w.y + c.open * w.z);
}
`;

export const CLOTH_VERT = /* glsl */ `
${ON}
in uint point, piece;
in vec2 flat2;
out vec3 vPos, vNormal, vFade;
out vec2 vFlat;
out float vOpen;
flat out int vPiece;
void main() {
  Cloth c = cloth(point);
  vPos = street(c.p);
  vNormal = turn(c.n);
  vOpen = c.open; vFade = vec3(c.wear, 0.); vFlat = flat2; vPiece = int(piece);
  send(vPos);
}
`;
/** `uHem`: a hem that is being turned up lies between two moments of the turning. */
export const PART_VERT = /* glsl */ `
${ON}
uniform float uHem;
in vec4 off2, normal2;
in uvec4 on;
in vec2 share, flat2;
in vec4 off, normal, fade;
in float edge;
in uint kind;
out vec3 vPos, vNormal, vFade;
out vec2 vFlat;
out float vOpen, vEdge;
flat out int vKind;
void main() {
  Floor f = floor_(on.xyz, share);
  mat3 m = mat3(f.t, f.b, f.n);
  vPos = street(f.o + m * (mix(off.xyz, off2.xyz, uHem) * 1e-5));
  vNormal = turn(m * mix(normal.xyz, normal2.xyz, uHem));
  vOpen = f.open; vFade = fade.xyz; vFlat = flat2; vEdge = edge; vKind = int(kind);
  send(vPos);
}
`;
/** position: along the stitch 0..1, round it 0..1. */
export const STITCH_VERT = /* glsl */ `
${ON}
in uvec4 on, look;
in vec4 share, off, along, up, off2, along2, up2;
uniform float uHem;
uniform vec3 cameraPosition;
out vec3 vPos, vNormal;
out vec2 vThread;
out float vOpen, vTone, vDeep;
flat out int vKind;
void main() {
  Floor f = floor_(on.xyz, share.xy);
  mat3 m = mat3(f.t, f.b, f.n);
  vec3 t = normalize(m * mix(along.xyz, along2.xyz, uHem)), n = m * normalize(mix(up.xyz, up2.xyz, uHem)), s = normalize(cross(n, t)), u = cross(t, s);
  float len = float(look.x) / 4e4, x = position.x, a = position.y * 6.28318;
  float r = len < .0027 ? .00036 : .00052;
  float arch = pow(sin(3.14159 * clamp(x, .001, .999)), .6), thick = r * (.5 + .5 * arch);
  vec3 ring = s * cos(a) * 1.12 + u * sin(a);
  // the thread bites into the cloth: its lower half is spread into the shade that lies along both sides
  float bite = step(sin(a), -.3);
  vDeep = 1. - bite;
  ring += bite * (s * sign(cos(a)) * 1.35 + u * .72);
  vec3 p = f.o + m * (mix(off.xyz, off2.xyz, uHem) * 1e-5) + t * (x - .5) * len + u * (arch - .82) * r * 1.5 + ring * thick;
  vPos = street(p);
  vNormal = turn(ring);
  vThread = vec2(x, position.y);
  vOpen = f.open; vTone = float(look.y) / 127.; vKind = int(look.z);
  send(vPos);
  // on the far side of the cloth: nobody sees it, and it may not look over the edge of the waistband
  // asked once for the whole stitch, or its triangles would be torn apart
  if (dot(turn(n), normalize(cameraPosition - turn(f.o) - uStand)) < -.3) gl_Position = vec4(2., 2., 2., 1.);
}
`;
export const SHADOW_FRAG = /* glsl */ `
precision highp float;
out vec4 c;
void main() { c = vec4(1); }
`;

/** Which way the pattern runs on the worn cloth here, and how the dye has gone by now. */
const SKIN = /* glsl */ `
void grainline(vec2 q, out vec3 U, out vec3 W) {
  vec3 a = dFdx(vPos), b = dFdy(vPos);
  vec2 u = dFdx(q), v = dFdy(q);
  float s = u.x * v.y - v.x * u.y < 0. ? -1. : 1.;
  U = normalize((a * v.y - b * u.y) * s + vec3(1e-12));
  W = normalize((b * u.x - a * v.x) * s + vec3(0., 1e-12, 0.));
}
float range(float v, float a, float b, float c, float d) { return mix(c, d, clamp((v - a) / (b - a), 0., 1.)); }
// q: cloth, metres. fade: rubbed by the world, crest or hollow of a fold. edge: folded edges and seams
float worn(vec2 q, vec3 fade, float edge, float years) {
  float rub = fade.x, fold = fade.y * 2. - 1.;
  // dye goes in flecks along the twill line, broken by single threads
  vec2 d = vec2(q.x * .555 + q.y * .832, q.x * .832 - q.y * .555);
  vec4 cloud = grain(q * 3.25), wide = grain(q * vec2(1.8, 1.1)), ends = grain(vec2(q.x * 120., q.y * 34.)), fleck = grain(vec2(d.x * 17., d.y * 96.)), slant = grain(vec2(d.x * 5., d.y * 38.) + .37);
  float fine = (ends.r - .5) * .18 + (fleck.g - .5) * .44 + (slant.a - .5) * .13, drift = (cloud.b - .5) * .34 + (wide.a - .5) * .46;
  // hollows keep their blue, ridges lose it, and single threads tear the edge between the two
  float w = (.085 + .58 * rub) * (1. + .34 * min(fold, 0.) + drift);
  w += .27 * max(fold, 0.) * (.5 + .7 * rub) * (1. + 1.1 * fine);
  w *= 1. + .75 * fine;
  // what is rubbed most gives in first: a knee is pale in half a year, a yoke is not in two
  float w1 = max(0., (w + .27 * edge) * pow(max(years, 1e-4), mix(1.08, .56, smoothstep(.1, .75, rub)))) + .012;
  // a new pair has been sewn, pressed and folded: folded edges and the crests of folds have given a little, in flecks
  float touched = edge * edge * (.42 + .75 * fine) + smoothstep(.05, .75, fold) * (.13 + .30 * fine);
  return w1 + max(0., touched) * (1. - smoothstep(.0, .6, years));
}
// what a body and a wash press into the cloth: soft dents that no mesh is fine enough for
vec2 dents(vec2 q) { return (grain(q * 6.).rg - .5) * .07 + (grain(q * 23. + .3).ba - .5) * .025; }
// a lens opens for dark cloth. That is said about the dye, before any light falls on it: what lies in
// the shade of a fold stays as much darker than its crest as it is in the sun of the street
vec3 lift(vec3 dye, float on) { return dye * (1. + .9 * on * exp(-luma(dye) * 24.)); }
`;

export const CLOTH_FRAG = /* glsl */ `
in vec3 vPos, vNormal, vFade;
in vec2 vFlat;
in float vOpen;
flat in int vPiece;
out vec4 outColor;
uniform sampler2D uWords, uRelief;
uniform vec4 uReliefAt, uReliefCut, uYoke;
uniform float uDim, uWoven, uMirror[6], uRise, uRoll, uAway;
${SKIN}
void main() {
  vec3 V = normalize(cameraPosition - vPos), N = normalize(vNormal);
  float turned = uMirror[vPiece];
  vec2 q = vec2(vFlat.x * turned + .4137 * float(vPiece), vFlat.y);
  if (!gl_FrontFacing) {
    // inside: the pale side of the same twill, and less light the deeper you look
    Cloth c = reverse(q);
    float deep = max(0., 1.0 - vPos.y);
    vec3 col = cotton(vPos, -N, V, mix(c.color, indigo(.4), .22), .5, .75) * 1.7 * (.22 + .78 * exp(-deep * 9.));
    outColor = vec4(develop(col * uDim), 1.);
    return;
  }
  vec3 U, W;
  grainline(vFlat, U, W);
  // folds too small for the mesh
  vec2 r = vPiece < 4
    ? vec2((vFlat.x + (vPiece > 1 ? uReliefCut.x : 0.) - uReliefAt.x) / uReliefAt.z, (vFlat.y - uReliefAt.y) / uReliefAt.w * uReliefCut.y)
    : vec2((vFlat.x - uYoke.x) / uYoke.z, uReliefCut.y + (vFlat.y - uYoke.y) / uYoke.w * uReliefCut.z);
  r.y = (r.y + float(vPiece % 2)) * .5;
  vec2 steep = (vec2(texture(uRelief, vec2(r.x * .5, r.y)).r, texture(uRelief, vec2(r.x * .5 + .5, r.y)).r) - .5) * 2.;
  // the folds that stand on the shoe are pressed out as soon as the leg moves
  steep *= 1. - uAway * .85 * (1. - smoothstep(-.56, -.40, vFlat.y));

  vec3 rubbed = vFade;
  vec2 press = vec2(0);
  float edges = 0.;
  if (vPiece == 1 && vFlat.y > uRise - .29 && vFlat.y < uRise - .08 && uYears > .1) {
    // what lies in the pocket draws itself from inside. A phone is flat and hard: the cloth over it is
    // ironed smooth, and loses its dye along the edges and most of all at the corners
    vec2 at = vec2(.094 - vFlat.x, vFlat.y - uRise);
    const float e = .0010;
    vec3 d = carried(at);
    float h = bulge(at), grown = smoothstep(.22, .85, uYears), flat_ = smoothstep(.004, -.006, d.x) * grown;
    press = vec2(h - bulge(at + vec2(e, 0)), h - bulge(at + vec2(0, e))) / e * vec2(-1., 1.) * grown * .55;
    vec2 c = abs(mat2(.993, .118, -.118, .993) * (at - vec2(-.012, -.182))) / vec2(.0355, .0725);
    float corner = smoothstep(1.15, 1.95, c.x + c.y);
    // soft towards the middle, short towards the outside, and never the same strength all the way round
    vec3 line = smoothstep(vec3(.0062, .0026, .0034), vec3(0.), abs(d + vec3(.0026, .0006, .0010)));
    line *= line * (.35 + 1.0 * smoothstep(.34, .66, grain(at * 5.3).b));
    edges = grown * (line.x * (.15 + .26 * corner) + flat_ * .055 + line.y * .24 + line.z * .10);
    rubbed.xy = mix(rubbed.xy, vec2(.42, .5), flat_ * .8);
    steep *= 1. - flat_ * .85;
  }
  float w = worn(q, rubbed, 0., uYears);
  if (edges > 0.) {
    // the same twill breaks this line as any other
    vec2 t = vec2(q.x * .555 + q.y * .832, q.x * .832 - q.y * .555);
    w += edges * (.45 + 1.1 * smoothstep(.30, .72, grain(vec2(t.x * 17., t.y * 96.)).g * .7 + grain(q * 60.).b * .3));
  }
  if (vPiece < 4) {
    // where the visitor has rubbed the pair itself: columns round the leg, rows down it
    float share = clamp(1. - vFlat.x / .33, 0., 1.);
    float rubbed_ = texture(uBody, vec2(((vPiece < 2 ? 2. + 44. * share : 94. - 44. * share) / 96. + float(vPiece % 2)) * .5, (.3 - vFlat.y) / 1.06)).r;
    if (rubbed_ > 0.) w += rubbed_ * .85 * (.35 + 1.1 * smoothstep(.30, .72, grain(vec2((q.x * .555 + q.y * .832) * 17., (q.x * .832 - q.y * .555) * 96.)).g * .6 + grain(q * 60.).b * .4));
  }
  // where the visitor has rubbed the first screen
  vec2 k = q - uKnee;
  float words = 0., halo = 0.;
  if (vPiece == 1 && max(abs(k.x), abs(k.y)) < CLOSE_SIZE * .5) {
    w += texture(uClose, vec2(k.x, -k.y) / CLOSE_SIZE + .5).r * .95;
    if (uWoven > 0.) {
      float px = length(fwidth(q / PITCH));
      vec2 m = vec2(k.x, (floor(k.y / PICK) + .5) * PICK) / WORDS + .5;
      words = texture(uWords, m).r;
      words = mix(step(.5, words), words, smoothstep(.4, 1., px)) * uWoven;
      halo = smoothstep(.02, .30, texture(uWords, k / WORDS + .5, 4.2).r) * (1. - words) * uWoven;
    }
  }
  Cloth c = denim(q, w, words);
  c.color = mix(c.color, indigo(0.) * .55, halo * .86);
  c.tilt *= 1. - halo * .6;
  c.tilt += dents(q) * uRoll;
  N = normalize(N + (U * c.tilt.x * turned + W * c.tilt.y) - (U * (steep.x - press.x) + W * (steep.y - press.y)) * uRoll * mix(1.6, .8, min(1., uYears * 1.6)));
  // even at the bottom of a fold there is some street left to see
  float open = mix(1., .16 + .84 * vOpen, uRoll);
  outColor = vec4(develop(cotton(vPos, N, V, lift(c.color, uRoll), c.fuzz, sqrt(open)) * (.35 + .65 * open) * uDim), 1.);
}
`;

const METAL = /* glsl */ `
// copper sees the street: sky above, slabs below, the white wall and the low sun
vec3 copper(vec3 N, vec3 V, vec3 color, float open) {
  vec3 R = reflect(-V, N);
  // from below: lit slabs, the dark foot of the street, a bright strip of sky over the roofs, deep blue above
  float h = R.y, day = 1. - .93 * uNight;
  vec3 seen = mix(uBounce * .50, vec3(.085, .082, .082) * day, smoothstep(-.42, -.06, h));
  seen = mix(seen, uSky * 3.4 + vec3(.22, .20, .16) * day, smoothstep(.02, .17, h));
  seen = mix(seen, uSky * 1.15, smoothstep(.30, .92, h));
  // the white wall behind takes one side of the reflection
  seen = mix(seen, vec3(.62, .62, .60) * day * (.55 + .45 * smoothstep(-.3, .5, h)), smoothstep(.45, .80, -R.x) * .8);
  float s = max(dot(R, uSun), 0.);
  seen += uSunColor * (9. * pow(s, 120.) + 1.1 * pow(s, 14.));
  float f = pow(clamp(1. - dot(N, V), 0., 1.), 5.);
  return mix(color, vec3(1.), f * .7) * seen * (.12 + .88 * open * open);
}
`;
export const PART_FRAG = /* glsl */ `
in vec3 vPos, vNormal, vFade;
in vec2 vFlat;
in float vOpen, vEdge;
flat in int vKind;
out vec4 outColor;
uniform sampler2D uHide;
uniform float uDim;
${SKIN}
${METAL}
void main() {
  vec3 V = normalize(cameraPosition - vPos), N = normalize(vNormal), U, W;
  bool back = !gl_FrontFacing;
  if (back) N = -N;
  vec2 q = vFlat;
  grainline(q, U, W);
  float open = vOpen, fuzz = .5, years = uYears;
  vec3 color; vec2 tilt = vec2(0);
  // the printed size is covered by the satin label
  if (vKind == 6) discard;
  if (vKind == 0) {
    if (back) { Cloth c = reverse(q); color = c.color * .8; tilt = c.tilt; }
    else {
      Cloth c = denim(q, worn(q, vFade, vEdge, years) , 0.);
      color = c.color; tilt = c.tilt + dents(q);
      // four layers rub on their upper side: the ground between the lumps stays dark
      open *= 1. - .25 * vEdge * (1. - years);
    }
  } else if (vKind == 1) {
    // turned up: the pale side, and both edges of the cloth with the red thread in them
    Cloth c = reverse(vec2(-q.x, q.y));
    color = c.color * (1. + .10 * years); tilt = c.tilt; fuzz = .8;
    color = mix(color, vec3(.60, .61, .60), vEdge * .45 * years);
    float d = abs(q.x) + (grain(q * 40.).r - .5) * .0004;
    if (q.y > -.05) {
      vec3 edge = vec3(.63, .625, .60) * (.66 + .40 * smoothstep(-.7, .7, sin(d / .00036 * 3.14159))) * (.85 + .3 * grain(q * vec2(90., 900.)).r);
      edge = mix(edge, vec3(.40, .022, .018) * (.7 + .6 * grain(q * vec2(300., 1200.)).g), smoothstep(.0007, .0005, abs(d - .0060)));
      float tape = smoothstep(.0092, .0088, d);
      color = mix(color, edge, tape);
      open *= 1. - .6 * smoothstep(.0010, .0, d) - .3 * smoothstep(.0024, .0, d - .0090) * step(.0090, d);
    } else open *= .6;
  } else if (vKind == 4) {
    float r = length(q);
    vec4 n = grain(q * 85.), s = grain(q * 320.);
    float dirt = clamp((n.r - .42) * 1.7 + .30 * years, 0., 1.);
    color = mix(vec3(.62, .30, .165), vec3(.105, .052, .034), dirt);
    N = normalize(N + U * (s.r - .5) * .10 + W * (s.g - .5) * .10);
    // pressed into the cloth: where the rim goes under it is black
    color = mix(color, vec3(.022, .020, .024), smoothstep(.25, .95, vEdge));
    open *= 1. - .85 * vEdge;
    outColor = vec4(develop(copper(N, V, color, open) * mix(1., .5, dirt) * uDim), 1.);
    return;
  } else if (vKind == 5) {
    vec2 m = q * vec2(.074, .050);
    vec4 n = grain(m * 7.), pore = grain(m * 160.);
    // the noise is a square net: turned two ways and laid over itself it stops being one
    vec2 a = vec2(m.x * .80 - m.y * .60, m.x * .60 + m.y * .80), b = vec2(m.x * .33 - m.y * .94, m.x * .94 + m.y * .33);
    float crease = grain(a * 17.).g * .55 + grain(b * 43.).r * .30 + grain(a * 121.).b * .15;
    float cutIn = texture(uHide, q).r;
    vec2 e = vec2(1. / 512., 1. / 346.);
    vec2 slope = vec2(texture(uHide, q + vec2(e.x, 0)).r - cutIn, texture(uHide, q + vec2(0, e.y)).r - cutIn);
    color = mix(mix(vec3(.43, .225, .10), vec3(.60, .345, .175), n.r), mix(vec3(.11, .047, .018), vec3(.24, .105, .042), n.r), years * .72);
    color = mix(color, vec3(.10, .042, .018), cutIn * .62);
    color *= 1. - .5 * vEdge - .20 * smoothstep(.52, .70, crease);
    N = normalize(N + (U * slope.x + W * slope.y) * 1.3 + U * (pore.r - .5) * .30 + W * (pore.g - .5) * .30);
    vec3 c = cotton(vPos, N, V, color, .05, sqrt(open));
    vec3 H = normalize(uSun + V);
    c += uSunColor * pow(max(dot(N, H), 0.), 26.) * .10 * open * shaded(vPos, normalize(vNormal));
    outColor = vec4(develop(c * uDim), 1.);
    return;
  } else if (vKind == 9) {
    float red = smoothstep(.10, .06, abs(q.x - .62));
    color = mix(vec3(.60, .60, .585), vec3(.40, .022, .018), red) * (.72 + .4 * grain(q * vec2(3., 26.)).r);
    fuzz = .2;
  } else {
    // pocket bags and the back of the label: plain white cotton
    // unbleached, woven one over one, and darker where a hand and a belt have been
    vec2 w = q / .0009;
    float px = max(length(dFdx(w)), length(dFdy(w)));
    float plain = .5 + .5 * sin(w.x * 3.14159) * sin(w.y * 3.14159);
    color = vec3(.50, .485, .435) * (.80 + .3 * grain(q * 120.).r) * mix(1., .74 + .5 * plain, 1. - smoothstep(.4, 1.1, px)) * (.86 + .28 * grain(q * 9.).b) * (1. - .16 * years);
    open *= .6;
  }
  N = normalize(N + U * tilt.x + W * tilt.y);
  if (vKind == 0) color = lift(color, 1.);
  outColor = vec4(develop(cotton(vPos, N, V, color, fuzz, sqrt(open)) * (.35 + .65 * open) * uDim), 1.);
}
`;
export const STITCH_FRAG = /* glsl */ `
in vec3 vPos, vNormal;
in vec2 vThread;
in float vOpen, vTone, vDeep;
flat in int vKind;
out vec4 outColor;
uniform float uDim;
void main() {
  vec3 V = normalize(cameraPosition - vPos), N = normalize(vNormal);
  // tobacco thread on the seams, lemon on the pockets; both go pale with the cloth
  vec3 color = vKind == 3 ? mix(vec3(.80, .47, .095), vec3(.70, .47, .17), uYears * .5) : mix(vec3(.74, .345, .050), vec3(.66, .375, .115), uYears * .5);
  float px = fwidth(vThread.x) * 4.;
  float ply = mix(.92, .66 + .46 * (.5 + .5 * sin((vThread.x * 2. + vThread.y) * 12.566)), 1. - smoothstep(.3, 1., px));
  float end = 1. - .68 * smoothstep(.30, .5, abs(vThread.x - .5));
  color *= vTone * ply * end * 1.25;
  color = mix(vec3(.006, .008, .014), color, smoothstep(.15, .75, vDeep));
  vec3 c = cotton(vPos, N, V, color, .25, sqrt(vOpen)) * (.45 + .55 * vOpen);
  outColor = vec4(develop(c * uDim), 1.);
}
`;
