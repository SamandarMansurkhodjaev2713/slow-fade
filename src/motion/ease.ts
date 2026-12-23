export const clamp = (v: number, a = 0, b = 1): number => Math.min(b, Math.max(a, v));
export const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
export const smooth = (t: number): number => {
  const c = clamp(t);
  return c * c * (3 - 2 * c);
};
export const span = (v: number, a: number, b: number): number => clamp((v - a) / (b - a));
/**
 * Cloth has weight and friction but no spring: it follows, falls behind and stops. `rate` is how
 * many times a second the remaining distance shrinks by e, whatever the frame rate.
 */
export const follow = (from: number, to: number, rate: number, dt: number): number =>
  to + (from - to) * Math.exp(-rate * dt);
