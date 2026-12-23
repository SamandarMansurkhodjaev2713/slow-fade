import { PLACE } from './jeans.glsl';

/** A frame that lies on the moving cloth: across, up the leg, out. */
const FRAME = /* glsl */ `
struct Frame { vec3 p, t, b, n; float open; };
Frame settle(vec4 cell, float hand) {
  int i = int(cell.x + .5), w = int(cell.y + .5);
  vec2 f = cell.zw;
  vec4 a = place(i), b = place(i + 1), c = place(i + w), d = place(i + w + 1);
  Frame o;
  vec4 p = mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  o.p = p.xyz;
  o.open = p.w;
  o.n = normalize(mix(mix(face(i), face(i + 1), f.x), mix(face(i + w), face(i + w + 1), f.x), f.y));
  vec3 up = mix(a.xyz, b.xyz, f.x) - mix(c.xyz, d.xyz, f.x);
  o.b = normalize(up - o.n * dot(up, o.n));
  o.t = cross(o.b, o.n) * hand;
  return o;
}
`;

export const PARTS_VERT = /* glsl */ `
in vec4 cell;
in vec3 offset, facing;
in vec4 stuff;
uniform float uHalf;
out vec3 vPos, vNormal, vTangent, vUp;
out vec4 vStuff;
out float vOpen, vHand;
${PLACE}
${FRAME}
void main() {
  vHand = cell.x < uHalf ? -1. : 1.;
  Frame f = settle(cell, vHand);
  vPos = f.p + f.t * offset.x + f.b * offset.y + f.n * offset.z;
  vNormal = normalize(f.t * facing.x + f.b * facing.y + f.n * facing.z);
  vTangent = f.t;
  vUp = f.b;
  vStuff = stuff;
  vOpen = f.open;
  gl_Position = projectionMatrix * viewMatrix * vec4(vPos, 1.);
}
`;

export const PARTS_FRAG = /* glsl */ `
in vec3 vPos, vNormal, vTangent, vUp;
in vec4 vStuff;
in float vOpen, vHand;
out vec4 outColor;
uniform float uYears, uDim;
uniform sampler2D uBrand;

// what bright metal sees around it: sky above, the lit wall on one side, slabs below
vec3 mirror(vec3 r) {
  vec3 c = mix(vec3(.10, .11, .13), uSky * 1.1, smoothstep(-.15, .3, r.y));
  c = mix(c, uBounce * 1.5, smoothstep(.1, .8, -r.x) * smoothstep(.75, .1, abs(r.y)));
  return c;
}

void main() {
  vec3 V = normalize(cameraPosition - vPos), N = normalize(vNormal);
  vec2 q = vStuff.xy;
  float kind = vStuff.z, tone = vStuff.w;
  vec3 color, c;
  if (kind < .5 || kind > 3.5) {
    bool turned = kind > 3.5;
    // folded edges are the first to go white
    float rim = 1. - smoothstep(.55, .97, dot(N, cross(vTangent * vHand, vUp)));
    float w = turned ? .3 : .04 + .27 * uYears + rim * uYears * .16;
    Cloth k = denim(turned ? q : vec2(q.x, q.y), w, turned ? 1. : 0.);
    color = k.color;
    if (turned) {
      color = mix(color, indigo(.35), .16) * .92;
      // the two closed edges of the cloth meet at the outseam: white tape, one red thread in each
      float d = abs(q.x);
      float tape = smoothstep(.0125, .0118, d);
      vec3 white = vec3(.66, .67, .66) * (.75 + .35 * grain(q * vec2(420., 90.)).g);
      white = mix(white, vec3(.46, .022, .018), smoothstep(.0011, .0007, abs(d - .0062)));
      color = mix(color, white, tape);
      color *= 1. - .75 * smoothstep(.0009, .0003, d);
    }
    N = normalize(N + vTangent * k.tilt.x * .8 + vUp * k.tilt.y * .8);
    c = cotton(vPos, N, V, color * (.45 + .55 * tone), k.fuzz, vOpen);
  } else if (kind < 1.5) {
    color = mix(vec3(.52, .235, .045), vec3(.58, .38, .17), uYears * .7) * (.8 + .4 * tone);
    float twist = .7 + .3 * sin(q.x * 9000. + q.y * 5000.);
    c = cotton(vPos, N, V, color * twist, .6, vOpen);
  } else if (kind < 2.5) {
    float patina = smoothstep(.35, .7, grain(vPos.xy * 23. + q * 60.).r) * (.35 + .4 * uYears);
    float rough = .22 + .3 * patina;
    vec3 f0 = mix(vec3(.93, .50, .30), vec3(.36, .17, .10), patina);
    vec3 H = normalize(uSun + V);
    float nh = max(dot(N, H), 0.), nl = max(dot(N, uSun), 0.), nv = max(dot(N, V), .05);
    float a = rough * rough, d = nh * nh * (a * a - 1.) + 1.;
    float spec = a * a / (3.14159 * d * d) * .25 / max(nv, .2);
    float direct = nl * shaded(vPos, N) * leaves(vPos);
    c = f0 * (mirror(reflect(-V, N)) * vOpen + uSunColor * direct * min(spec, 6.) + uSunColor * direct * .06);
  } else {
    // vegetable-tanned leather darkens with hands and sun
    float print = texture(uBrand, q).r;
    vec4 g = grain(q * vec2(1.1, .7));
    color = mix(vec3(.42, .235, .115), vec3(.17, .075, .03), uYears * .75 + (g.r - .5) * .3) * (.85 + .3 * grain(q * 5.).g);
    color *= 1. - print * .62;
    vec2 e = vec2(dFdx(print), dFdy(print));
    N = normalize(N + vTangent * e.x * .4 + vUp * e.y * .4);
    float direct = max(dot(N, uSun), 0.) * shaded(vPos, N) * leaves(vPos);
    vec3 H = normalize(uSun + V);
    c = cotton(vPos, N, V, color, .1, vOpen) + uSunColor * direct * pow(max(dot(N, H), 0.), 26.) * .08;
  }
  outColor = vec4(develop(c * uDim), 1.);
}
`;

/** One stitch is a short bead of thread that dives into the cloth at both ends. Thousands are drawn at once. */
export const STITCH_VERT = /* glsl */ `
in vec4 cell;
in vec2 turn;
uniform float uHalf;
out vec3 vPos, vNormal, vTangent, vUp;
out vec4 vStuff;
out float vOpen, vHand;
${PLACE}
${FRAME}
void main() {
  vHand = cell.x < uHalf ? -1. : 1.;
  Frame f = settle(cell, vHand);
  float s = sin(turn.x), c = cos(turn.x);
  vec3 along = f.t * c + f.b * s, across = f.b * c - f.t * s;
  float bow = 1. - position.x * position.x;
  // sewn seams stand proud, so a stitch starts above the ribbon it holds
  vPos = f.p + along * position.x * turn.y + across * position.y * .00052 + f.n * (.0014 + bow * .0008 + position.z * .0005);
  vNormal = normalize(across * position.y + f.n * (position.z + .2) - along * position.x * .4);
  vTangent = along;
  vUp = across;
  vStuff = vec4(position.x * turn.y, position.y * .0005, 1., .5 + .5 * fract(cell.x * .37 + cell.z * 7.));
  vOpen = f.open;
  gl_Position = projectionMatrix * viewMatrix * vec4(vPos, 1.);
}
`;
