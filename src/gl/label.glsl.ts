/** A piece of satin caught under the waistband by its upper edge. The rest of it hangs and curls a little. */
export const LABEL_VERT = /* glsl */ `
uniform vec3 uAt, uStand;
uniform vec2 uSize;
uniform float uYaw;
out vec3 vPos, vNormal;
out vec2 vUv;
vec3 turn(vec3 v) { float c = cos(uYaw), s = sin(uYaw); return vec3(v.x * c + v.z * s, v.y, -v.x * s + v.z * c); }
vec3 hang(vec2 p) {
  float down = .5 - p.y;
  // it follows the round of the waist, and its free end comes forward
  float z = p.x * p.x * .020 + down * down * .0085 + .0012 * sin(p.x * 7. + down * 5.) * down;
  return vec3(p.x * uSize.x, -down * uSize.y, z);
}
void main() {
  vec3 p = hang(position.xy), a = hang(position.xy + vec2(.02, 0.)), b = hang(position.xy + vec2(0., .02));
  vUv = position.xy + .5;
  vNormal = turn(normalize(cross(a - p, b - p)));
  vPos = turn(uAt + p) + uStand;
  gl_Position = projectionMatrix * viewMatrix * vec4(vPos, 1.);
}
`;
export const LABEL_FRAG = /* glsl */ `
in vec3 vPos, vNormal;
in vec2 vUv;
out vec4 outColor;
uniform sampler2D uLabelMap;
uniform vec2 uSize;
uniform float uDim;
void main() {
  vec3 V = normalize(cameraPosition - vPos), N = normalize(vNormal);
  if (!gl_FrontFacing) N = -N;
  vec2 p = vUv * uSize, e = min(p, uSize - p);
  vec3 print = pow(texture(uLabelMap, vUv).rgb, vec3(2.2));
  // satin: ribs of weft with a warp thread over every other one
  vec2 t = vec2(p.x / .00022, p.y / .00034);
  float fine = 1. - smoothstep(.25, .5, max(fwidth(t.x), fwidth(t.y)));
  float rib = .82 + (.22 * sin(t.y * 6.2832) + .07 * sin(t.x * 3.1416 + floor(t.y) * 3.1416)) * fine + .16 * (grain(p * vec2(500., 60.)).r - .5);
  vec3 color = print * rib;
  // caught along the top in one row of thread, folded once in the box it came in
  float k = fract(p.x / .0031) - .5, top = uSize.y - p.y - .0032;
  float body = length(vec2(top + k * .0002, max(abs(k * .0031) - .00100, 0.)));
  float thread_ = smoothstep(.00042, .00028, body);
  color *= 1. - .4 * smoothstep(.0012, .0004, body) * (1. - thread_);
  color = mix(color, vec3(.52, .26, .055) * (.7 + .6 * grain(p * 900.).g), thread_);
  float bent = exp(-square((p.y - uSize.y * .46) / .0007));
  color *= 1. - .10 * bent;
  // ends are cut hot, so the edge is a hard bright line
  color = mix(color, vec3(.70), .4 * smoothstep(.0005, .0002, min(e.x, p.y)));
  vec4 dent = grain(p * 9.);
  vec3 side = normalize(dFdx(vPos)), up = normalize(dFdy(vPos));
  N = normalize(N + (side * (dent.r - .5) + up * (dent.g - .5)) * .22);
  vec3 c = cotton(vPos, N, V, color, .15, 1.);
  // satin floats catch the sky at a low angle
  c += uSky * .10 * square(clamp(1. - dot(N, V), 0., 1.)) * rib;
  outColor = vec4(develop(c * uDim), 1.);
}
`;
