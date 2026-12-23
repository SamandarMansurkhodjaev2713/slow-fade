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
uniform sampler2D uSigns, uSigns2; // the number that is coming, and the one it replaces
uniform vec3 uPaint, uStand;
uniform float uBlur, uPart, uDim, uSignMix;
uniform float uCell; // which number the walk has started from; far below zero the pair stands and the numbers change in place
uniform vec4 uFeet; // where the two hems stand: x and z of one, x and z of the other

const float WALL = -1.15, CURB = 1.7;

vec3 sky(vec3 d) {
  float h = clamp(d.y, 0., 1.);
  return mix(vec3(.66, .75, .86), vec3(.10, .24, .56), pow(h, .55));
}

// how much of the lime has let go of the plaster here
float bare(vec2 q, vec4 big, float low) {
  vec4 fine = texture(uNoise, q * 2.7, uBlur);
  return smoothstep(.665, .685, big.g * .66 + fine.r * .30 + fine.a * .05 + .10 * smoothstep(.5, 0., low));
}
// a dry leaf: outline, middle rib, a curl that lifts one half
vec4 leaf(vec2 p, float turn) {
  p *= mat2(cos(turn), sin(turn), -sin(turn), cos(turn));
  float t = p.x / .034;
  float half_ = .0125 * pow(max(0., 1. - t * t), .8) * (1. + .35 * t) * (1. + .10 * sin(p.x * 900.));
  float d = abs(p.y + .003 * t * t) - half_;
  float rib = smoothstep(.0009, .0002, abs(p.y + .003 * t * t)) + .5 * smoothstep(.0008, .0, abs(fract(p.x * 190. - abs(p.y) * 120.) - .5) * .004);
  float stem = step(abs(p.y + .003 * t * t), .0007) * step(t, -.9) * step(-1.5, t);
  return vec4(max(smoothstep(.0012, -.0004, d) * step(abs(t), 1.), stem), rib, p.y / .0125, d);
}

void main() {
  vec3 V = normalize(cameraPosition - vPos);
  float along = vPos.z - uStroll;
  float far = length(cameraPosition - vPos);
  vec3 color, N;
  float open = 1., still = uPart < 1.5 ? calm(texture(uNoise, vec2(along * .55, vPos.y * 1.5) + vPos.x * .4, 0.)) : 0.;
  if (uPart < .5) {
    // wall: brushed lime over old plaster, dirt splashed up from the pavement
    vec2 q = vec2(along, vPos.y);
    N = vec3(1, 0, 0);
    vec4 big = texture(uNoise, q * .11, uBlur), brush = texture(uNoise, q * vec2(.9, .31) + big.xy * .12, uBlur), fine = texture(uNoise, q * 2.7, uBlur), sand = texture(uNoise, q * 11.3, uBlur);
    float close = exp(-far * .45) * exp(-uBlur * .5);
    float coat = still + (1. - still) * smoothstep(.36, .62, big.r * .55 + brush.g * .45);
    color = mix(vec3(.58, .605, .64), vec3(.76, .785, .82), coat) * (.94 + .12 * fine.b) * (1. + (sand.g - .5) * .16 * close);
    N.zy += ((brush.xy - .5) * .16 + (fine.xy - .5) * .16) * exp(-uBlur * .5) * exp(-far * .12) + (sand.xy - .5) * .42 * close;
    // where the lime has let go
    float flake = bare(q, big, vPos.y) * (1. - still);
    // the coat has a thickness: its edge catches the sun on one side and drops a line of shade on the other
    vec2 to = uSun.zy * .0055;
    float lip = (bare(q + to, texture(uNoise, (q + to) * .11, uBlur), vPos.y) * (1. - still) - flake) * exp(-far * .16) * exp(-uBlur);
    // two coats of plaster under it, the older one is sandier
    float older = smoothstep(.70, .74, big.g * .66 + brush.a * .3);
    color = mix(color, mix(vec3(.47, .455, .43), vec3(.40, .37, .335), older) * (.70 + .40 * fine.g + .24 * sand.r), flake * .86);
    color *= 1. + min(lip, 0.) * .62 + max(lip, 0.) * .10;
    // hair cracks, and thin runs where rain finds the same way down every time
    float crack = abs(texture(uNoise, q * vec2(.55, .36) + (fine.xy - .5) * .012 + .31, uBlur).b - .5);
    color *= 1. - .40 * smoothstep(.0045, .0010, crack) * smoothstep(.45, .6, big.b) * (1. - still) * exp(-far * .14);
    float run = texture(uNoise, vec2(q.x * 1.9, q.y * .035) + .7, uBlur).g;
    color *= 1. - .16 * smoothstep(.56, .80, run) * smoothstep(.1, 1.2, vPos.y) * (1. - still);
    // the red thread of the edge, painted along the whole street
    float edge = (brush.r - .5) * .006;
    float line = smoothstep(.0245, .0235, abs(vPos.y - 1.32 + edge)) * (1. - .5 * smoothstep(.55, .75, fine.a)) * (1. - flake * .7);
    color = mix(color, uPaint * (.85 + .3 * fine.b), line * .93 * (1. - still));
    // months, stencilled every few metres. A new number comes through as the old one wears off
    // on a walk the next number is four steps further along the same wall
    float tile = uCell > -5. ? 2.66 : 6.4, at = along / tile + .5, cell = fract(at);
    vec2 s = vec2((.5 - cell) * tile / 2.5 + .5, (vPos.y - .28) / .96);
    if (all(greaterThan(s, vec2(0))) && all(lessThan(s, vec2(1)))) {
      vec2 both = vec2(textureLod(uSigns, s, uBlur).r, textureLod(uSigns2, s, uBlur).r);
      // a stencil leaves a hard edge: paint has crept under it here and there, and a little dust has settled round it
      vec2 dust = vec2(textureLod(uSigns, s, 5.).r, textureLod(uSigns2, s, 5.).r);
      float hard = .05 + .10 * uBlur;
      both = max(smoothstep(.5 - hard, .5 + hard, both + (sand.r - .5) * .22 + (fine.g - .5) * .16), dust * .10 * smoothstep(.45, .75, sand.b));
      if (uCell > -5.) both = floor(at) == uCell ? both.gg : floor(at) == uCell + 1. ? both.rr : vec2(0);
      float turn = uSignMix * 1.4 - .2;
      float grown = smoothstep(turn - .18, turn + .18, fine.b * .4 + brush.r * .6);
      float ink = both.r * grown + both.g * (1. - grown);
      float worn = smoothstep(.62, .78, fine.r * .5 + brush.b * .5);
      color = mix(color, vec3(.022, .045, .135) * (.9 + .5 * fine.g), ink * (1. - worn * .75) * .92 * (1. - still));
    }
    float splash = smoothstep(.42, 0., vPos.y + (big.a - .5) * .3 + (fine.r - .5) * .12);
    color *= 1. - splash * .38 * (1. - still);
    open = .62 + .38 * smoothstep(0., .5, vPos.y);
    // every wall ends somewhere: a joint each six metres gives the eye a pace
    float joint = abs(fract(along / 6.4) - .5) * 6.4 + (fine.g - .5) * .003;
    color *= 1. - .55 * smoothstep(.012, .004, joint) * (1. - still);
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
      // corners are knocked off some slabs, and far away the joints melt into the grey
      float chip = length(max(vec2(.030) - d, 0.)) * step(.55, texture(uNoise, id * .291 + sign(f) * .17).b);
      gap -= max(0., chip - .012) * 1.4;
      float joint = (1. - smoothstep(.003, .003 + soft, gap)) * smoothstep(.34, .06, fwidth(g.y));
      color = vec3(.330, .345, .370) * (.72 + .5 * tone) * (.80 + .4 * big.g) * (.86 + .28 * grit.r);
      N.xz += (vec2(tone, texture(uNoise, id * .173 + .4).g) - .5) * .05 + (fine.xy - .5) * .16 * exp(-far * .2) + (grit.xy - .5) * .22 * exp(-far * .5);
      N.x += (d.x < d.y ? sign(f.x) : 0.) * smoothstep(.012, .0, gap) * .4;
      color *= 1. - joint * .74;
      // green in the joints next to the wall, grey rounds of old chewing gum, a polished track in the middle
      color = mix(color, vec3(.10, .125, .06) * (.6 + .8 * grit.g), joint * smoothstep(.55, .0, vPos.x - WALL + fine.b * .3) * .8);
      vec2 gum = fract(q * 1.7) - .5, who = floor(q * 1.7);
      vec4 luck = texture(uNoise, who * .137);
      float spot = length(gum + (luck.xy - .5) * .7 + (fine.xy - .5) * .02);
      color = mix(color, vec3(.20, .205, .21) * (.9 + .2 * grit.r), smoothstep(.030, .024, spot) * step(.60, luck.b) * .7);
      N.xz *= 1. - .45 * smoothstep(.5, .0, abs(vPos.x - .1));
      color *= 1. - .35 * smoothstep(.12, .0, vPos.x - WALL);
      color = mix(color, vec3(.42, .43, .45), smoothstep(CURB - .16, CURB - .155, vPos.x));
      // the kerb is granite, in lengths
      float kerb = step(CURB - .155, vPos.x);
      color *= 1. - kerb * .6 * smoothstep(.010, .004, abs(fract(along / .98) - .5) * .98);
      // leaves blow along and stop against the wall
      if (far < 9.) {
        vec2 bed = q * vec2(1.55, 1.25), nest = floor(bed);
        vec4 fate = texture(uNoise, nest * .211 + .05);
        float many = mix(.60, .50, smoothstep(.7, .1, uSeason)) + .10 * smoothstep(.1, 1.0, vPos.x - WALL);
        if (fate.r > many) {
          vec2 lie = (fract(bed) - .5 - (fate.gb - .5) * .8) / vec2(1.55, 1.25);
          float turn = fate.a * 23.;
          float dark = smoothstep(.010, -.004, leaf(lie - vec2(-.006, -.004), turn).w);
          vec4 l = leaf(lie, turn);
          color *= 1. - .55 * dark;
          vec3 dry = mix(vec3(.25, .125, .035), vec3(.36, .25, .07), fate.g) * (.75 + .5 * grit.b);
          color = mix(color, dry * (1. + .35 * l.z) * (1. + .35 * l.y), l.x);
          N = mix(N, normalize(vec3(l.z * .5, 1., l.z * .3)), l.x);
        }
      }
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
  if (direct > 0.) direct *= mix(shaded(vPos, N) * leaves(vPos), 1., still);
  // the pair keeps the sky off the ground right under it
  float under = uPart > .5 && uPart < 1.5 ? 1. - .5 * exp(-dot(vPos.xz - uStand.xz, vPos.xz - uStand.xz) * 7.) : 1.;
  if (uPart > .5 && uPart < 1.5) {
    // right under a hem no sky gets in at all
    vec2 a = vPos.xz - uFeet.xy, b = vPos.xz - uFeet.zw;
    under *= (1. - .72 * exp(-dot(a, a) * 170.)) * (1. - .72 * exp(-dot(b, b) * 170.)) * (1. - .28 * exp(-dot(a, a) * 26.)) * (1. - .28 * exp(-dot(b, b) * 26.));
  }
  vec3 lit = uSunColor * direct + (uSky * (.55 + .45 * N.y) + uBounce * .5 * max(0., .4 - N.y * .4)) * open * under;
  if (uPart > .5 && uPart < 1.5) lit += uSunColor * .10 * exp(-max(0., vPos.x - WALL) * 1.6);
  vec3 c = color * lit;
  c = mix(c, vec3(.70, .78, .88) * .95, 1. - exp(-max(0., far - 4.) * .035));
  outColor = vec4(develop(c * uDim), 1.);
}
`;
