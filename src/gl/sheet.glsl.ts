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
// the loom: how far up the cloth is woven, where the shuttle is in this row, half the width on screen
uniform vec3 uLoom;

void main() {
  vec2 q = vCloth + uKnee;
  vec2 m = (floor(vCloth / PITCH) + .5) * PITCH / WORDS + .5;
  float words = step(.5, texture(uWords, m).r);
  float w = .02 + texture(uClose, vec2(vCloth.x, -vCloth.y) / CLOSE_SIZE + .5).r * .95;
  Cloth c = denim(q, w, words);
  vec3 N = normalize(vec3(c.tilt, 1.));
  vec3 V = normalize(cameraPosition - vPos);
  float row = vCloth.y - uLoom.x;
  float laid = row < -PITCH.y ? 1. : row < 0. ? step(vCloth.x, uLoom.y) : 0.;
  vec3 color = c.color;
  if (laid < .5) {
    // warp alone: taut blue threads with the dark of the loom between them, half of them lifted
    vec2 p = q / PITCH;
    float id = floor(p.x), up = mod(id + floor(uLoom.x / PITCH.y), 2.);
    float u = (fract(p.x) - .5) * 2.;
    float open = smoothstep(0., .012, row);
    float body = sqrt(max(0., 1. - u * u * (1.15 + .35 * open)));
    float fibre = grain(vec2(p.x * .17, p.y * .02)).r;
    color = indigo(.10 + .06 * fibre) * body * mix(.30, 1.5, up) * (.7 + .6 * fibre);
    N = normalize(vec3(u * .8, 0., 1.));
  }
  vec3 lit = cotton(vPos, N, V, color, c.fuzz, 1.);
  // the pick just laid is still bright: nothing has pressed it down yet
  float tail = uLoom.y - vCloth.x;
  if (row > -PITCH.y * 1.2 && row < PITCH.y * .4 && tail > 0.) lit += vec3(.62, .64, .66) * exp(-tail / .03) * step(laid, 2.) * .8;
  // boxwood shuttle with a steel tip, blurred by its own speed
  vec2 s = vec2(vCloth.x - uLoom.y - .009, row - .0016);
  float hull = length(vec2(max(abs(s.x) - .006, 0.) * .34, s.y)) - .0019 * (1. - .25 * smoothstep(.0, .009, abs(s.x)));
  float boat = smoothstep(.0003, -.0003, hull) * step(.0, uLoom.z);
  if (boat > 0.) {
    float round = clamp(-hull / .0019, 0., 1.);
    vec3 wood = vec3(.36, .19, .075) * (.75 + .5 * grain(vec2(s.x * 7., s.y * 90.)).r);
    wood = mix(wood, vec3(.55, .56, .58), smoothstep(.0095, .0105, abs(s.x)));
    lit = mix(lit, wood * (.35 + 1.5 * sqrt(round) * (.6 + .4 * smoothstep(-.001, .0016, s.y))), boat);
  }
  float shadow = smoothstep(.006, .0, length(vec2(max(abs(s.x) - .008, 0.) * .5, s.y + .003))) * uLoom.z * (1. - boat);
  outColor = vec4(develop(lit * (1. - .6 * shadow) * uDim), 1.);
}
`;
