import { smoothstep } from './math.js';
import type { CurveShape } from './types.js';

/** 0 → 1 → 0, eased on both halves. */
const bell = (t: number): number => smoothstep(1 - 2 * Math.abs(t - 0.5));

/** size/alpha-over-life curves, t = age / lifetime. */
export const CURVES: Record<CurveShape, (t: number) => number> = {
  bell,
  bellLow:  (t) => bell(t) * 0.2,
  bellMid:  (t) => bell(t) * 0.5,
  rampUp:   smoothstep,
  rampDown: (t) => 1 - smoothstep(t),
  expand:   (t) => 1 - (1 - t) ** 3,
  hold:     () => 1,
};
