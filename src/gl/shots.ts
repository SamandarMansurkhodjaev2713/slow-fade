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
export type Place = 'm0' | 'm6' | 'm12' | 'm18' | 'm24' | 'lime' | 'cuts' | 'label';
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
/** The back of the thigh, where two years of chairs have taken most of the dye: here the lens goes down. */
export const SEAT: Spot = [2, 0.17, -0.2];
/** White wall where the shade of the pair falls: from white cotton the lens comes out here. */
const LIME: Hold = { at: [0.0, 0.4, -1.2] };
const WAIST: Hold = { at: [-0.003, 0.955, -0.085] };

export const WIDE = table(27, {
  m0: [WHOLE, 58, 84, 3, 2.24, [0.2, 0.01], [36, 17], 0.3, 0],
  m6: [KNEE, 72, 82, 4, 0.95, [-0.42, 0], [34, 20], 0.5, 6],
  m12: [POCKET, 40, 82, 5, 0.72, [0.43, 0.04], [30, 20], 0.6, 12],
  m18: [HEM, 52, 80, 2.4, 0.66, [-0.4, -0.42], [24, 20], 0.5, 18],
  // two pairs side by side: the one you walked in, and the one that has been waiting for it
  m24: [WHOLE, -118, 84, 3, 2.5, [-0.15, 0.01], [34, 18], 0.25, 24],
  lime: [LIME, 66, 87, 1, 1.5, [0.05, 0], [66, 16], 0, 0],
  cuts: [WHOLE, 66, 84, 3, 2.24, [0.22, 0.01], [66, 16], 0.2, 0],
  label: [WAIST, 84, 84, 30, 0.3, [0.42, 0.02], [36, 34], 1.4, 0],
});
/** The phone is a stage of its own: the cloth is in the upper part, the words under it. */
export const TALL = table(32, {
  m0: [WHOLE, 58, 84, 3, 2.36, [0, 0.12], [36, 17], 0.3, 0],
  m6: [KNEE, 72, 82, 4, 1.05, [0, 0.28], [34, 20], 0.5, 6],
  m12: [POCKET, 40, 82, 5, 0.8, [0, 0.3], [30, 20], 0.6, 12],
  m18: [HEM, 52, 80, 7, 0.72, [0, 0.16], [24, 20], 0.5, 18],
  m24: [WHOLE, -118, 84, 3, 3.05, [0.26, 0.22], [34, 18], 0.25, 24],
  lime: [LIME, 66, 87, 1, 1.9, [0, 0.1], [66, 16], 0, 0],
  cuts: [WHOLE, 66, 84, 3, 2.62, [0, 0.27], [66, 16], 0.2, 0],
  label: [WAIST, 84, 84, 30, 0.43, [0, 0.56], [36, 34], 1.4, 0],
});
