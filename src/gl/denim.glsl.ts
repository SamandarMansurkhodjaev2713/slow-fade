/** Cloth and light, shared by everything that is drawn. Lengths are metres of cloth. */

export const COMMON = /* glsl */ `
precision highp float;
precision highp int;
uniform sampler2D uNoise;
uniform vec3 uSun, uSunColor, uSky, uBounce;
uniform float uSeason, uStroll, uTime, uShade, uMilk, uNight, uWindow;

// where words stand on the wall (pixels: left, bottom, right, top): fresh lime, no shade, no signs
uniform vec4 uCalm[2];
uniform vec2 uFresh; // how much of each patch has been painted
float calm(vec4 brush, float hair) {
  float m = 0.;
  for (int i = 0; i < 2; i++) {
    vec4 r = uCalm[i];
    if (r.z < r.x) continue;
    vec2 d = max(r.xy - gl_FragCoord.xy, gl_FragCoord.xy - r.zw);
    float wide = min(r.w - r.y, r.z - r.x) * .42 + 1.;
    // it was put on with a wide dry brush, stroke under stroke: each one ends at a place of its own, and
    // towards the end the bristles run out of lime one after the other
    float dry = max(d.x, 0.) / wide - .60 - (brush.r - .5) * .50, low = max(d.y, 0.) / wide - .34 - (brush.g - .5) * .30;
    float run = smoothstep(-.34, .16, dry), side = smoothstep(-0.2, 0.02, low);
    float left = 1. - max(run, side) - (1. - uFresh[i]) * 1.5;
    m = max(m, smoothstep(-.09, .09, left - (hair * .92 + .04)) * step(.001, left));
  }
  return m;
}

float chance(float n) { return fract(sin(n * 12.9898 + 4.1414) * 43758.5453); }
float chance(vec2 n) { return fract(sin(dot(n, vec2(12.9898, 78.233)) + 4.1414) * 43758.5453); }
// long uneven dashes side by side, each beginning at a place of its own. They never repeat
float fibre(vec2 p) {
  float x = floor(p.x), t = p.x - x, sum = 0.;
  t = t * t * (3. - 2. * t);
  for (int i = 0; i < 2; i++) {
    float c = x + float(i), y = p.y + chance(c) * 7., k = floor(y), u = y - k;
    sum += mix(chance(vec2(c, k)), chance(vec2(c, k + 1.)), u * u * (3. - 2. * u)) * (i == 0 ? 1. - t : t);
  }
  return sum - .5;
}
vec4 grain(vec2 p) { return texture(uNoise, p); }
// the same without corners between its points: a thread that swells may not show facets
vec4 soft(vec2 p) { p = p * 256. + .5; vec2 f = fract(p); return grain((floor(p) + f * f * (3. - 2. * f) - .5) / 256.); }
// pow of a number below nothing is no number at all, and one such point spreads into black squares
float square(float x) { return x * x; }
float luma(vec3 c) { return dot(c, vec3(.2126, .7152, .0722)); }

// keeps hue in the highlights: the white wall must stay white and the red line red
vec3 develop(vec3 c) {
  // whatever went wrong in one point stays in that point
  if ((floatBitsToUint(c.r + c.g + c.b) & 0x7f800000u) == 0x7f800000u) c = vec3(.03);
  float x = min(c.r, min(c.g, c.b));
  float offset = x < .08 ? x - 6.25 * x * x : .04;
  // but black cotton is not a hole: a little of the haze is left in it
  offset *= .45;
  c -= offset;
  float peak = max(c.r, max(c.g, c.b));
  const float start = .8 - .04, d = 1. - start;
  if (peak > start) {
    float np = 1. - d * d / (peak + d - start);
    c *= np / peak;
    float g = 1. - 1. / (.15 * (peak - np) + 1.);
    c = mix(c, vec3(np), g);
  }
  // the white middle of a thread, and the white wall that comes out of it
  c = mix(clamp(c, 0., 1.), vec3(.80, .825, .85), uMilk);
  c = mix(c * 12.92, 1.055 * pow(c, vec3(1. / 2.4)) - .055, step(.0031308, c));
  return c + (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - .5) / 255.;
}
`;

export const DENIM = /* glsl */ `
const vec2 PITCH = vec2(.00043, .00054);

// letters are drawn by a weft half as thick, two picks to every pick of the ground
const float PICK = .00027;

// letters are satin: fine white threads lie side by side, plump and not quite even, and every eighth
// crossing a blue one comes up like the prick of a pin. Height, and how blue it is
vec2 satin(vec2 p) {
  vec2 w = vec2(p.x, p.y * 2.);
  float line = floor(w.y);
  w.y += (grain(vec2(w.x * .017, line * .137)).r - .5) * .34;
  vec2 c = floor(w), f = fract(w);
  vec4 own = grain(vec2(w.x * .009 + c.y * .31, c.y * .173));
  float v = (f.y - .5) * 2. / (.90 + .26 * own.g);
  float round = sqrt(max(0., 1. - v * v));
  float k = mod(c.x + 3. * c.y + floor(own.b * 3.), 8.);
  float run = sin(3.14159 * clamp((k - .5 + f.x) / 7.5, 0., 1.));
  vec4 fibre = grain(vec2(w.x * .030 + w.y * .09, w.y * .21));
  float white = round * (.70 + .22 * run) + (fibre.r - .5) * .30 + (fibre.a - .5) * .12;
  float u = (f.x - .5) * 2.;
  float pin = k < .5 ? smoothstep(1.05, .55, length(vec2(u, (f.y - .5) * 1.5))) : 0.;
  return vec2(mix(white, .42 + .2 * sqrt(max(0., 1. - u * u)), pin), pin * .8);
}

/** The thread that lies on top at one place of the cloth. */
struct Yarn {
  float high;
  bool warp;
  vec2 tilt;
  float round, run, id, own; // across its back from edge to edge, along it, which one, how dark it was dyed
};
// Every thread is a rope of its own. It goes over three and dives under the fourth, swells and thins,
// and is hidden wherever a neighbour lies higher: no thread ends at the edge of a square
Yarn crossing(vec2 p) {
  p.x += (soft(vec2(p.x * .0137, p.y * .0021)).r - .5) * .9;
  p.y += (soft(vec2(p.x * .0023, p.y * .0171)).g - .5) * .7;
  Yarn top = Yarn(-.55, true, vec2(0), 1., 0., 0., .5);
  vec2 cell = floor(p), side = sign(p - cell - .5);
  for (int i = 0; i < 2; i++) {
    float c = cell.x + float(i) * side.x, own = chance(c);
    vec4 slub = soft(vec2(c * .1371 + .013, p.y * .0016));
    float a = mod(p.y - .5 + (own - .5) * .5 - c + 2., 4.) - 2., d = abs(a), t = clamp((d - .16) / .86, 0., 1.);
    float up = t * t * (3. - 2. * t), wide = (.53 + .30 * (slub.b - .5)) * mix(.52, 1.20, up);
    float u = (p.x - c - .5 - (slub.g - .5) * .34) / wide;
    if (abs(u) < 1.) {
      float z = mix(-.95, .22, up) + .20 * sin(d * .7854) + .64 * sqrt(1. - u * u);
      if (z > top.high) top = Yarn(z, true, vec2(u * 1.05, -sign(a) * (17. * t * t * (1. - t) * (1. - t) + .22 * cos(d * .7854))), u, p.y, own, slub.a);
    }
  }
  for (int i = 0; i < 2; i++) {
    float r = cell.y + float(i) * side.y, own = chance(r + .5);
    vec4 slub = soft(vec2(p.x * .0016, r * .1173 + .41));
    float a = mod(p.x - .5 - r + 2., 4.) - 2., d = abs(a), t = clamp((d - .30) / .66, 0., 1.);
    float up = 1. - t * t * (3. - 2. * t), wide = (.47 + .20 * (slub.r - .5)) * mix(.8, 1.04, up);
    float v = (p.y - r - .5 - (slub.b - .5) * .22) / wide;
    if (abs(v) < 1.) {
      float z = mix(-.9, -.08, up) + .46 * sqrt(1. - v * v);
      if (z > top.high) top = Yarn(z, false, vec2(sign(a) * 17. * t * t * (1. - t) * (1. - t), v * .95), v, p.x, own, slub.a);
    }
  }
  return top;
}
// hairs climb round a thread on a slant, and every few of them lie together
vec2 ply(Yarn y, float near, inout vec2 tilt) {
  float theta = asin(clamp(y.round, -1., 1.)), climb = theta * .62 + y.run * (y.warp ? .62 : .74) + y.id * 3.;
  vec4 a = grain(vec2(climb * .23, y.run * .013 + y.id * 3.1)), b = grain(vec2(climb * .71, y.run * .034 - y.id * 1.7));
  float lie = abs(fract(climb + (a.g - .5) * .5) - .5) * 2., groove = mix(1., smoothstep(.0, .42, lie), near);
  float hair = ((a.r - .5) * .9 + (b.r - .5) * .8) * near;
  float roll = (lie - .5) * .45 * (1. - groove) + hair * .5;
  tilt += y.warp ? vec2(roll, 0.) : vec2(0., roll);
  return vec2(groove, hair);
}

// from the skin of a rope-dyed thread to its white middle
vec3 indigo(float w) {
  const vec3 raw = vec3(.0112, .0152, .0265), deep = vec3(.0150, .0225, .0420), blue = vec3(.0300, .0475, .0830), mid = vec3(.0880, .1320, .2000), pale = vec3(.2350, .2920, .3560), core = vec3(.5100, .5300, .5300);
  w = clamp(w, 0., 1.);
  return w < .16 ? mix(raw, deep, w / .16) : w < .34 ? mix(deep, blue, (w - .16) / .18) : w < .55 ? mix(blue, mid, (w - .34) / .21) : w < .76 ? mix(mid, pale, (w - .55) / .21) : mix(pale, core, (w - .76) / .24);
}

struct Cloth { vec3 color; vec2 tilt; float fuzz; };

/** The wrong side: the same crossings seen from behind, three white threads to one blue. */
Cloth reverse(vec2 q) {
  vec2 p = vec2(-q.x, q.y) / PITCH;
  float px = max(length(dFdx(p)), length(dFdy(p)));
  float near = 1. - smoothstep(.34, .85, px), mid = 1. - smoothstep(1.1, 2.4, px), afar = smoothstep(.8, 1.8, px), glint = 0.;
  float k = fract((p.x - p.y) / 4.);
  float rib = (smoothstep(0., .25, k) - smoothstep(.75, 1., k)) * mid;
  float slub = grain(vec2(q.x * 9., q.y * 170.)).g - .5, soil = grain(q * 6.).b;
  if (afar > 0.) {
    float f = exp2(floor(log2(1. / (34. * px * PITCH.x)) + .5));
    glint = (grain(vec2(dot(q, vec2(-.62, .78)) * .11, dot(q, vec2(.78, .62))) * f).g - .5) * afar;
  }
  Cloth o;
  o.color = mix(vec3(.070, .092, .136), vec3(.310, .330, .350), mix(.76, .30 + .90 * rib, mid)) * (.92 + .5 * slub + .45 * glint) * (.86 + .26 * soil);
  o.tilt = vec2(0); o.fuzz = .9;
  if (near > 0.) {
    // the same crossings seen from behind: white floats lie across, and blue shows where one comes up
    Yarn y = crossing(p.yx);
    vec2 tilt = y.tilt;
    float fine = 1. - smoothstep(.07, .20, px);
    vec2 spin = vec2(1., 0.);
    if (fine > 0.) spin = ply(y, fine, tilt);
    float shade = .16 + .84 * smoothstep(-.50, .98, y.high * (.8 + .2 * spin.x) + spin.y * .12);
    vec3 thread = y.warp ? vec3(.385, .40, .405) * (.82 + .34 * y.own) * (1. + spin.y * .3) : indigo(.16 + .3 * y.own) * 1.3;
    o.color = mix(o.color, thread * shade, near);
    o.tilt = vec2(-tilt.y, tilt.x) * .62 * near;
  }
  return o;
}

const float BLUE = .96, PALE = .78;
/** q: metres of cloth, y up. wear: 0 raw, 1 white. woven: 1 where the weft floats and draws letters. */
Cloth denim(vec2 q, float wear, float woven) {
  vec2 p = q / PITCH;
  float px = max(length(dFdx(p)), length(dFdy(p)));
  float near = 1. - smoothstep(.24, .50, px);
  float mid = 1. - smoothstep(1., 2., px);
  float afar = smoothstep(.26, .62, px);
  Cloth o;
  // uneven yarn: short soft slubs, never long enough to read as stripes
  vec4 slubs = grain(vec2(q.x * 57., q.y * 19.));
  float streak = (slubs.r - .5) * .32, cloud = grain(q * 4.1).b - .5, salt = 0.;
  // From one thread in a pixel on single ones cannot be seen, but their unevenness can: an upright hatch
  // of darker and paler blue, and white dust that lies along the ribs. Both are taken as fine as the
  // screen can show them and never finer, so nothing crawls when the pair walks
  if (afar > 0.) {
    float fit = log2(1.05 * px * PITCH.x), whole = floor(fit), part = fit - whole, f = exp2(-whole);
    vec2 warp = vec2(q.x, q.y * .085) * f, rib = vec2(dot(q, vec2(.78, -.62)), dot(q, vec2(.62, .78)) * .21) * f;
    streak = streak * (1. - .5 * afar) + mix(fibre(warp), fibre(warp * .5 + 71.), part) * .80 * afar;
    salt = mix(fibre(rib + 13.), fibre(rib * .5 + 37.), part) * .90 * afar;
  }
  float w = wear + streak * (.03 + .16 * wear) + cloud * .10 * wear;
  // the ribs: a white pick looks out between two blue floats, and the next one beside it a step higher
  float phase = (p.x - p.y) * 1.5708 - 3.1416 + (slubs.g - .5) * 1.4, rib = (1. - near) * mid * clamp(.60 + 1.7 * salt + 1.1 * streak, .06, 1.1);
  float dust = clamp(.18 * (1. - .95 * cos(phase) * rib + 1.5 * salt), 0., 1.);
  float gone = smoothstep(0., .6, wear);
  // what the threads below give back when they are too small to be seen one by one
  vec3 blue = indigo(w * (1.03 + .16 * cos(phase) * rib)) * BLUE * (1. + streak * 1.1 + cloud * .25) * (1. + .22 * cos(phase) * rib);
  vec3 pale = mix(vec3(.080, .105, .165), vec3(.60, .605, .59), .03 + .80 * gone) * PALE * (1. + streak * .5);
  o.color = mix(mix(blue, pale, dust), vec3(.46, .475, .49), woven);
  o.tilt = (vec2(.72, -.69) * (sin(phase) * rib * .42 + salt * .07) + vec2(streak * .10, 0.)) * (1. - woven);
  o.fuzz = .5;
  if (near > 0.) {
    vec3 c; vec2 tilt;
    if (woven > .5) {
      const float e = .16;
      vec2 h = satin(p);
      float shade = .34 + .66 * smoothstep(-.05, .82, h.x);
      c = mix(vec3(.86, .87, .86), indigo(.40) * 1.6, h.y) * shade;
      tilt = vec2(h.x - satin(p + vec2(e, 0)).x, h.x - satin(p + vec2(0, e)).x) / e * .85;
    } else {
      Yarn y = crossing(p);
      tilt = y.tilt;
      float fine = 1. - smoothstep(.07, .20, px);
      vec2 spin = vec2(1., 0.);
      if (fine > 0.) spin = ply(y, fine, tilt);
      // rubbing takes the crowns first; where a thread dives it keeps its blue for years
      float crown = y.high * (.80 + .20 * spin.x) + spin.y * .12;
      float shade = .07 + .93 * smoothstep(-.50, .98, crown);
      shade *= (shade * .35 + .65) * mix(1., .52 + .55 * spin.x, .75);
      if (y.warp) c = indigo(w * (.16 + 1.08 * smoothstep(.25, 1.05, crown)) + (.02 + .10 * w) * (y.own - .5) + spin.y * .16 * smoothstep(0., .2, wear)) * 1.42 * (.66 + .68 * y.own) * (1. + spin.y * .45);
      else c = mix(vec3(.080, .105, .165), vec3(.60, .605, .59), .03 + .80 * smoothstep(0., .6, wear)) * (1. + spin.y * .45) * (.80 + .40 * y.own) * 1.25;
      c *= shade;
    }
    o.color = mix(o.color, c, near);
    o.tilt = mix(o.tilt, tilt * .72, near);
  }
  return o;
}
`;

export const LIGHT = /* glsl */ `
uniform sampler2D uShadow;
uniform mat4 uShadowMatrix;
uniform float uHasShadow;

const vec2 DISC[12] = vec2[12](vec2(-.326, -.406), vec2(-.840, -.074), vec2(-.696, .457), vec2(-.203, .621), vec2(.962, -.195), vec2(.473, -.480), vec2(.519, .767), vec2(.185, -.893), vec2(.507, .064), vec2(.896, .412), vec2(-.322, -.933), vec2(-.792, -.598));

// the farther the cloth is from what it shades, the softer the edge: the sun has a width
float shaded(vec3 pos, vec3 n) {
  if (uHasShadow < .5) return 1.;
  vec4 s = uShadowMatrix * vec4(pos + n * .004, 1.);
  if (any(lessThan(s.xy, vec2(.002))) || any(greaterThan(s.xy, vec2(.998)))) return 1.;
  float a = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) * 6.2832;
  mat2 r = mat2(cos(a), sin(a), -sin(a), cos(a));
  float depth = s.z - .0012, sum = 0., hits = 0.;
  for (int i = 0; i < 6; i++) {
    float d = texture(uShadow, s.xy + r * DISC[i * 2] * .018).r;
    if (d < depth) { sum += d; hits++; }
  }
  if (hits < .5) return 1.;
  float wide = clamp((depth - sum / hits) * .055, .0012, .02);
  float lit = 0.;
  for (int i = 0; i < 12; i++) lit += step(depth, texture(uShadow, s.xy + r * DISC[i] * wide).r);
  if (lit < .5 || lit > 11.5 || wide < .003) return lit / 12.;
  // only the soft edge itself is looked at more closely: with few looks it falls apart into dots
  vec2 v = r * vec2(1., 0.);
  const mat2 GOLD = mat2(-.73736888, .67549029, -.67549029, -.73736888);
  for (int i = 0; i < 28; i++) {
    lit += step(depth, texture(uShadow, s.xy + v * sqrt((float(i) + .5) / 28.) * wide).r);
    v = GOLD * v;
  }
  return lit / 40.;
}

// trees across the road. Their shade slides past as the pair walks, and thins out by winter
float leaves(vec3 pos) {
  float t = (4.6 - pos.y) / uSun.y;
  vec2 p = vec2(pos.x + uSun.x * t, pos.z + uSun.z * t - uStroll);
  p += .05 * vec2(sin(uTime * .7 + p.y), cos(uTime * .5 + p.x));
  float crown = grain(p * .021 + .31).r * .62 + grain(p * .057).b * .38;
  float leaf = grain(p * .16).g * .6 + grain(p * .43).a * .4;
  float full = smoothstep(.47, .60, crown) * smoothstep(.40, .58, leaf);
  float twig = smoothstep(.52, .6, crown) * (1. - smoothstep(.015, .06, abs(grain(p * vec2(.07, .16)).r - .5))) * .55;
  return 1. - mix(twig, full, uSeason) * .68 * uShade * (1. - uNight);
}
`;
