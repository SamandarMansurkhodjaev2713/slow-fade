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
/** The top of the thigh when it sits, where two years have taken most of the dye: here the lens goes down. */
export const LAP: Spot = [1, 0.09, -0.24];
/** White wall where the shade of the pair falls: from white cotton the lens comes out here. */
const LIME: Hold = { at: [0.0, 0.4, -1.2] };
/** The middle of a pair that sits, with room above it for the time it still stands. */
const REST: Hold = { at: [0, 0.45, -0.12] };
const WAIST: Hold = { at: [-0.003, 0.955, -0.085] };

export const WIDE = table(27, {
  m0: [WHOLE, 58, 84, 3, 2.36, [0.14, 0.03], [20, 27], 0.3, 0],
  m6: [KNEE, 72, 82, 4, 0.95, [-0.42, 0], [18, 26], 0.5, 6],
  m12: [POCKET, 40, 82, 5, 0.72, [0.43, 0.04], [16, 28], 0.6, 12],
  m18: [HEM, 52, 80, 2.4, 0.66, [-0.4, -0.42], [18, 26], 0.5, 18],
  // two pairs side by side: the one you walked in, and the one that has been waiting for it
  m24: [REST, 98, 62, 6, 3.05, [-0.2, 0.03], [126, 27], 0.25, 24],
  lime: [LIME, 66, 87, 1, 1.5, [0.05, 0], [30, 22], 0, 0],
  cuts: [WHOLE, 66, 84, 3, 2.24, [0.14, 0.01], [20, 27], 0.2, 0],
  label: [WAIST, 84, 84, 30, 0.3, [0.42, 0.02], [36, 34], 1.4, 0],
});
/** Where the header reaches over the middle of the screen, a whole pair stands under it and not beside it. */
export const SQUARE: typeof WIDE = {
  ...WIDE,
  m0: { ...WIDE.m0, far: 2.5, shift: [0.2, -0.026] },
  cuts: { ...WIDE.cuts, far: 2.38, shift: [0.22, -0.034] },
};
/** The phone is a stage of its own: the cloth is in the upper part, the words under it. */
export const TALL = table(32, {
  m0: [WHOLE, 58, 84, 3, 2.36, [0, 0.12], [20, 27], 0.3, 0],
  m6: [KNEE, 72, 82, 4, 1.05, [0, 0.28], [18, 26], 0.5, 6],
  m12: [POCKET, 40, 82, 5, 0.8, [0, 0.3], [16, 28], 0.6, 12],
  m18: [HEM, 52, 80, 7, 0.72, [0, 0.16], [18, 26], 0.5, 18],
  m24: [REST, 98, 62, 7, 3.6, [0.32, 0.24], [126, 27], 0.25, 24],
  lime: [LIME, 66, 87, 1, 1.9, [0, 0.1], [30, 22], 0, 0],
  cuts: [WHOLE, 66, 84, 3, 3.05, [0, 0.31], [20, 27], 0.2, 0],
  label: [WAIST, 84, 84, 30, 0.43, [0, 0.56], [36, 34], 1.4, 0],
});
/**
 * On a short phone the labels of the header take more of the picture, so a whole pair is seen from further
 * off. The height changes with the bar of the browser, so it is a matter of degree, never a jump.
 */
export function phone(height: number): typeof TALL {
  const k = Math.min(1, Math.max(0, (800 - height) / 160));
  const { m0, cuts } = TALL;
  return {
    ...TALL,
    m0: { ...m0, far: m0.far * (1 + 0.11 * k) },
    cuts: { ...cuts, far: cuts.far * (1 + 0.15 * k) },
  };
}
