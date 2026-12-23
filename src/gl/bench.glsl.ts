/** The workbench: one sheet of denim that is sewn shut, turned over and darned. Lengths in metres. */
export const SHEET_TURN = /* glsl */ `
uniform vec4 uFold; // height of the fold, radius of the roll, how far the cloth has been pulled, top edge of the cloth
out vec3 vPos, vNormal;
out vec2 vCloth;
void main() {
  vec2 q = position.xy;
  vCloth = q;
  float y = q.y + uFold.z, d = y - uFold.x, r = uFold.y;
  vec3 p = vec3(q.x, y, 0.);
  vNormal = vec3(0, 0, 1);
  if (d > 0.) {
    float a = min(d / r, 3.14159);
    float rest = max(0., d - 3.14159 * r);
    // the turned part does not lie dead flat: it breathes a little where it was folded before
    p.y = uFold.x + r * sin(a) - rest;
    p.z = r * (1. - cos(a)) + rest * .035 + sin(q.x * 31. + rest * 19.) * .0006 * smoothstep(0., .05, rest);
    vNormal = vec3(0., -sin(a), cos(a));
  }
  vPos = p;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
}
`;

export const SHEET_TURN_FRAG = /* glsl */ `
in vec3 vPos, vNormal;
in vec2 vCloth;
out vec4 outColor;
uniform vec4 uFold;
uniform vec3 uView; // half width and half height of the picture, how far the seam is sewn
uniform float uDim, uHole, uQuiet;
uniform vec4 uLabel; // middle and half size of the label on the wrong side of the cloth
uniform sampler2D uLabelMap, uDarn;

// a row of slanted stitches along y at x = 0
float stitches(vec2 p, float len) {
  float k = fract(p.y / len) - .5;
  vec2 d = vec2(p.x + k * .0003, k * len);
  float body = length(vec2(d.x, max(abs(d.y) - len * .34, 0.)));
  return smoothstep(.00042, .00030, body);
}

void main() {
  vec2 q = vCloth;
  vec3 N = normalize(vNormal), V = normalize(cameraPosition - vPos);
  bool back = !gl_FrontFacing;
  if (back) N = -N;
  float alpha = 1.;
  float high = vPos.y / uView.y * .5 + .5;
  // two halves that a needle is bringing together from the bottom up
  float side = q.x < 0. ? -1. : 1.;
  float apart = pow(max(0., high - uView.z), 1.35) * uView.x * 3.4;
  float edge = abs(vPos.x) - apart;
  if (apart > 0.) {
    alpha = smoothstep(-.00012, .00012, edge);
    if (alpha <= 0.) discard;
    q.x -= side * apart;
  }
  vec3 color;
  vec2 tilt;
  float fuzz = .5, open = 1.;
  if (!back) {
    float w = .02 + texture(uClose, vec2(q.x, -q.y) / CLOSE_SIZE + .5).r * .95;
    Cloth c = denim(q, w, 0.);
    color = c.color; tilt = c.tilt;
    float d = abs(q.x);
    // felled seam: a step in the cloth, two rows of thread, the white edge while it is still open
    float sewn = smoothstep(.0, .01, uView.z - high + .012);
    float step_ = smoothstep(.0002, -.0002, d - .0052);
    tilt.x += side * (smoothstep(.0012, 0., abs(d - .0052)) * .9 - smoothstep(.0016, 0., d) * .8);
    color *= 1. - .45 * smoothstep(.0018, 0., d) * sewn - .25 * smoothstep(.0026, .0, d - .0052) * step(.0052, d);
    float raw = (1. - sewn) * smoothstep(.0046, .0044, d);
    vec3 tape = vec3(.64, .66, .67) * (.7 + .5 * grain(q * vec2(300., 90.)).r);
    tape = mix(tape, vec3(.44, .02, .016), smoothstep(.0006, .0004, abs(d - .0026)));
    color = mix(color, tape, raw * step(.0001, apart));
    float s = stitches(vec2(d - .0030, q.y), .0031) * sewn;
    color = mix(color, vec3(.52, .24, .05) * (.7 + .5 * grain(q * 900.).g), s);
    color *= 1. - .5 * sewn * smoothstep(.0011, .0004, abs(d - .0030)) * (1. - s);
    color *= mix(1., step_ * .06 + 1., sewn);
    // shade of the part that has been turned down over it
    if (uFold.z > 0.) {
      float lip = 2. * uFold.x - uFold.w - uFold.z + 3.14159 * uFold.y;
      open *= 1. - .75 * smoothstep(.030, -.004, lip - vPos.y);
    }
  } else {
    float down = uFold.w - q.y; // from the top edge of the waistband
    Cloth c = reverse(q);
    color = c.color; tilt = c.tilt; fuzz = c.fuzz;
    // it has been worn: the cloth keeps soft dents and a few creases that run into the waistband
    vec4 dent = grain(q * 3.7 + .2), dent2 = grain(q * 11. + .6);
    tilt += (dent.xy - .5) * .75 + (dent2.xy - .5) * .28;
    float gather = sin(q.x * 210. + dent.b * 9.) * exp(-max(0., down - .040) * 46.);
    tilt.x += gather * .30; open *= .90 + .10 * gather;
    // the back seam: two layers folded into each other, two rows of chain stitch
    float seam = q.x - uLabel.x - uLabel.z - .0165;
    if (abs(seam) < .03 && down > .04) {
      tilt.x += .9 * smoothstep(.0010, .0, abs(seam + .0062)) - .9 * smoothstep(.0010, .0, abs(seam - .0062));
      open *= 1. - .55 * smoothstep(.0028, .0, abs(seam) - .0062) * step(.0062, abs(seam));
      for (int i = -1; i < 2; i += 2) {
        vec2 at = vec2(seam - float(i) * .0032, q.y);
        float link = fract(at.y / .0029 + .5) - .5;
        float chain = min(length(vec2(abs(at.x) - .00042 * cos(link * 3.14159), link * .0006)), 1.);
        float on = smoothstep(.00040, .00026, chain);
        color = mix(color * (1. - .5 * smoothstep(.0016, .0005, abs(at.x))), vec3(.50, .235, .055) * (.55 + .8 * grain(at * vec2(900., 1600.)).g) * (.6 + .6 * cos(link * 3.14159)), on);
      }
    }
    float band = smoothstep(.0402, .0398, down);
    if (down < .0405) {
      Cloth b = denim(q.yx, .05, 0.);
      color = mix(color, b.color, band); tilt = mix(tilt, b.tilt, band);
    }
    tilt.y -= smoothstep(.0014, 0., abs(down - .0402)) * 1.1 - smoothstep(.0015, 0., down) * 1.2;
    open *= 1. - .5 * smoothstep(.006, 0., down - .0402) * step(.0402, down);
    float s = max(stitches(vec2(down - .0365, q.x), .0031), stitches(vec2(down - .0026, q.x), .0031));
    color = mix(color, vec3(.52, .24, .05) * (.7 + .5 * grain(q * 900.).g), s);
    // the label: satin tape, sewn along both ends
    vec2 l = (vec2(q.x, down) - uLabel.xy) / uLabel.zw;
    vec2 e = (1. - abs(l)) * uLabel.zw;
    float in_ = smoothstep(-.0001, .0001, min(e.x, e.y));
    float near = length(max(-e, 0.));
    open *= mix(1. - .55 * smoothstep(.0045, 0., near) * step(0., -min(e.x, e.y)), 1., in_);
    if (in_ > 0.) {
      vec3 print = texture(uLabelMap, vec2(l.x * .5 + .5, l.y * .5 + .5)).rgb;
      print = pow(print, vec3(2.2));
      vec2 t = vec2(q.x / .00022, down / .00034);
      float rib = .78 + .26 * sin(t.y * 6.2832) * (1. - smoothstep(.25, .5, fwidth(t.y))) * (.8 + .4 * sin(t.x * 3.1416 + floor(t.y) * 3.1416) * (1. - smoothstep(.25, .5, fwidth(t.x)))) + .16 * (grain(q * vec2(500., 60.)).r - .5);
      // a fold down the middle from the box it came in, and corners that have started to lift
      float bent = exp(-pow(l.x / .012, 2.)), lift = smoothstep(.55, 1.25, length(abs(l) * vec2(.95, .85)));
      float tack = max(stitches(vec2(e.x - .0016, q.y), .0024), 0.);
      vec3 cloth = mix(print * rib, vec3(.50, .23, .045), tack);
      color = mix(color, cloth, in_);
      tilt = mix(tilt, vec2(sin(q.x * 70. + q.y * 30.) * .09 + bent * .5 * sign(l.x) + lift * sign(l.x) * .22, cos(t.y * 6.2832) * .12 * (1. - smoothstep(.25, .5, fwidth(t.y))) + (dent.g - .5) * .5), in_);
      fuzz = mix(fuzz, .15, in_);
    }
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
  N = normalize(N + vec3(tilt * (back ? vec2(1., -1.) : vec2(1.)), 0.));
  vec3 c = cotton(vPos, N, V, color, fuzz, sqrt(open));
  c *= .35 + .65 * open;
  outColor = vec4(develop(c * uDim * uQuiet) * alpha, alpha);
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
const float LONG = 9.;
void main() {
  // position: x round the fibre, y along it from the cut, z 1 for the cap over the cut
  float s = position.y;
  float loose = exp(-s * LONG * 1.6) * uYarn.z;
  float r = fibre.x * (1. + loose * (.10 + .55 * fibre.w * fibre.x)) + step(.97, fibre.w) * .05 * sin(s * 31. + fibre.y * 5.);
  float angle = fibre.y + s * LONG * uYarn.x + sin(s * 7. + fibre.w * 6.28) * .05;
  float thick = fibre.z * position.z;
  float round = position.x * 6.28318;
  // cotton is a collapsed tube, not a round one
  vec2 ring = vec2(cos(round), sin(round) * (.62 + .3 * fibre.w));
  float turn = fibre.w * 6.28 + s * 26.;
  ring = mat2(cos(turn), sin(turn), -sin(turn), cos(turn)) * ring;
  float start = (fibre.w - .5) * .16 * (.4 + fibre.x);
  vec3 p = vec3(cos(angle) * r + ring.x * thick, sin(angle) * r + ring.y * thick, start - s * LONG);
  p.xy += vec2(sin(s * 2.2 + uYarn.y), cos(s * 1.7 + uYarn.y * .7)) * s * s * .9;
  vec3 n = position.z > .5 && position.y > 0. ? vec3(ring, 0.) : vec3(ring * .55, 1.);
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
