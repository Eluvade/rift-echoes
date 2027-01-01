export type Range = number | readonly [number, number];
/** Source of randomness in [0, 1). Injectable so simulations can be replayed. */
export type Rng = () => number;

/** Repeatable random numbers (mulberry32). */
export const seededRng = (seed: number): Rng => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

export const TAU = Math.PI * 2;

export const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

/** Eased 0..1 ramp. Within 1% of easeInOutSine, without the cosine. */
export const smoothstep = (t: number): number => {
  const u = clamp(t, 0, 1);
  return u * u * (3 - 2 * u);
};

/** A fixed number, or a uniform pick from `[min, max]`. */
export const sample = (range: Range, rng: Rng): number =>
  typeof range === 'number' ? range : lerp(range[0], range[1], rng());

/** Largest value `sample` can return. */
export const upper = (range: Range): number => (typeof range === 'number' ? range : range[1]);

/** Multiply a number, or every element of a tuple, keeping its type. */
export const scaled = <T extends number | readonly number[]>(value: T, by: number): T =>
  (typeof value === 'number' ? value * by : (value as readonly number[]).map((n) => n * by)) as T;

/** Vector length. Math.hypot guards against overflow and is several times
 *  slower, which shows in per-particle loops. */
export const length = (x: number, y: number): number => Math.sqrt(x * x + y * y);
