import type { EmitterConfig } from './Emitter.js';

export enum Rarity {
  Common = 0,
  Uncommon = 1,
  Rare = 2,
  Epic = 3,
  Legendary = 4,
  Unique = 5,
}

export interface Point { x: number; y: number }

export interface CargoCacheParams {
  rarity: Rarity;
  x?: number;
  y?: number;
  size?: number;
  /** Indices of layers to render. Undefined = all layers. Used by the
   *  examples harness to inspect a single layer in isolation; out-of-range
   *  indices are silently dropped. */
  layerMask?: number[];
}

/** Which look a layer has. The stock recipes use glow, ring, flare, star and
 *  partic; the rest are opt-in for consumers who fork RARITY_CONFIGS. */
export type LayerKind = 'sphere' | 'star' | 'flash' | 'partic' | 'partic2' | 'partic3' | 'orb' | 'ring' | 'glow' | 'flare';

/** Shape of a value over a particle's life. All are eased:
 *   bell 0→1→0 · bellLow 0→0.2→0 · bellMid 0→0.5→0 · rampUp 0→1 ·
 *   rampDown 1→0 · expand 0→1, fast then slow · hold constant 1 (static layers) */
export type CurveShape = 'bell' | 'bellLow' | 'bellMid' | 'rampUp' | 'rampDown' | 'expand' | 'hold';

/** Four shader-specific knobs; each shader documents its own meaning. */
export type Dmp = [number, number, number, number];

export interface LayerSpec {
  kind: LayerKind;
  emitter: EmitterConfig;
  /** Shader knobs. Default: see LAYER_DEFAULTS. */
  dmp?: Dmp;
  /** Size over life. Default: see LAYER_DEFAULTS. */
  sizeCurve?: CurveShape;
  /** Opacity over life. Default: see LAYER_DEFAULTS. */
  alphaCurve?: CurveShape;
}

export interface RarityConfig {
  color: [number, number, number];
  layers: LayerSpec[];
}
