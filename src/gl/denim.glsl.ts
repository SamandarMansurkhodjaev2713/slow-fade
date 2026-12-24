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
float calm(vec4 brush) {
  float m = 0.;
  for (int i = 0; i < 2; i++) {
    vec4 r = uCalm[i];
    if (r.z < r.x) continue;
    vec2 d = max(r.xy - gl_FragCoord.xy, gl_FragCoord.xy - r.zw);
    float wide = min(r.w - r.y, r.z - r.x) * .42 + 1.;
    // it was put on with a brush: the edge is torn along the strokes
    float far = length(max(d, 0.)) / wide + (brush.r - .5) * .9 + (brush.b - .5) * .4 + (1. - uFresh[i]) * 1.5;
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

// one crossing: height of the thread on top, and how blue it is
vec2 weave(vec2 p, float woven) {
  if (woven > .5) {
    // satin: fine white threads lie side by side, plump and not quite even, and every eighth crossing
    // a blue one comes up like the prick of a pin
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
  p.x += (grain(vec2(p.x * .0137, p.y * .0021)).r - .5) * .55;
  p.y += (grain(vec2(p.x * .0023, p.y * .0171)).g - .5) * .4;
  vec2 c = floor(p), f = fract(p);
  float thick = .84 + .5 * (grain(vec2(c.x * .137, p.y * .0043)).b - .5);
  float k = mod(c.x - c.y, 4.);
  bool warp = k > .5;
  float u = (f.x - .5) / thick * 2., v = (f.y - .5) * 2., a;
  if (warp) a = sqrt(max(0., 1. - u * u)) * (.60 + .40 * sin(3.14159 * clamp((3. - k + f.y) / 3., 0., 1.)));
  else a = sqrt(max(0., 1. - v * v * 1.1)) * (.30 + .24 * sin(3.14159 * f.x));
  // cotton is hairy: fibres lie along the thread and catch light one by one
  vec4 fibre = grain(warp ? vec2(p.x * .17 + p.y * .021, p.y * .034) : vec2(p.x * .034, p.y * .17 + p.x * .021));
  a += (fibre.r - .5) * .24 + (fibre.a - .5) * .12;
  return vec2(a, warp ? 1. : 0.);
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
  float near = 1. - smoothstep(.34, .85, px), mid = 1. - smoothstep(1.1, 2.4, px);
  float k = fract((p.x - p.y) / 4.);
  float rib = (smoothstep(0., .25, k) - smoothstep(.75, 1., k)) * mid;
  float slub = grain(vec2(q.x * 9., q.y * 170.)).g - .5, soil = grain(q * 6.).b;
  Cloth o;
  o.color = mix(vec3(.060, .083, .130), vec3(.265, .285, .305), mix(.72, .12 + .95 * rib, mid)) * (.92 + .5 * slub) * (.86 + .26 * soil);
  o.tilt = vec2(0); o.fuzz = .9;
  if (near > 0.) {
    const float e = .16;
    // white floats lie across, blue shows through where the warp dives
    vec2 t = p + (grain(p * vec2(.011, .013)).rg - .5) * vec2(.4, .5);
    vec2 c = floor(t), f = fract(t);
    float n = mod(c.x - c.y, 4.);
    bool blue = n < .5;
    float v = (f.y - .5) * 2. / (.92 + .3 * (grain(vec2(c.y * .137, t.x * .004)).b - .5)), u = (f.x - .5) * 2.;
    float a = blue ? sqrt(max(0., 1. - u * u)) * .50 : sqrt(max(0., 1. - v * v)) * (.58 + .42 * sin(3.14159 * (n - 1. + f.x) / 3.));
    vec4 fibre = grain(blue ? vec2(t.x * .17, t.y * .034) : vec2(t.x * .034, t.y * .17));
    a += (fibre.r - .5) * .26;
    vec3 thread = blue ? indigo(.16 + .3 * fibre.g) * 1.3 : vec3(.40, .415, .425) * (.86 + .28 * fibre.a);
    o.color = mix(o.color, thread * (.20 + .80 * smoothstep(-.05, .85, a)), near);
    o.tilt = (blue ? vec2(u * .5, 0.) : vec2(0., -v * .62)) * near;
  }
  return o;
}

/** q: metres of cloth, y up. wear: 0 raw, 1 white. woven: 1 where the weft floats and draws letters. */
Cloth denim(vec2 q, float wear, float woven) {
  vec2 p = q / PITCH;
  float px = max(length(dFdx(p)), length(dFdy(p)));
  float near = 1. - smoothstep(.22, .46, px);
  float mid = 1. - smoothstep(.75, 1.7, px);
  Cloth o;
  // uneven yarn: short soft slubs, never long enough to read as stripes
  float streak = (grain(vec2(q.x * 57., q.y * 19.)).r - .5) * .32 + (grain(vec2(q.x * 170., q.y * 46.)).g - .5) * .5 * (1. - smoothstep(1.4, 5., px));
  float cloud = grain(q * 4.1).b - .5;
  float w = wear + streak * (.03 + .16 * wear) + cloud * .10 * wear;
  float diag = 0.;
  if (mid > 0.) {
    // one soft wave to a rib: an edge any harder than that would shimmer
    diag = (.5 + .5 * cos((p.x - p.y) * 1.5708 - 3.1416)) * mid * (1. - near);
  }
  // rubbing takes the ribs, and the furrows between them stay blue
  vec3 skin = indigo(w * mix(1., .40 + 1.02 * diag, mid));
  const vec3 weft = vec3(.56, .58, .60);
  vec3 stained = mix(vec3(.10, .14, .22), weft, smoothstep(.05, .7, wear) * .75 + .08);
  vec3 wrong = weft * .82;
  // from an arm's length twill is dark ribs with grey dust between them, and no two threads are as thick
  float rib = mix(.86, .44 + .74 * diag, mid);
  o.color = mix(skin * rib * (1. + streak * .55 + cloud * .25) + stained * (.028 + .085 * (1. - diag) * mid), wrong, woven);
  o.tilt = vec2(0);
  o.fuzz = .5;
  if (near > 0.) {
    const float e = .16;
    vec2 h = weave(p, woven);
    float hx = weave(p + vec2(e, 0), woven).x, hy = weave(p + vec2(0, e), woven).x;
    // rubbing takes the crowns first; the valleys keep their blue for years
    float local = w * (.30 + .95 * smoothstep(.15, .95, h.x)) + (h.x - .62) * .16 * smoothstep(0., .12, wear);
    float shade = mix(.16, .34, woven) + mix(.84, .66, woven) * smoothstep(-.05, .82, h.x);
    vec3 blue = mix(indigo(local) * 1.25, indigo(.40) * 1.6, woven) * shade;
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
  return 1. - mix(twig, full, uSeason) * .68 * uShade * (1. - uNight);
}
`;
