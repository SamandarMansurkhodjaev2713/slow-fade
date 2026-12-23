import { Vector3 } from 'three';

/** One set-up of the camera, in metres from the point it follows. */
export interface Shot {
  /** What the camera holds on to. `pair` is the middle of the pair, which does not swing. */
  readonly hold: 'pair' | 'knee' | 'pocket' | 'hem' | 'hips' | 'waist';
  readonly eye: Vector3;
  readonly look: Vector3;
  readonly fov: number;
  /** Moves the picture sideways and up, in halves of the screen, to leave room for words. */
  readonly shift: readonly [number, number];
  /** How much of the swing of the held point the camera follows. */
  readonly grip: number;
  /** Softness of the street behind. */
  readonly blur: number;
  readonly months: number;
}
type Row = readonly [
  Shot['hold'],
  readonly [number, number, number],
  readonly [number, number, number],
  number,
  readonly [number, number],
  number,
  number,
  number,
];
const shot = ([hold, eye, look, fov, shift, grip, blur, months]: Row): Shot => ({
  hold,
  eye: new Vector3(...eye),
  look: new Vector3(...look),
  fov,
  shift,
  grip,
  blur,
  months,
});
const table = <K extends string>(rows: Record<K, Row>): Record<K, Shot> =>
  Object.fromEntries(Object.entries<Row>(rows).map(([k, r]) => [k, shot(r)])) as Record<K, Shot>;

export type Place =
  'm0' | 'm6' | 'm12' | 'm18' | 'm24' | 'straight' | 'taper' | 'wide' | 'why' | 'label';

export const WIDE = table<Place>({
  m0: ['pair', [1.35, 0.42, 3.1], [0, 0, 0], 27, [0.22, 0], 0, 0, 0],
  m6: ['knee', [0.62, 0.1, 0.86], [0, 0.0, 0], 27, [-0.3, 0], 0.75, 1.6, 6],
  m12: ['pocket', [0.36, 0.05, 0.66], [0, 0, 0], 27, [0.3, 0], 0.9, 2.4, 12],
  m18: ['hem', [0.62, 0.1, 0.34], [0, 0.03, 0], 27, [-0.3, 0.05], 0.75, 1.8, 18],
  m24: ['hips', [0.3, 0.1, 1.15], [0, -0.05, 0], 30, [0.26, 0], 0.9, 1.4, 24],
  straight: ['pair', [1.1, -0.2, 2.9], [0, 0, 0], 27, [0.24, 0], 0, 0, 24],
  taper: ['pair', [3.3, 0.1, 0.25], [0, 0, 0], 27, [-0.24, 0], 0, 0, 24],
  wide: ['pair', [1.5, 0.5, -2.7], [0, 0, 0], 27, [0.24, 0], 0, 0, 24],
  why: ['pair', [1.5, 0.5, -2.7], [0, 0, 0], 27, [0.24, 0], 0, 0, 24],
  label: ['waist', [0.0, 0.5, -0.75], [0, -0.06, 0], 27, [0.26, 0], 0.9, 1.4, 24],
});
/** The phone is a stage of its own: the pair stands in the upper part, the words under it. */
export const TALL = table<Place>({
  m0: ['pair', [1.2, 0.3, 3.6], [0, 0, 0], 32, [0, 0.27], 0, 0, 0],
  m6: ['knee', [0.5, 0.08, 0.95], [0, 0, 0], 32, [0, 0.26], 0.75, 1.4, 6],
  m12: ['pocket', [0.24, 0.05, 0.72], [0, 0, 0], 32, [0, 0.26], 0.9, 2.2, 12],
  m18: ['hem', [0.85, 0.12, 0.8], [0, 0.03, 0], 32, [0, 0.24], 0.35, 1.6, 18],
  m24: ['hips', [0.2, 0.06, 1.25], [0, 0, 0], 32, [0, 0.26], 0.9, 1.2, 24],
  straight: ['pair', [0.8, -0.2, 3.7], [0, 0, 0], 32, [0, 0.27], 0, 0, 24],
  taper: ['pair', [3.8, 0.1, 0.3], [0, 0, 0], 32, [0, 0.27], 0, 0, 24],
  wide: ['pair', [1.4, 0.4, -3.4], [0, 0, 0], 32, [0, 0.27], 0, 0, 24],
  why: ['pair', [1.4, 0.4, -3.4], [0, 0, 0], 32, [0, 0.27], 0, 0, 24],
  label: ['waist', [0, 0.5, -0.8], [0, -0.04, 0], 32, [0, 0.27], 0.9, 1.2, 24],
});
