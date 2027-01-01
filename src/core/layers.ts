import type { Range } from './math.js';
import type { CurveShape, Dmp, LayerKind, LayerSpec } from './types.js';

interface LayerDefaults { dmp: Dmp; sizeCurve: CurveShape; alphaCurve: CurveShape }

/** What a LayerSpec falls back to when it leaves a field out. */
export const LAYER_DEFAULTS: Record<LayerKind, LayerDefaults> = {
  glow:    { dmp: [0, 0.6, 0.7, 0.8],       sizeCurve: 'hold',   alphaCurve: 'hold' },
  ring:    { dmp: [0.45, 0.75, 0.5, 0.8],   sizeCurve: 'hold',   alphaCurve: 'hold' },
  flare:   { dmp: [1, 0.35, 0.95, 1],        sizeCurve: 'hold',   alphaCurve: 'hold' },
  star:    { dmp: [1, 1, 1, 1],             sizeCurve: 'bell',   alphaCurve: 'bellLow' },
  partic:  { dmp: [1, 1, 1, 1],             sizeCurve: 'bell',   alphaCurve: 'bellLow' },
  partic2: { dmp: [1, 1, 1, 1],             sizeCurve: 'bell',   alphaCurve: 'bellLow' },
  partic3: { dmp: [1, 1, 1, 1],             sizeCurve: 'bell',   alphaCurve: 'bellLow' },
  orb:     { dmp: [1, 1, 1, 1],             sizeCurve: 'rampUp', alphaCurve: 'bell' },
  sphere:  { dmp: [0.5, 0.2, 1, 1],         sizeCurve: 'bell',   alphaCurve: 'rampDown' },
  flash:   { dmp: [5, 0.05, 2, 0.05],       sizeCurve: 'rampUp', alphaCurve: 'bellLow' },
};

/** A single unmoving sprite. Lives for ever at full size unless told otherwise. */
export const sprite = (
  kind: LayerKind, size: number, dmp: Dmp,
  { lifetime = 1e6, sizeCurve = 'hold', alphaCurve = 'hold' }:
    { lifetime?: Range; sizeCurve?: CurveShape; alphaCurve?: CurveShape } = {},
): LayerSpec => ({
  kind, dmp, sizeCurve, alphaCurve,
  emitter: { spawnRate: 0, burst: 1, lifetime, randomRotation: false, size: { kind: 'fixed', value: size } },
});

export const LAYER_KINDS = Object.keys(LAYER_DEFAULTS) as LayerKind[];
