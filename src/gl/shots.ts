import { KNEE, type Spot } from './garment';

/** A place on the pattern, or a point of the pair as it stands: metres from the middle of the slabs under it. */
export type Hold = Spot | { readonly at: readonly [number, number, number] };

/** One set-up of the camera. Angles in degrees; 90 looks straight at the wall, 0 looks down the street. */
export interface Shot {
  readonly hold: Hold;
  /** Which way the pair is turned. */
  readonly yaw: number;
  readonly angle: number;
  readonly rise: number;
  readonly far: number;
  readonly fov: number;
  /** Moves the picture sideways and up, in halves of the screen, to leave room for words. */
  readonly shift: readonly [number, number];
  /** Where the sun stands: across the cloth, so that every fold has a lit side. */
  readonly sun: readonly [number, number];
  /** Softness of the street behind. */
  readonly blur: number;
  readonly months: number;
}
type Row = readonly [
  hold: Hold,
  yaw: number,
  angle: number,
  rise: number,
  far: number,
  shift: readonly [number, number],
  sun: readonly [number, number],
  blur: number,
  months: number,
];
export type Place = 'm0' | 'm6' | 'm12' | 'm18' | 'm24' | 'straight' | 'taper' | 'wide' | 'label';
const table = (fov: number, rows: Record<Place, Row>): Record<Place, Shot> =>
  Object.fromEntries(
    Object.entries<Row>(rows).map(
      ([place, [hold, yaw, angle, rise, far, shift, sun, blur, months]]) => [
        place,
        { hold, yaw, angle, rise, far, fov, shift, sun, blur, months },
      ],
    ),
  ) as Record<Place, Shot>;

const WHOLE: Hold = { at: [-0.02, 0.505, 0] };
const POCKET: Spot = [1, 0.075, 0.075];
const HEM: Spot = [1, 0.02, -0.7];
const WAIST: Hold = { at: [-0.003, 0.955, -0.085] };

export const WIDE = table(27, {
  m0: [WHOLE, 58, 84, 3, 2.24, [0.2, 0.01], [36, 17], 0.3, 0],
  m6: [KNEE, 72, 82, 4, 0.95, [-0.42, 0], [34, 20], 0.5, 6],
  m12: [POCKET, 40, 82, 5, 0.72, [0.43, 0.04], [30, 20], 0.6, 12],
  m18: [HEM, 52, 80, 2.4, 0.66, [-0.4, -0.42], [24, 20], 0.5, 18],
  m24: [{ at: [-0.02, 0.72, 0] }, -118, 82, 3, 1.62, [0.36, 0], [34, 18], 0.3, 24],
  straight: [WHOLE, 66, 84, 3, 2.24, [0.22, 0.01], [38, 17], 0.2, 0],
  taper: [WHOLE, -78, 88, 3, 2.24, [-0.22, 0.01], [34, 19], 0.2, 0],
  wide: [WHOLE, -238, 84, 3, 2.24, [0.22, 0.01], [40, 17], 0.2, 0],
  label: [WAIST, -276, 84, 30, 0.3, [0.42, 0.02], [36, 34], 1.4, 0],
});
/** The phone is a stage of its own: the cloth is in the upper part, the words under it. */
export const TALL = table(32, {
  m0: [WHOLE, 58, 84, 3, 2.86, [0, 0.25], [36, 17], 0.3, 0],
  m6: [KNEE, 72, 82, 4, 1.05, [0, 0.28], [34, 20], 0.5, 6],
  m12: [POCKET, 40, 82, 5, 0.8, [0, 0.3], [30, 20], 0.6, 12],
  m18: [HEM, 52, 80, 7, 0.72, [0, 0.16], [24, 20], 0.5, 18],
  m24: [{ at: [-0.02, 0.76, 0] }, -118, 82, 3, 1.7, [0, 0.3], [34, 18], 0.3, 24],
  straight: [WHOLE, 66, 84, 3, 2.86, [0, 0.25], [38, 17], 0.2, 0],
  taper: [WHOLE, -78, 88, 3, 2.86, [0, 0.25], [34, 19], 0.2, 0],
  wide: [WHOLE, -238, 84, 3, 2.86, [0, 0.25], [40, 17], 0.2, 0],
  label: [WAIST, -276, 84, 30, 0.43, [0, 0.56], [36, 34], 1.4, 0],
});
