/** The pair hangs on a table of points: the first half holds places and open sky, the second normals. */
const ON = /* glsl */ `
uniform sampler2D uPoints;
uniform int uRows;
uniform float uYaw;
uniform vec3 uStand;
uniform float uTime, uRoll;
const int ACROSS = 128;
vec4 cell(uint i, int row) { int k = int(i); return texelFetch(uPoints, ivec2(k % ACROSS, k / ACROSS + row), 0); }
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
  vec4 a = cell(on.x, 0), b = cell(on.y, 0), c = cell(on.z, 0), o = a * w.x + b * w.y + c * w.z;
  vec3 n = normalize(cell(on.x, uRows).xyz * w.x + cell(on.y, uRows).xyz * w.y + cell(on.z, uRows).xyz * w.z);
  vec3 t = b.xyz - a.xyz; t = normalize(t - n * dot(t, n));
  return Floor(o.xyz, t, cross(n, t), n, o.w);
}
`;

export const CLOTH_VERT = /* glsl */ `
${ON}
in uint point, piece;
in vec2 flat2;
in vec4 fade;
out vec3 vPos, vNormal, vFade;
out vec2 vFlat;
out float vOpen;
flat out int vPiece;
void main() {
  vec4 p = cell(point, 0);
  vPos = street(p.xyz);
  vNormal = turn(cell(point, uRows).xyz);
  vOpen = p.w; vFade = fade.xyz; vFlat = flat2; vPiece = int(piece);
  send(vPos);
}
`;
export const PART_VERT = /* glsl */ `
${ON}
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
  vPos = street(f.o + m * (off.xyz * 1e-5));
  vNormal = turn(m * normal.xyz);
  vOpen = f.open; vFade = fade.xyz; vFlat = flat2; vEdge = edge; vKind = int(kind);
  send(vPos);
}
`;
/** position: along the stitch 0..1, round it 0..1. */
export const STITCH_VERT = /* glsl */ `
${ON}
in uvec4 on, look;
in vec4 share, off, along, up;
out vec3 vPos, vNormal;
out vec2 vThread;
out float vOpen, vTone, vDeep;
flat out int vKind;
void main() {
  Floor f = floor_(on.xyz, share.xy);
  mat3 m = mat3(f.t, f.b, f.n);
  vec3 t = normalize(m * along.xyz), n = m * up.xyz, s = normalize(cross(n, t)), u = cross(t, s);
  float len = float(look.x) / 4e4, x = position.x, a = position.y * 6.28318;
  float r = len < .0027 ? .00036 : .00052;
  float arch = pow(sin(3.14159 * clamp(x, .001, .999)), .6), thick = r * (.5 + .5 * arch);
  vec3 ring = s * cos(a) * 1.12 + u * sin(a);
  // the thread bites into the cloth: its lower half is spread into the shade that lies along both sides
  float bite = step(sin(a), -.3);
  vDeep = 1. - bite;
  ring += bite * (s * sign(cos(a)) * 1.35 + u * .72);
  vec3 p = f.o + m * (off.xyz * 1e-5) + t * (x - .5) * len + u * (arch - .82) * r * 1.5 + ring * thick;
  vPos = street(p);
  vNormal = turn(ring);
  vThread = vec2(x, position.y);
  vOpen = f.open; vTone = float(look.y) / 127.; vKind = int(look.z);
  send(vPos);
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
  vec4 cloud = grain(q * 3.25), wide = grain(q * vec2(1.8, 1.1)), ends = grain(vec2(q.x * 96., q.y * 11.)), fleck = grain(vec2(d.x * 22., d.y * 88.));
  float fine = (ends.r - .5) * .42 + (fleck.g - .5) * .50, drift = (cloud.b - .5) * .34 + (wide.a - .5) * .46;
  // a ridge whitens only at its very top; where the edge runs out the twill breaks it into flecks
  float top = clamp((fold + fine * .5 - .05) / .80, 0., 1.), low = min(fold, 0.);
  float w = (.14 + rub * .50) * (1. + drift + fine * .75) * (1. + .34 * low) + top * top * (3. - 2. * top) * (.16 + .14 * rub) + edge * (.75 + .5 * cloud.r) * .36;
  return max(0., w * years) + .014;
}
// what a body and a wash press into the cloth: soft dents that no mesh is fine enough for
vec2 dents(vec2 q) { return (grain(q * 6.).rg - .5) * .07 + (grain(q * 23. + .3).ba - .5) * .025; }
// a lens opens for dark cloth: raw indigo is blue in the shade too, not a hole in the picture
vec3 lift(vec3 c, float on) { return c * (1. + 1.35 * on * exp(-luma(c) * 24.)); }
`;

export const CLOTH_FRAG = /* glsl */ `
in vec3 vPos, vNormal, vFade;
in vec2 vFlat;
in float vOpen;
flat in int vPiece;
out vec4 outColor;
uniform sampler2D uWords, uRelief;
uniform vec4 uReliefAt, uReliefCut, uYoke;
uniform float uDim, uWoven, uMirror[6], uRise, uRoll;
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
  vec2 steep = (vec2(texture(uRelief, vec2(r.x * .5, r.y)).r, texture(uRelief, vec2(r.x * .5 + .5, r.y)).r) - .5) * 2.;

  float w = worn(q, vFade, 0., uYears);
  vec2 press = vec2(0);
  if (vPiece == 1 && vFlat.y > uRise - .29 && vFlat.y < uRise - .08 && uYears > .1) {
    // what lies in the pocket draws itself from inside
    vec2 at = vec2(.094 - vFlat.x, vFlat.y - uRise);
    const float e = .0014;
    float h = carried(at);
    press = vec2(h - carried(at + vec2(e, 0)), h - carried(at + vec2(0, e))) / e;
    float grown = smoothstep(.12, .5, uYears), line = clamp(length(press) * .6, 0., 1.);
    vec4 g = grain(q * 11.), t = grain(vec2(q.x * 60., q.y * 9.));
    w += grown * (line * .30 * smoothstep(.25, .7, g.r) * (.6 + .8 * t.g) + h * 13.);
    press = press * vec2(-1., 1.) * grown * .8;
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
  N = normalize(N + (U * c.tilt.x * turned + W * c.tilt.y) - (U * (steep.x - press.x) + W * (steep.y - press.y)) * uRoll * .8);
  float open = mix(1., vOpen, uRoll);
  outColor = vec4(develop(lift(cotton(vPos, N, V, c.color, c.fuzz, sqrt(open)) * (.35 + .65 * open), uRoll) * uDim), 1.);
}
`;

const METAL = /* glsl */ `
// copper sees the street: sky above, slabs below, the white wall and the low sun
vec3 copper(vec3 N, vec3 V, vec3 color, float open) {
  vec3 R = reflect(-V, N);
  vec3 seen = mix(uBounce * .42, uSky * 1.7, smoothstep(-.15, .35, R.y)) + vec3(.8, .8, .78) * smoothstep(.2, .7, -R.x) * .6;
  seen += uSunColor * 5. * pow(max(dot(R, uSun), 0.), 34.);
  float f = pow(1. - max(dot(N, V), 0.), 5.);
  return color * (seen + uSunColor * max(dot(N, uSun), 0.) * .35) * (1. + f) * (.35 + .65 * open);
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
    N = normalize(N + U * (s.r - .5) * .16 + W * (s.g - .5) * .16);
    outColor = vec4(develop(copper(N, V, color, open) * mix(1., .5, dirt) * uDim), 1.);
    return;
  } else if (vKind == 5) {
    vec2 m = q * vec2(.074, .050);
    vec4 n = grain(m * 7.), pore = grain(m * 160.), crease = grain(m * vec2(31., 26.));
    float cutIn = texture(uHide, q).r;
    vec2 e = vec2(1. / 512., 1. / 346.);
    vec2 slope = vec2(texture(uHide, q + vec2(e.x, 0)).r - cutIn, texture(uHide, q + vec2(0, e.y)).r - cutIn);
    color = mix(mix(vec3(.43, .225, .10), vec3(.60, .345, .175), n.r), mix(vec3(.11, .047, .018), vec3(.24, .105, .042), n.r), years * .72);
    color = mix(color, vec3(.10, .042, .018), cutIn * .62);
    color *= 1. - .5 * vEdge - .28 * smoothstep(.55, .78, crease.g);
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
    color = vec3(.55, .545, .52) * (.80 + .3 * grain(q * 120.).r);
    open *= .55;
  }
  N = normalize(N + U * tilt.x + W * tilt.y);
  vec3 lit = cotton(vPos, N, V, color, fuzz, sqrt(open)) * (.35 + .65 * open);
  outColor = vec4(develop((vKind == 0 ? lift(lit, 1.) : lit) * uDim), 1.);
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
