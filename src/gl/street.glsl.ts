import { LEDGE_SHADE } from './ledge.glsl';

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
uniform vec4 uFeet, uFeet2; // where the hems stand, of this pair and of the one beside it: x and z of one, x and z of the other
uniform vec3 uLamp, uLampColor; // the street lamp nearest to the pair
uniform vec3 uGround; // snow, dry leaves, and lime: how much of the wall has been painted this morning
uniform sampler2D uThings;

${LEDGE_SHADE}
const float WALL = -1.15, CURB = 1.7;
const float GAP = 3.6; // from one number to the next: six steps, and one street lamp

vec3 sky(vec3 d) {
  float h = clamp(d.y, 0., 1.);
  return mix(mix(vec3(.66, .75, .86), vec3(.10, .24, .56), pow(h, .55)), vec3(.010, .015, .032), uNight);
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
  float d = max(abs(p.y + .003 * t * t) - half_, (abs(t) - 1.) * .034);
  float rib = smoothstep(.0009, .0002, abs(p.y + .003 * t * t)) + .5 * smoothstep(.0008, .0, abs(fract(p.x * 190. - abs(p.y) * 120.) - .5) * .004);
  float stem = step(abs(p.y + .003 * t * t), .0007) * step(t, -.9) * step(-1.5, t);
  return vec4(max(smoothstep(.0012, -.0004, d) * step(abs(t), 1.), stem), rib, p.y / .0125, d);
}

// openings in the wall, metres: from the middle of the thing, up from the slabs
vec4 opening(float slot) {
  return slot < .5 ? vec4(-.46, .05, .46, 2.07) : slot < 1.5 ? vec4(-.54, .57, .54, 2.02) : vec4(-.56, .43, .56, 2.03);
}
float inside(vec2 p, vec4 r, float soft) {
  vec2 a = smoothstep(vec2(-soft), vec2(soft), p - r.xy), b = smoothstep(vec2(-soft), vec2(soft), r.zw - p);
  return a.x * a.y * b.x * b.y;
}

void main() {
  vec3 V = normalize(cameraPosition - vPos);
  float along = vPos.z - uStroll;
  float far = length(cameraPosition - vPos);
  vec3 color, N;
  float open = 1., glow = 0., sunk = 1., still = 0.;
  if (uPart < .5) {
    // a hair of the brush is as wide as a match, and its line is as long as an arm
    float bristle = fibre(vec2(vPos.y * 260. + sin(along * 5.) * .8, along * 3.1)) * .62 + fibre(vec2(vPos.y * 71. + 9., along * 1.7)) * .55 + .5;
    vec4 stroke = vec4(fibre(vec2(vPos.y * 8.5, 3.3)) + .5, texture(uNoise, vec2(along * .09, .37), 0.).g, 0., 0.);
    still = calm(stroke, smoothstep(.18, .82, bristle));
  }
  if (uPart < .5) {
    // wall: brushed lime over old plaster, dirt splashed up from the pavement
    vec2 q = vec2(along, vPos.y);
    N = vec3(1, 0, 0);
    vec4 big = texture(uNoise, q * .11, uBlur), brush = texture(uNoise, q * vec2(.9, .31) + big.xy * .12, uBlur), fine = texture(uNoise, q * 2.7, uBlur), sand = texture(uNoise, q * 11.3, uBlur);
    float close = exp(-far * .45) * exp(-uBlur * .5);
    // the whole wall has just been limed: words need no patch of their own on it
    float lime = uGround.z;
    float light = still * (1. - uNight);
    float coat = still + (1. - still) * smoothstep(.36, .62, big.r * .55 + brush.g * .45);
    color = mix(vec3(.58, .605, .64), vec3(.76, .785, .82), coat) * (.94 + .12 * fine.b) * (1. + (sand.g - .5) * .16 * close);
    color = mix(color, vec3(.80, .825, .85) * (.965 + .05 * fine.b) * (1. + (brush.g - .5) * .07), lime);
    N.zy += ((brush.xy - .5) * .16 + (fine.xy - .5) * .16) * exp(-uBlur * .5) * exp(-far * .12) + (sand.xy - .5) * .42 * close;
    still = max(still, lime);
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
    float tile = uCell > -5. ? GAP : 6.4, at = along / tile + .5, cell = fract(at);
    vec2 s = vec2((.5 - cell) * tile / 2.5 + .5, (vPos.y - .28) / .96), thin = vec2(fwidth(along), fwidth(vPos.y)) / vec2(2.5, .96);
    if (all(greaterThan(s, vec2(0))) && all(lessThan(s, vec2(1)))) {
      // how far it is to the edge of the figure, in the plate itself: the edge is as fine as the screen at any size
      vec2 both = vec2(textureLod(uSigns, s, uBlur * .5).r, textureLod(uSigns2, s, uBlur * .5).r);
      // a stencil leaves a hard edge: paint has crept under it here and there, and a little dust has settled round it
      vec2 dust = vec2(textureLod(uSigns, s, 5.).r, textureLod(uSigns2, s, 5.).r);
      float hard = clamp(thin.x * 38., .012, .45) + .16 * uBlur;
      both = max(smoothstep(.5 - hard, .5 + hard, both + (sand.r - .5) * .15 + (fine.g - .5) * .12), dust * .10 * smoothstep(.45, .75, sand.b));
      // without a bridge the middle of a nought would fall out of the plate
      float bridge = thin.y + .001 + .01 * uBlur;
      both *= smoothstep(.0175 - bridge, .0175 + bridge, abs(s.y - .5125) + (sand.a - .5) * .004);
      if (uCell > -5.) both = floor(at) == uCell ? both.gg : floor(at) == uCell + 1. ? both.rr : vec2(0);
      float turn = uSignMix * 1.4 - .2;
      float grown = smoothstep(turn - .18, turn + .18, fine.b * .4 + brush.r * .6);
      float ink = both.r * grown + both.g * (1. - grown);
      float worn = smoothstep(.62, .78, fine.r * .5 + brush.b * .5);
      color = mix(color, vec3(.022, .045, .135) * (.9 + .5 * fine.g), ink * (1. - worn * .75) * .92 * (1. - still));
    }
    // a door, shutters, a workshop: what else a street has between two numbers. The last stretch is for the stone
    if (uCell > -5. && still < .99) {
      float way = along / GAP, who = floor(way);
      vec2 m = vec2((.5 - fract(way)) * GAP / 1.4 + .5, vPos.y / 2.1);
      if (who >= 0. && who < 3. && all(greaterThan(m, vec2(0))) && all(lessThan(m, vec2(1)))) {
        // what stands in the opening stands a hand's length back: the eye meets the side of the wall first
        const float DEEP = .15;
        vec2 p = vec2((m.x - .5) * 1.4, vPos.y);
        vec4 hole = opening(who);
        float reveal = 0.;
        if (inside(p, hole, .001) > .5) {
          vec2 way_ = vec2(V.z, -V.y) / max(V.x, .05), toSun = vec2(-uSun.z, uSun.y) / max(uSun.x, .05);
          vec2 room = (mix(hole.xy, hole.zw, step(0., way_)) - p) / (way_ + vec2(1e-5));
          float deep = min(DEEP, min(room.x, room.y));
          p += way_ * deep;
          if (deep < DEEP) {
            reveal = 1.;
            N = room.x < room.y ? vec3(0, 0, sign(way_.x)) : vec3(0, -sign(way_.y), 0);
          }
          sunk = inside(p + toSun * deep, hole, .004 + deep * .05);
          // corners hold less sky
          vec2 near = min(p - hole.xy, hole.zw - p);
          open *= mix(1., (.42 + .58 * smoothstep(.0, .22, near.x)) * (.36 + .64 * smoothstep(.0, .34, hole.w - p.y)), deep / DEEP);
        }
        vec2 dx = dFdx(m) * vec2(.25, 1.), dy = dFdy(m) * vec2(.25, 1.);
        float k = exp2(uBlur * .8);
        vec2 m2 = vec2(p.x / 1.4 + .5, p.y / 2.1);
        vec4 t = textureGrad(uThings, vec2((m2.x + who) * .25, m2.y), dx * k, dy * k);
        float on = t.a * (1. - still);
        vec3 paint = pow(t.rgb / max(t.a, .01), vec3(2.2));
        paint = mix(vec3(luma(paint)), paint, .74);
        // the sides are the same lime, greyer where hands and rain get at it
        paint = mix(paint, vec3(.60, .62, .65) * (.8 + .25 * brush.g), reveal);
        color = mix(color, paint * (.82 + .34 * fine.g), on);
        if (reveal < .5) N.zy *= 1. - on * .7;
        if (who == 2. && uNight > 0.) {
          vec4 n = textureGrad(uThings, vec2((m2.x + 3.) * .25, m2.y), dx * k, dy * k);
          vec3 lamp = pow(n.rgb / max(n.a, .01), vec3(2.2));
          float lit_ = n.a * uNight * (1. - still);
          // its light lies along the sides of the opening
          color = mix(color, mix(lamp, vec3(.62, .36, .15), reveal), lit_);
          glow = lit_ * mix(smoothstep(.10, .5, n.r / max(n.a, .01)), .34, reveal);
        }
      }
    }
    // the foot of the wall: a hand and a half of rough cement, a finger thicker than the wall, never quite level
    float foot = .135 + (big.r - .5) * .05 + (fine.g - .5) * .012, below = vPos.y - foot;
    float skirt = smoothstep(.0025 + uBlur * .004, -.0025 - uBlur * .004, below);
    if (uCell > -5.) {
      float way = along / GAP;
      if (floor(way) == 0.) skirt *= 1. - inside(vec2(((.5 - fract(way)) * GAP), .5), vec4(-.53, 0., .53, 1.), .004);
    }
    vec3 cement = vec3(.33, .335, .34) * (.72 + .34 * fine.r + .30 * (sand.g - .5)) * (.86 + .28 * big.b);
    // whoever limed the wall for the words did not stop at the cement
    cement = mix(cement, vec3(.66, .685, .71) * (.92 + .14 * fine.g), still * .86);
    cement = mix(cement, vec3(.62, .64, .66), .55 * smoothstep(.42, .62, brush.g * .6 + fine.b * .4) * (.5 + .5 * lime));
    color = mix(color * (1. - .30 * smoothstep(.030, .0, below) * step(0., below)), cement, skirt * mix(1., .78, lime));
    // its upper edge is round and lies in the light; pieces have been kicked off it
    N.y += skirt * smoothstep(-.016, -.002, below) * 1.3;
    N.zy += (sand.xy - .5) * .5 * skirt * close;
    color *= 1. - skirt * .5 * smoothstep(.70, .76, big.a * .45 + fine.a * .6);
    // damp, and green where the slabs meet it
    color *= 1. - skirt * .45 * smoothstep(.05, .0, vPos.y + (fine.r - .5) * .05);
    color = mix(color, vec3(.085, .11, .05) * (.6 + .8 * sand.b), skirt * .7 * smoothstep(.055, .0, vPos.y + (fine.b - .5) * .10) * smoothstep(.42, .60, big.g));
    float splash = smoothstep(.42, 0., vPos.y + (big.a - .5) * .3 + (fine.r - .5) * .12);
    color *= 1. - splash * .38 * (1. - still) * (1. - skirt);
    open *= .62 + .38 * smoothstep(0., .5, vPos.y);
    // every wall ends somewhere: a joint each six metres gives the eye a pace
    float joint = abs(fract(along / 6.4) - .5) * 6.4 + (fine.g - .5) * .003;
    color *= 1. - .55 * smoothstep(.012, .004, joint) * (1. - still);
    still = light;
  } else if (uPart < 1.5) {
    vec2 q = vec2(vPos.x, along);
    N = vec3(0, 1, 0);
    vec4 big = texture(uNoise, q * .13, uBlur), fine = texture(uNoise, q * 1.9, uBlur), grit = texture(uNoise, q * 7.3, uBlur);
    if (vPos.x < CURB) {
      vec2 g = q / vec2(.62, .9);
      g.y += .5 * mod(floor(g.x), 2.);
      vec2 id = floor(g), f = (fract(g) - .5) * vec2(.62, .9);
      vec4 lot = texture(uNoise, id * .173), corner = texture(uNoise, id * .291 + sign(f) * .17);
      float tone = lot.r, near_ = exp(-far * .35) * exp(-uBlur * .5);
      vec4 sand = texture(uNoise, q * 29., uBlur);
      vec2 d = vec2(.31, .45) - abs(f);
      // every corner is a little round, and some have been knocked off
      float round_ = .010 + .045 * smoothstep(.56, .78, corner.b) * (.7 + .6 * fine.g);
      float gap = all(lessThan(d, vec2(round_))) ? round_ - length(round_ - d) : min(d.x, d.y);
      bool across = d.x < d.y;
      float foot = (across ? fwidth(q.x) : fwidth(q.y)) * 1.2;
      gap += ((grit.b - .5) * .0045 + (sand.b - .5) * .003) * min(1., .006 / foot);
      // half of the joint belongs to this slab. Thinner than a pixel, it is a grey line and not a row of dots
      float half_ = .0032 + .0030 * corner.r;
      float joint = min(clamp((half_ - gap) / foot + .5, 0., 1.), 2. * half_ / foot);
      color = vec3(.330, .345, .370) * (.66 + .62 * tone) * (.70 + .6 * big.g) * (.84 + .32 * grit.r);
      // warm and cold stone from the same quarry, and rows that were laid again later
      color *= mix(vec3(1.05, 1., .93), vec3(.95, 1., 1.06), lot.g);
      // split stone: small pits with a dark floor, and grains that catch the light
      color *= 1. + (sand.r - .5) * .55 * near_ - .38 * smoothstep(.62, .72, grit.a * .55 + sand.g * .45) * near_;
      N.xz += (lot.rg - .5) * .11 + (fine.xy - .5) * .20 * exp(-far * .2) + (grit.xy - .5) * .30 * exp(-far * .4) + (sand.xy - .5) * .34 * near_;
      // feet have rounded the edges, and no two slabs lie at the same height: one lip in the light, one in the shade
      vec2 out_ = across ? vec2(sign(f.x), 0.) : vec2(0., sign(f.y));
      float lip = smoothstep(.012 + .010 * grit.a, .002, gap) * (1. - joint) * min(1., .012 / foot), step_ = fract(dot(id, vec2(.37, .61)) + dot(out_, vec2(.23, .41)));
      N.xz += out_ * lip * (.45 + .35 * step_);
      color *= 1. - lip * .22 * smoothstep(.45, .9, step_) + lip * .10;
      // sand has been swept into the joints; it is damp lower down, and moss has found the quiet ones
      vec3 fill = mix(vec3(.175, .160, .135), vec3(.105, .098, .088), grit.g) * (.75 + .6 * sand.r);
      float quiet = smoothstep(.50, .66, big.b * .6 + fine.a * .4) + smoothstep(.75, .05, vPos.x - WALL + fine.b * .3);
      fill = mix(fill, vec3(.085, .120, .042) * (.6 + .9 * sand.g), clamp(quiet, 0., 1.) * .85);
      color = mix(color, fill * (.55 + .45 * step_), joint);
      N.xz *= 1. - joint * .5;
      // some of the moss creeps out over the stone
      color = mix(color, vec3(.12, .15, .065) * (.6 + .8 * sand.g), smoothstep(.030, .0, gap) * smoothstep(.62, .74, fine.a * .5 + grit.g * .3 + big.b * .25) * .75 * clamp(quiet, 0., 1.));
      // dust, sand and old leaves gather where the slabs meet the wall, and nothing there is a straight line
      float heap = vPos.x - WALL - .012 - .055 * fine.r * (.4 + big.a) - .012 * sand.r;
      float litter = smoothstep(.010 + uBlur * .01, -.010, heap);
      color = mix(color, mix(vec3(.150, .135, .110), vec3(.085, .105, .045), smoothstep(.45, .62, big.g)) * (.55 + .9 * sand.r), litter * .92);
      N.xz += (sand.xy - .5) * .8 * litter * near_;
      color *= 1. - .30 * smoothstep(.05, .0, abs(heap)) * (1. - litter);
      // grey rounds of old chewing gum, a polished track in the middle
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
        float many = mix(.62, .43, uGround.y) + .10 * smoothstep(.1, 1.0, vPos.x - WALL);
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
      if (uGround.x > 0.) {
        // snow keeps to the foot of the wall and to the kerb; in the middle it has been walked away
        float track = smoothstep(.62, .15, abs(vPos.x - .05 + (big.r - .5) * .5));
        float lies = big.g * .50 + fine.b * .34 + grit.r * .10 - track * .20 + smoothstep(.40, .0, vPos.x - WALL) * .30 + smoothstep(CURB - .5, CURB, vPos.x) * .16 + joint * .05;
        float at = 1. - uGround.x * .62;
        float snow = smoothstep(at, at + .05, lies);
        float deep = smoothstep(at, at + .22, lies);
        color = mix(color * (1. - .30 * uGround.x), vec3(.78, .82, .88) * (.84 + .14 * deep + .10 * (grit.g - .5)), snow);
        N = normalize(mix(N, vec3((fine.r - .5) * .5 + (grit.r - .5) * .3, 1., (fine.g - .5) * .5 + (grit.g - .5) * .3), snow));
        // its thin edge is wet and dark
        color *= 1. - .30 * smoothstep(at - .05, at, lies) * (1. - snow);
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
  if (direct > 0.) direct *= mix(shaded(vPos, vec3(1, 0, 0) * step(uPart, .5) + N * step(.5, uPart)) * leaves(vPos) * sunk, 1., still);
  // the pair keeps the sky off the ground right under it
  float under = uPart > .5 && uPart < 1.5 ? 1. - .5 * exp(-dot(vPos.xz - uStand.xz, vPos.xz - uStand.xz) * 7.) : 1.;
  if (uPart > .5 && uPart < 1.5) {
    // right under a hem no sky gets in at all
    vec2 a = vPos.xz - uFeet.xy, b = vPos.xz - uFeet.zw;
    under *= (1. - .72 * exp(-dot(a, a) * 170.)) * (1. - .72 * exp(-dot(b, b) * 170.)) * (1. - .28 * exp(-dot(a, a) * 26.)) * (1. - .28 * exp(-dot(b, b) * 26.));
  }
  if (uPart > .5 && uPart < 1.5) {
    vec2 a = vPos.xz - uFeet2.xy, b = vPos.xz - uFeet2.zw;
    under *= (1. - .72 * exp(-dot(a, a) * 170.)) * (1. - .72 * exp(-dot(b, b) * 170.)) * (1. - .34 * exp(-dot(a, a) * 20.)) * (1. - .34 * exp(-dot(b, b) * 20.));
  }
  if (uPart < 1.5) {
    vec2 stone = ledge(vPos);
    direct *= stone.x;
    open *= stone.y;
  }
  // a white morning wall: the shade of the pair is cut out of it, sharp at the feet
  under *= 1. - .52 * uGround.z * (1. - smoothstep(.0, .55, direct)) * step(uPart, 1.5);
  vec3 lit = uSunColor * direct + (uSky * (.55 + .45 * N.y) + uBounce * .5 * max(0., .4 - N.y * .4)) * open * under;
  if (uNight > 0. && uPart < 1.5) {
    // each lamp throws a round of warm light on the wall and the slabs; only the nearest one meets the pair
    vec3 warm = vec3(0);
    for (int i = -1; i < 2; i++) {
      vec3 L = uLamp + vec3(0, 0, float(i) * GAP) - vPos;
      float d2 = dot(L, L);
      float cone = smoothstep(.62, .96, L.y / sqrt(d2));
      float one = max(dot(N, L), 0.) / sqrt(d2) * 6.4 / d2 * cone;
      if (i == 0 && one > 0.) one *= shaded(vPos, N);
      warm += uLampColor * one;
    }
    // and the window lies on the pavement in front of it
    float in_ = (along / GAP - 2.5) * GAP;
    if (uCell > -5. && uPart > .5) warm += vec3(1., .50, .16) * 1.1 * exp(-in_ * in_ * 1.5) * exp(-max(0., vPos.x - WALL) * 1.5);
    lit = mix(lit, (uSky * (.55 + .45 * N.y)) * open * under + warm, uNight);
  }
  if (uPart > .5 && uPart < 1.5) lit += uSunColor * .10 * exp(-max(0., vPos.x - WALL) * 1.6);
  vec3 c = color * lit;
  c = mix(c, color * vec3(1.9, 1.75, 1.5), glow);
  c = mix(c, mix(vec3(.70, .78, .88) * .95, vec3(.012, .018, .036), uNight), 1. - exp(-max(0., far - 4.) * .035));
  outColor = vec4(develop(c * uDim), 1.);
}
`;
