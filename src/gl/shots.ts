import { Vector3 } from 'three';

export type Hold = 'wall' | 'seam' | 'knee' | 'pocket' | 'hem' | 'thigh';
/** Places on the leg: angle from the middle of the front, metres down from the waist. */
export const SPOTS: Record<Exclude<Hold, 'wall'>, readonly [number, number]> = {
  seam: [0.55, 0.36],
  knee: [0.4, 0.545],
  pocket: [0.72, 0.165],
  hem: [1.15, 0.925],
  thigh: [0.1, 0.285],
};

/** One set-up of the camera, in metres from the point it follows. */
export interface Shot {
  /** What the camera holds on to. `wall` is where the shadow of the whole pair falls. */
  readonly hold: Hold;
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
  m0: ['seam', [0.62, 0.05, 0.42], [0, 0, 0], 27, [0.36, 0], 0.8, 1.4, 0],
  m6: ['knee', [0.6, 0.05, 0.36], [0, 0, 0], 27, [-0.46, 0], 0.8, 1.4, 6],
  m12: ['pocket', [0.42, 0.02, 0.46], [0, 0, 0], 27, [0.32, 0], 0.8, 1.8, 12],
  m18: ['hem', [0.6, 0.1, 0.26], [0, 0, 0], 27, [-0.4, -0.42], 0.8, 1.6, 18],
  m24: ['thigh', [0.24, 0.04, 0.72], [0, 0, 0], 27, [0.34, 0], 0.8, 1.2, 24],
  straight: ['wall', [2.6, 0.12, 0.9], [0, 0, 0], 27, [0.3, 0], 0, 0, 24],
  taper: ['wall', [2.7, 0.1, -0.5], [0, 0, 0], 27, [-0.3, 0], 0, 0, 24],
  wide: ['wall', [2.5, 0.3, 1.5], [0, 0, 0], 27, [0.3, 0], 0, 0, 24],
  why: ['wall', [2.5, 0.3, 1.5], [0, 0, 0], 27, [0.3, 0], 0, 0, 24],
  label: ['wall', [2.5, 0.3, 1.5], [0, 0, 0], 27, [0.3, 0], 0, 0, 24],
});
/** The phone is a stage of its own: the cloth is in the upper part, the words under it. */
export const TALL = table<Place>({
  m0: ['seam', [0.62, 0.05, 0.5], [0, 0, 0], 32, [0, 0.26], 0.8, 1.2, 0],
  m6: ['knee', [0.68, 0.06, 0.36], [0, 0, 0], 32, [0, 0.26], 0.8, 1.2, 6],
  m12: ['pocket', [0.44, 0.02, 0.5], [0, 0, 0], 32, [0, 0.26], 0.8, 1.6, 12],
  m18: ['hem', [0.66, 0.08, 0.32], [0, 0, 0], 32, [0, 0.26], 0.8, 1.4, 18],
  m24: ['thigh', [0.24, 0.04, 0.8], [0, 0, 0], 32, [0, 0.26], 0.8, 1, 24],
  straight: ['wall', [2.7, 0.12, 0.7], [0, 0, 0], 32, [0, 0.3], 0, 0, 24],
  taper: ['wall', [2.7, 0.1, -0.4], [0, 0, 0], 32, [0, 0.3], 0, 0, 24],
  wide: ['wall', [2.6, 0.3, 1.1], [0, 0, 0], 32, [0, 0.3], 0, 0, 24],
  why: ['wall', [2.6, 0.3, 1.1], [0, 0, 0], 32, [0, 0.3], 0, 0, 24],
  label: ['wall', [2.6, 0.3, 1.1], [0, 0, 0], 32, [0, 0.3], 0, 0, 24],
});
