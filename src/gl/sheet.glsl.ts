/** The first screen: ten centimetres of knee, close enough to count threads. */
export const SHEET_VERT = /* glsl */ `
uniform vec3 uCentre;
out vec3 vPos;
out vec2 vCloth;
void main() {
  vCloth = position.xy;
  vPos = uCentre + position;
  gl_Position = projectionMatrix * viewMatrix * vec4(vPos, 1.);
}
`;

export const SHEET_FRAG = /* glsl */ `
in vec3 vPos;
in vec2 vCloth;
out vec4 outColor;
uniform sampler2D uWords;
uniform float uDim;
// the loom, metres: edge of the woven cloth, middle of the shuttle, which way it flies (0: it is put away)
uniform vec3 uLoom;
// lower edge of the reed, how far things move while the shutter is open, half the width of the picture
uniform vec3 uReed;

const float RACE = .0098, LONG = .0365, HIGH = .0062, EYE = .0268;

/** Boxwood shuttle from above: steel tips, a slot with the bobbin in it, a china eye for the thread. */
vec4 shuttle(vec2 s, float way) {
  float ax = abs(s.x);
  float h = HIGH * (1. - pow(max(0., (ax - .012) / (LONG - .012)), 2.1));
  if (ax > LONG || abs(s.y) > h) return vec4(0);
  float r = s.y / max(h, 1e-5);
  vec4 n = grain(vec2(s.x * 5., s.y * 46.)), wide = grain(s * 21.);
  // rounded shoulders, a flat worn back
  float up = sign(r) * pow(abs(r), 3.);
  vec3 c = mix(vec3(.27, .135, .052), vec3(.47, .27, .12), n.r * .75 + wide.g * .3);
  c *= mix(1., .62, smoothstep(.55, .8, n.g) * .8);
  // fingers and the race have polished it dark along the edges
  c *= .78 + .22 * smoothstep(1., .55, abs(r));
  float light = .50 + .42 * up + .20 * sqrt(max(0., 1. - r * r));
  float gloss = exp(-pow((r - .66) / .10, 2.)) * (.25 + .5 * n.b);
  // steel tips let into the wood
  float steel = smoothstep(.0302, .0304, ax + .0011 * cos(r * 2.4));
  c = mix(c, vec3(.36, .37, .39) * (.8 + .4 * grain(vec2(s.x * 3., s.y * 210.)).r), steel);
  gloss = mix(gloss * .55, exp(-pow((r - .38) / .16, 2.)) * 1.5 + .22 * exp(-pow((r + .55) / .12, 2.)), steel);
  c *= 1. - .7 * smoothstep(.00022, .0, abs(ax + .0011 * cos(r * 2.4) - .0303));
  c = c * light * 1.35 + vec3(.92, .95, 1.) * gloss * .5;
  // three cuts of a knife: how a weaver tells her own shuttle
  float cut = min(min(abs(s.x * way - .0232), abs(s.x * way - .0243)), abs(s.x * way - .0254));
  c *= 1. - .62 * smoothstep(.00022, .00008, cut + max(0., abs(s.y + .0012) - .0012) * .6);
  // the slot
  vec2 b = abs(s) - vec2(.0188, .0024);
  float slot = length(max(b, 0.)) - .0011;
  c += vec3(.20, .13, .07) * smoothstep(.0005, .0, abs(slot - .0002)) * step(s.y, 0.);
  if (slot < 0.) {
    c = vec3(.030, .017, .009) * (1. - .5 * smoothstep(-.0034, .0034, s.y));
    // the bobbin: thread wound at a slant, thinner where it has already run off
    float at = (s.x * way + .0188) / .0376;
    float fat = mix(.0013, .00285, smoothstep(.10, .34, at)) * step(.03, at) * step(at, .965);
    float y = (s.y + .0001) / max(fat, 1e-5);
    if (abs(y) < 1.) {
      float turn = (s.x + s.y * .22 + .0004 * sin(at * 40.)) / .00046;
      float one = fract(turn) - .5, round = sqrt(1. - y * y);
      vec3 yarn = vec3(.66, .655, .63) * (.55 + .5 * sqrt(max(0., 1. - one * one * 3.6))) * (.85 + .3 * grain(vec2(turn * .13, y * .3)).r);
      if (at < .12 || at > .93) yarn = vec3(.34, .17, .065) * (.8 + .4 * n.r);
      c = yarn * (.24 + .86 * round * (.62 + .38 * y));
    }
    c *= .35 + .65 * smoothstep(.0, -.0009, slot);
  }
  // the eye
  float eye = length(s + vec2(EYE * way, 0.));
  if (eye < .00155) {
    float ring = 1. - abs(eye - .00105) / .0005;
    c = eye < .00058 ? vec3(.02) : vec3(.70, .71, .70) * (.55 + .5 * clamp(ring, 0., 1.)) + smoothstep(.0004, .0, length(s + vec2(EYE * way + .0005, -.0007))) * .5;
  }
  return vec4(c, 1.);
}

void main() {
  vec2 q = vCloth + uKnee;
  // a float can end anywhere along its row, so letters are stepped only from thread to thread upwards
  vec2 m = vec2(vCloth.x, (floor(vCloth.y / PITCH.y) + .5) * PITCH.y) / WORDS + .5;
  float words = step(.5, texture(uWords, m).r);
  // the ground next to a letter is woven tighter and carries no white: a dark line that holds the word
  float halo = smoothstep(.02, .30, texture(uWords, vCloth / WORDS + .5, 4.2).r) * (1. - words);
  float row = vCloth.y - uLoom.x;
  vec3 V = normalize(cameraPosition - vPos);
  if (row < 0.) {
    float w = .02 + texture(uClose, vec2(vCloth.x, -vCloth.y) / CLOSE_SIZE + .5).r * .95;
    Cloth c = denim(q, w, words);
    c.color = mix(c.color, indigo(.0) * .55, halo * .86);
    vec3 N = normalize(vec3(c.tilt * (1. - halo * .6), 1.));
    vec3 lit = cotton(vPos, N, V, c.color, c.fuzz, 1.);
    // the reed stands over the newest rows and keeps the light off them
    float under = uLoom.z == 0. ? 0. : .5 * smoothstep(-.012, .0, row) * smoothstep(.020, .002, uReed.x);
    outColor = vec4(develop(lit * (1. - under) * uDim), 1.);
    return;
  }
  // warp under tension. One thread in four is lifted, and the shuttle goes through the gap
  vec2 p = q / PITCH;
  float id = floor(p.x), u = (fract(p.x) - .5) * 2.;
  float lifted = step(mod(id + floor(uLoom.x / PITCH.y), 4.), .5);
  float open = smoothstep(.0004, .009, row);
  vec4 fibre = grain(vec2(p.x * .17, p.y * .012)), twist = grain(vec2(p.x * .5 + p.y * .06, p.y * .11));
  float thick = .80 + .10 * fibre.a - .06 * open * (1. - lifted);
  float round = sqrt(max(0., 1. - pow(u / thick, 2.)));
  vec3 yarn = indigo(.05 + .09 * fibre.r + .10 * smoothstep(.62, .8, twist.g));
  vec3 lit = cotton(vPos, normalize(vec3(u * .85, 0., 1.)), V, yarn * (.55 + .8 * twist.r), .3, 1.) * round;
  vec3 low = lit * mix(1., .42, open) , high = lit * (1. + .55 * open);
  float beam = lifted * step(.01, round);
  vec3 c = lifted > .5 ? vec3(.004, .006, .014) : low;
  float way = uLoom.z;
  if (way != 0.) {
    vec2 s = vec2(vCloth.x - uLoom.y, row - RACE);
    float gone = (uLoom.y - way * EYE - vCloth.x) * way;
    // the pick runs from the eye of the shuttle down to the cloth, until the reed drives it home
    float hang = min(gone > 0. ? RACE * exp(-gone / .017) + .0004 : RACE, uReed.x);
    float rope = (row - hang) / .00025;
    // shade first: the boat over the lower threads, the pick over them too
    c *= 1. - .72 * smoothstep(.0052, .0, length(vec2(max(abs(s.x + .002) - .029, 0.) * .5, max(abs(s.y + .0026) - .0045, 0.))));
    if (gone > 0.) {
      c *= 1. - .5 * smoothstep(3.2, .8, abs(rope + 1.6));
      if (abs(rope) < 1.) c = vec3(.62, .62, .60) * (.30 + .75 * sqrt(1. - rope * rope)) * (.8 + .35 * grain(vec2(p.x * .4 + rope * .2, .3)).r);
    }
    if (abs(s.y) < HIGH && abs(s.x) < LONG + uReed.y) {
      vec4 sum = vec4(0);
      for (int i = 0; i < 6; i++) {
        float shift = (float(i) + fract(sin(dot(gl_FragCoord.xy, vec2(12.99, 78.23))) * 43758.5)) / 6. - .5;
        sum += shuttle(vec2(s.x + shift * uReed.y, s.y), way);
      }
      c = mix(c, sum.rgb / max(sum.a, 1.), sum.a / 6.);
    }
  }
  if (beam > .5) c = high;
  // the reed: flat steel wires between every two threads, bound to a rod
  float reed = row - uReed.x;
  if (reed > 0. && reed < .0128) {
    float pair = fract(p.x * .5) - .02, wire = smoothstep(.17, .12, abs(pair - .5));
    vec3 steel = vec3(.30, .315, .34) * (.55 + .9 * smoothstep(.12, -.10, pair - .5)) * (.8 + .4 * grain(vec2(p.x * .09, row * 60.)).r);
    float deep = reed / .0095;
    c = mix(c * mix(.75, .22, deep), steel * mix(1.15, .5, deep), wire);
    c += vec3(.5, .52, .55) * wire * smoothstep(.0004, .0, reed - .0001);
    if (reed > .0088) {
      float r = (reed - .0108) / .0020;
      float coil = fract(vCloth.x / .00062 + r * .25) - .5;
      c = vec3(.19, .185, .18) * (.25 + .95 * sqrt(max(0., 1. - r * r)) * (.6 + .4 * r)) * (.55 + .6 * sqrt(max(0., 1. - coil * coil * 3.8)));
      c += vec3(.55, .57, .6) * exp(-pow((r - .42) / .2, 2.)) * (.4 - abs(coil)) * .7;
      c *= step(abs(r), 1.);
    }
  } else if (reed <= 0.) c *= 1. - .35 * smoothstep(-.004, .0, reed) * abs(way);
  outColor = vec4(develop(c * uDim), 1.);
}
`;
