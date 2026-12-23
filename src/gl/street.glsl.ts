/** The street: a limewashed wall with one red line, slabs, a road, and houses in the shade across it. */
export const STREET_VERT = /* glsl */ `
out vec3 vPos;
void main() {
  vPos = position;
  gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.);
}
`;

export const STREET_FRAG = /* glsl */ `
in vec3 vPos;
out vec4 outColor;
uniform sampler2D uSigns;
uniform vec3 uPaint;
uniform float uBlur, uPart, uDim, uSignMix;

const float WALL = -1.15, CURB = 1.7;

vec3 sky(vec3 d) {
  float h = clamp(d.y, 0., 1.);
  return mix(vec3(.66, .75, .86), vec3(.10, .24, .56), pow(h, .55));
}

void main() {
  vec3 V = normalize(cameraPosition - vPos);
  float along = vPos.z - uStroll;
  float far = length(cameraPosition - vPos);
  vec3 color, N;
  float rough = 1., open = 1.;
  if (uPart < .5) {
    // wall: brushed lime over old plaster, dirt splashed up from the pavement
    vec2 q = vec2(along, vPos.y);
    N = vec3(1, 0, 0);
    vec4 big = texture(uNoise, q * .11, uBlur), brush = texture(uNoise, q * vec2(.9, .31) + big.xy * .12, uBlur), fine = texture(uNoise, q * 2.7, uBlur);
    float coat = smoothstep(.36, .62, big.r * .55 + brush.g * .45);
    color = mix(vec3(.58, .605, .64), vec3(.76, .785, .82), coat) * (.94 + .12 * fine.b);
    N.zy += ((brush.xy - .5) * .16 + (fine.xy - .5) * .16) * exp(-uBlur * .8) * exp(-far * .12);
    // where the lime has let go
    float flake = smoothstep(.66, .69, big.g * .7 + fine.r * .3 + .10 * smoothstep(.5, 0., vPos.y));
    color = mix(color, vec3(.43, .42, .41) * (.85 + .3 * fine.g), flake * .8);
    // the red thread of the edge, painted along the whole street
    float edge = (brush.r - .5) * .006;
    float line = smoothstep(.0245, .0235, abs(vPos.y - 1.32 + edge)) * (1. - .5 * smoothstep(.55, .75, fine.a)) * (1. - flake * .7);
    color = mix(color, uPaint * (.85 + .3 * fine.b), line * .93);
    // months, stencilled every few metres. A new number comes through as the old one wears off
    float tile = 6.4;
    float cell = fract(along / tile + .5);
    vec2 s = vec2((.5 - cell) * tile / 2.5 + .5, (vPos.y - .28) / .96);
    if (all(greaterThan(s, vec2(0))) && all(lessThan(s, vec2(1)))) {
      vec2 both = textureLod(uSigns, s, uBlur + .3).rg;
      float turn = uSignMix * 1.4 - .2;
      float grown = smoothstep(turn - .18, turn + .18, fine.b * .4 + brush.r * .6);
      float ink = both.r * grown + both.g * (1. - grown);
      float worn = smoothstep(.62, .78, fine.r * .5 + brush.b * .5);
      color = mix(color, vec3(.022, .045, .135) * (.9 + .5 * fine.g), ink * (1. - worn * .75) * .92);
    }
    float splash = smoothstep(.42, 0., vPos.y + (big.a - .5) * .3 + (fine.r - .5) * .12);
    color *= 1. - splash * .38;
    open = .62 + .38 * smoothstep(0., .5, vPos.y);
    // every wall ends somewhere: a joint each six metres gives the eye a pace
    float joint = abs(fract(along / 6.4) - .5) * 6.4;
    color *= 1. - .55 * smoothstep(.012, .004, joint);
  } else if (uPart < 1.5) {
    vec2 q = vec2(vPos.x, along);
    N = vec3(0, 1, 0);
    vec4 big = texture(uNoise, q * .13, uBlur), fine = texture(uNoise, q * 1.9, uBlur), grit = texture(uNoise, q * 7.3, uBlur);
    if (vPos.x < CURB) {
      vec2 g = q / vec2(.62, .9);
      g.y += .5 * mod(floor(g.x), 2.);
      vec2 id = floor(g), f = (fract(g) - .5) * vec2(.62, .9);
      float tone = texture(uNoise, id * .173).r;
      vec2 d = vec2(.31, .45) - abs(f);
      float gap = min(d.x, d.y) + (fine.r - .5) * .004;
      float soft = max(fwidth(g.y) * .6, .004);
      float joint = 1. - smoothstep(.003, .003 + soft, gap);
      color = vec3(.330, .345, .370) * (.72 + .5 * tone) * (.80 + .4 * big.g) * (.86 + .28 * grit.r);
      N.xz += (vec2(tone, texture(uNoise, id * .173 + .4).g) - .5) * .05 + (fine.xy - .5) * .16 * exp(-far * .2) + (grit.xy - .5) * .22 * exp(-far * .5);
      N.x += (d.x < d.y ? sign(f.x) : 0.) * smoothstep(.012, .0, gap) * .4;
      color *= 1. - joint * .72;
      color *= 1. - .35 * smoothstep(.12, .0, vPos.x - WALL);
      color = mix(color, vec3(.42, .43, .45), smoothstep(CURB - .16, CURB - .155, vPos.x));
    } else {
      color = vec3(.085, .09, .10) * (.7 + .6 * grit.r) * (.8 + .4 * big.r);
      N.xz += (grit.xy - .5) * .35 * exp(-far * .3);
      color *= .45 + .55 * smoothstep(CURB, CURB + .06, vPos.x);
    }
  } else if (uPart < 2.5) {
    // across the road: their own shade, windows with nobody at them
    vec2 q = uPart > 2.25 ? vPos.xy : vec2(along, vPos.y);
    N = uPart > 2.25 ? vec3(0, 0, 1) : vec3(-1, 0, 0);
    vec4 big = texture(uNoise, q * .05, 1.5 + uBlur);
    float house = floor(q.x / 7.);
    color = mix(vec3(.46, .50, .56), vec3(.60, .60, .60), texture(uNoise, vec2(house * .37, .2)).r) * (.85 + .3 * big.r);
    vec2 w = vec2(fract(q.x / 2.1) - .5, fract((q.y - .3) / 2.9) - .5);
    float glass = smoothstep(.02, .0, max(abs(w.x) * 2.1 - .48, abs(w.y) * 2.9 - .72));
    color = mix(color, vec3(.06, .075, .10), glass);
    color *= 1. - .3 * smoothstep(1.02, 1., q.y);
  } else {
    outColor = vec4(develop(sky(-V)), 1.);
    return;
  }
  N = normalize(N);
  float direct = max(dot(N, uSun), 0.);
  if (uPart > 1.5) direct = 0.;
  if (direct > 0.) direct *= shaded(vPos, N) * leaves(vPos);
  // the pair keeps the sky off the ground right under it
  float under = uPart > .5 && uPart < 1.5 ? 1. - .5 * exp(-dot(vPos.xz, vPos.xz) * 7.) : 1.;
  vec3 lit = uSunColor * direct + (uSky * (.55 + .45 * N.y) + uBounce * .5 * max(0., .4 - N.y * .4)) * open * under;
  if (uPart > .5 && uPart < 1.5) lit += uSunColor * .10 * exp(-max(0., vPos.x - WALL) * 1.6);
  vec3 c = color * lit;
  c = mix(c, vec3(.70, .78, .88) * .95, 1. - exp(-max(0., far - 4.) * .035));
  outColor = vec4(develop(c * uDim), 1.);
}
`;
