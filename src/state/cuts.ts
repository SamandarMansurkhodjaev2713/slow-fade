/** Finished measurements in centimetres for waist 32, round the body unless noted. Other sizes are graded from these. */
export const CUTS = {
  straight: { price: 240, waist: 84, hip: 104, rise: 29, thigh: 62, knee: 48, hem: 44 },
  taper: { price: 260, waist: 84, hip: 106, rise: 31, thigh: 64, knee: 44, hem: 37 },
  wide: { price: 280, waist: 83, hip: 110, rise: 33, thigh: 70, knee: 58, hem: 56 },
} as const;
export type Cut = keyof typeof CUTS;
export const CUT_NAMES = Object.keys(CUTS) as Cut[];
/** From the narrowest hem to the widest: the order in which one turns into another. */
export const BY_HEM = ['taper', 'straight', 'wide'] as const satisfies readonly Cut[];
export const isCut = (v: unknown): v is Cut => CUT_NAMES.some((c) => c === v);

export const WAISTS = [28, 29, 30, 31, 32, 33, 34, 36, 38] as const;
export const LEGS = [30, 32, 34] as const;
export const WEIGHTS = [14, 21] as const;
export type Weight = (typeof WEIGHTS)[number];
/** The heavy cloth costs more to weave and to sew. */
export const HEAVY = 40;
export const priceOf = (cut: Cut, weight: Weight): number =>
  CUTS[cut].price + (weight === 21 ? HEAVY : 0);

/** What the first soak takes, as a share of the sewn size. */
export const SHRINK = { along: 0.09, across: 0.03 } as const;

export interface Measures {
  readonly waist: number;
  readonly hip: number;
  readonly rise: number;
  readonly thigh: number;
  readonly knee: number;
  readonly hem: number;
  readonly leg: number;
}
/** Measures after the soak, laid flat: girths are halved the way a ruler reads them. */
export function measure(cut: Cut, waist: number, leg: number): Measures {
  const c = CUTS[cut];
  const step = waist - 32;
  return {
    waist: (c.waist + step * 2.54) / 2,
    hip: (c.hip + step * 2.54) / 2,
    rise: c.rise + step * 0.4,
    thigh: (c.thigh + step * 1.3) / 2,
    knee: (c.knee + step * 0.6) / 2,
    hem: (c.hem + step * 0.45) / 2,
    leg: leg * 2.54,
  };
}
/** As sewn. Losing 9% on the way to the finished size means starting at size / 0.91, not size * 1.09. */
export function raw(m: Measures): Measures {
  const across = 1 - SHRINK.across;
  const along = 1 - SHRINK.along;
  return {
    waist: m.waist / across,
    hip: m.hip / across,
    rise: m.rise / along,
    thigh: m.thigh / across,
    knee: m.knee / across,
    hem: m.hem / across,
    leg: m.leg / along,
  };
}

/** Lot 27 is the 21 oz cloth, and it has run out in one size. */
export const soldOut = (weight: Weight, waist: number): boolean => weight === 21 && waist === 32;

export interface Own {
  readonly waist?: number;
  readonly thigh?: number;
  readonly leg?: number;
}
export interface Advice {
  readonly waist: number;
  readonly leg: number;
  /** The measure that misses by the most, and by how much (positive: ours is larger). */
  readonly off: { readonly key: keyof Own; readonly by: number };
}
/** Picks the size whose finished measures sit closest to a pair the visitor already owns. */
export function advise(cut: Cut, own: Own): Advice | null {
  const keys = (['waist', 'thigh', 'leg'] as const).filter((k) => own[k] !== undefined);
  if (!keys.length) return null;
  let best: Advice | null = null;
  let least = Infinity;
  for (const waist of WAISTS)
    for (const leg of LEGS) {
      const m = measure(cut, waist, leg);
      const gaps = keys.map((key) => ({ key, by: m[key] - (own[key] ?? 0) }));
      const score = gaps.reduce((s, g) => s + g.by ** 2, 0);
      if (score >= least) continue;
      least = score;
      const off = gaps.reduce((a, b) => (Math.abs(b.by) > Math.abs(a.by) ? b : a));
      best = { waist, leg, off };
    }
  return best;
}
