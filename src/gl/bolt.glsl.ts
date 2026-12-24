/**
 * A long way over the page is one pull: the old picture is cloth, it is rolled up from the edge the new
 * one comes from, and the roll goes over the screen with the wrong side out.
 */
export const BOLT_FRAG = `precision highp float;
uniform sampler2D uOld;
uniform vec3 uPull; // how far it is rolled up, which way it goes, width of the picture in heights
in vec2 vUv;
out vec4 outColor;
void main() {
  float up = uPull.y > 0. ? vUv.y : 1. - vUv.y;
  // the more there is on the roll, the thicker it is
  float r = mix(.030, .075, sqrt(uPull.x)), edge = mix(-r * 1.05, 1. + r * 1.3, uPull.x);
  edge += .006 * sin(vUv.x * 7. + uPull.x * 3.) * (1. - uPull.x);
  float d = up - edge;
  if (d < -r) {
    // its shade runs ahead over the new picture
    outColor = vec4(vec3(0.), .46 * exp((d + r) * 13.));
    return;
  }
  vec3 old = texture(uOld, vUv).rgb;
  if (d > r) {
    outColor = vec4(old * (1. - .40 * exp((r - d) * 26.)), 1.);
    return;
  }
  float t = d / r, round_ = sqrt(max(0., 1. - t * t)), along = (edge * 1.6 + asin(t) * r) * uPull.y, x = vUv.x * uPull.z;
  // three white threads to one blue, laid on a slant
  float slant = (x - along) * 150., thin = clamp(fwidth(slant) * 1.4, .0, 1.);
  float rib = mix(smoothstep(.12, .42, abs(fract(slant) - .5)), .62, thin);
  vec3 c = mix(vec3(.47, .55, .68), vec3(.80, .835, .87), rib);
  // the edge the old loom closes by itself, with the red thread in it
  float side = min(x, uPull.z - x);
  c = mix(c, vec3(.93, .93, .91), smoothstep(.0325, .031, side));
  c = mix(c, vec3(.70, .08, .06), smoothstep(.0018, .0008, abs(side - .021)));
  float light = .30 + .78 * round_ * (.72 + .28 * t);
  outColor = vec4(c * light, 1.);
}
`;
