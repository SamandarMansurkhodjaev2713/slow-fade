import { mix, smooth, span } from '../motion/ease';
import type { Cut } from '../state/cuts';
import type { Shape } from './pack';

/** How much of its width a leg keeps at the thigh, the knee and the hem. The straight one is as sewn. */
const LEGS: Record<Cut, readonly [number, number, number]> = {
  straight: [1, 1, 1],
  taper: [1.02, 0.88, 0.74],
  wide: [1.1, 1.26, 1.36],
};
const BINS = 48;
/** Heights on the standing pair, metres: middle of the knee, crotch, where the hip begins. */
const [AT_KNEE, CROTCH, HIP] = [0.42, 0.7, 0.86];

/** The legs of a pair taken in or let out round their own middle. side: which leg a point belongs to. */
export function tailored(shape: Shape, side: Int8Array, to: Cut): Shape {
  const [thigh, knee, hem] = LEGS[to];
  const count = side.length;
  const points = shape.points.slice();
  const bones = new Float32Array(BINS * 4);
  const n = new Float32Array(BINS * 2);
  for (let base = 0; base < points.length; base += count * 3) {
    bones.fill(0);
    n.fill(0);
    const each = (fn: (k: number, y: number, side: number) => void): void =>
      side.forEach((s, i) => {
        const k = base + i * 3;
        const y = points[k + 1] ?? 0;
        if (s && y < HIP) fn(k, y, s);
      });
    // the middle of each leg at each height
    each((k, y, s) => {
      const b = Math.min(BINS - 1, Math.floor((y / HIP) * BINS)) * 2 + (s > 0 ? 0 : 1);
      n[b] = (n[b] ?? 0) + 1;
      bones[b * 2] = (bones[b * 2] ?? 0) + (points[k] ?? 0);
      bones[b * 2 + 1] = (bones[b * 2 + 1] ?? 0) + (points[k + 2] ?? 0);
    });
    n.forEach((many, b) => {
      for (const a of [0, 1]) bones[b * 2 + a] = (bones[b * 2 + a] ?? 0) / Math.max(1, many);
    });
    each((k, y, s) => {
      const wide =
        y > AT_KNEE
          ? mix(mix(knee, thigh, smooth(span(y, AT_KNEE, CROTCH))), 1, smooth(span(y, CROTCH, HIP)))
          : mix(hem, knee, smooth(span(y, 0.03, AT_KNEE)));
      const f = Math.min(BINS - 1.001, Math.max(0, (y / HIP) * BINS - 0.5));
      const b = Math.floor(f);
      const at = (axis: number): number => {
        const o = b * 4 + (s > 0 ? 0 : 2) + axis;
        return mix(bones[o] ?? 0, bones[o + 4] ?? 0, f - b);
      };
      const [cx, cz] = [at(0), at(1)];
      let x = cx + ((points[k] ?? 0) - cx) * wide;
      // the legs may touch, but they do not go through each other
      if (y < CROTCH + 0.06 && wide > 1)
        x = s * Math.max(s * x, mix(0.004, s * x, smooth(span(y, CROTCH - 0.02, CROTCH + 0.06))));
      points[k] = x;
      points[k + 2] = cz + ((points[k + 2] ?? 0) - cz) * wide;
    });
  }
  return { ...shape, points };
}
