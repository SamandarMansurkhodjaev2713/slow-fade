/** Cloth and light, shared by everything that is drawn. Lengths are metres of cloth. */

export const COMMON = /* glsl */ `
precision highp float;
precision highp int;
uniform sampler2D uNoise;
uniform vec3 uSun, uSunColor, uSky, uBounce;
uniform float uSeason, uStroll, uTime, uShade;

// where words stand on the wall (pixels: left, bottom, right, top): fresh lime, no shade, no signs
uniform vec4 uCalm[2];
float calm(vec4 brush) {
  float m = 0.;
  for (int i = 0; i < 2; i++) {
    vec4 r = uCalm[i];
    if (r.z < r.x) continue;
    vec2 d = max(r.xy - gl_FragCoord.xy, gl_FragCoord.xy - r.zw);
    float wide = min(r.w - r.y, r.z - r.x) * .42 + 1.;
    // it was put on with a brush: the edge is torn along the strokes
    float far = length(max(d, 0.)) / wide + (brush.r - .5) * .9 + (brush.b - .5) * .4;
    m = max(m, 1. - smoothstep(.30, .95, far - .1 * step(d.x, 0.) * step(d.y, 0.)));
  }
  return m;
}

vec4 grain(vec2 p) { return texture(uNoise, p); }
float luma(vec3 c) { return dot(c, vec3(.2126, .7152, .0722)); }

// keeps hue in the highlights: the white wall must stay white and the red line red
vec3 develop(vec3 c) {
  float x = min(c.r, min(c.g, c.b));
  float offset = x < .08 ? x - 6.25 * x * x : .04;
  c -= offset;
  float peak = max(c.r, max(c.g, c.b));
  const float start = .8 - .04, d = 1. - start;
  if (peak > start) {
    float np = 1. - d * d / (peak + d - start);
    c *= np / peak;
    float g = 1. - 1. / (.15 * (peak - np) + 1.);
    c = mix(c, vec3(np), g);
  }
  c = clamp(c, 0., 1.);
  c = mix(c * 12.92, 1.055 * pow(c, vec3(1. / 2.4)) - .055, step(.0031308, c));
  return c + (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - .5) / 255.;
}
`;

export const DENIM = /* glsl */ `
const vec2 PITCH = vec2(.00043, .00054);

// one crossing of the 3x1 twill: height of the thread on top, and whether it is the blue one
vec2 weave(vec2 p, float woven) {
  p.x += (grain(vec2(p.x * .0137, p.y * .0021)).r - .5) * .55;
  p.y += (grain(vec2(p.x * .0023, p.y * .0171)).g - .5) * .4;
  vec2 c = floor(p), f = fract(p);
  float thick = .84 + .5 * (grain(vec2(c.x * .137, p.y * .0043)).b - .5);
  float k = mod(c.x - c.y, 4.);
  // letters are satin: the white thread floats over seven and dives under one
  float satin = mod(c.x + 3. * c.y, 8.);
  bool warp = woven > .5 ? satin < .5 : k > .5;
  float u = (f.x - .5) / thick * 2., v = (f.y - .5) * 2., a;
  if (warp) {
    float run = woven > .5 ? .5 : (3. - k + f.y) / 3.;
    a = sqrt(max(0., 1. - u * u)) * (.60 + .40 * sin(3.14159 * clamp(run, 0., 1.)));
  } else {
    float run = woven > .5 ? (satin - 1. + f.x) / 7. : f.x;
    float e = sin(3.14159 * clamp(run, 0., 1.));
    a = sqrt(max(0., 1. - v * v * 1.1)) * (woven > .5 ? .86 + .18 * e : .30 + .24 * e);
  }
  // cotton is hairy: fibres lie along the thread and catch light one by one
  vec4 fibre = grain(warp ? vec2(p.x * .17 + p.y * .021, p.y * .034) : vec2(p.x * .034, p.y * .17 + p.x * .021));
  a += (fibre.r - .5) * .24 + (fibre.a - .5) * .12;
  return vec2(a, warp ? 1. : 0.);
}

// from the skin of a rope-dyed thread to its white middle
vec3 indigo(float w) {
  const vec3 raw = vec3(.0095, .0135, .029), deep = vec3(.021, .035, .076), mid = vec3(.075, .118, .200), pale = vec3(.225, .295, .390), core = vec3(.560, .610, .650);
  w = clamp(w, 0., 1.);
  return w < .22 ? mix(raw, deep, w / .22) : w < .48 ? mix(deep, mid, (w - .22) / .26) : w < .76 ? mix(mid, pale, (w - .48) / .28) : mix(pale, core, (w - .76) / .24);
}

struct Cloth { vec3 color; vec2 tilt; float fuzz; };

/** q: metres of cloth, y up. wear: 0 raw, 1 white. woven: 1 where the weft floats and draws letters. */
Cloth denim(vec2 q, float wear, float woven) {
  vec2 p = q / PITCH;
  float px = max(length(dFdx(p)), length(dFdy(p)));
  float near = 1. - smoothstep(.28, .62, px);
  float mid = 1. - smoothstep(1.1, 2.4, px);
  Cloth o;
  // uneven yarn: long vertical streaks at several widths, the reason old denim falls in lines
  // uneven yarn: short soft slubs, never long enough to read as stripes
  float streak = (grain(vec2(q.x * 41., q.y * 9.)).r - .5) * .5 + (grain(vec2(q.x * 170., q.y * 21.)).g - .5) * .5 * (1. - smoothstep(1.4, 5., px));
  float cloud = grain(q * 4.1).b - .5;
  float w = wear + streak * (.03 + .16 * wear) + cloud * .10 * wear;
  float diag = 0.;
  if (mid > 0.) {
    float k = fract((p.x - p.y) / 4.);
    diag = (smoothstep(0., .22, k) - smoothstep(.78, 1., k)) * mid * (1. - near);
  }
  vec3 skin = indigo(w + diag * .05 * smoothstep(0., .3, wear));
  const vec3 weft = vec3(.56, .58, .60);
  vec3 stained = mix(vec3(.10, .14, .22), weft, smoothstep(.05, .7, wear) * .75 + .08);
  // the wrong side: white floats in slanted ribs with blue specks between them
  vec3 wrong = mix(weft * .66, mix(weft, indigo(.42), .62) * .55, (1. - diag) * mid) * (.90 + .25 * streak);
  o.color = mix(skin * (.80 + .16 * diag) + stained * .035, wrong, woven);
  o.tilt = vec2(0);
  o.fuzz = .5;
  if (near > 0.) {
    const float e = .16;
    vec2 h = weave(p, woven);
    float hx = weave(p + vec2(e, 0), woven).x, hy = weave(p + vec2(0, e), woven).x;
    // rubbing takes the crowns first; the valleys keep their blue for years
    float local = w * (.30 + .95 * smoothstep(.15, .95, h.x)) + (h.x - .62) * .16 * smoothstep(0., .12, wear);
    float shade = .16 + .84 * smoothstep(-.05, .82, h.x);
    vec3 blue = indigo(local) * shade * 1.25 * (1. + woven * 3.);
    vec3 white = mix(mix(vec3(.10, .13, .20), weft, .16 + .69 * smoothstep(0., .6, wear)), vec3(.86, .87, .86), woven) * shade;
    vec3 c = mix(white, blue, h.y);
    o.color = mix(o.color, c, near);
    o.tilt = (vec2(h.x - hx, h.x - hy) / e) * .85 * near;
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
  return lit / 12.;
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
  return 1. - mix(twig, full, uSeason) * .86 * uShade;
}
`;
