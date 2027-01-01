import type { CargoCache, OwnedLayer } from './CargoCache.js';
import { CURVES } from './curves.js';
import { REST } from './despawn.js';
import { P, STRIDE } from './Emitter.js';
import { LAYER_DEFAULTS, LAYER_KINDS } from './layers.js';
import { length, lerp } from './math.js';
import type { LayerKind } from './types.js';

/** Instance layout: four vec4s, in this order. Adapters derive their vertex
 *  format from it.
 *    rect  x, y (centre, px) · w, h (px)
 *    color r, g, b · opacity
 *    dmp   the layer's four shader knobs
 *    state rotation (rad) · seed 0..1 · age (s) · breath 0..1 */
export const INSTANCE_FIELDS = ['rect', 'color', 'dmp', 'state'] as const;
export const FLOATS_PER_INSTANCE = INSTANCE_FIELDS.length * 4;

/** Shader clocks wrap here so float precision survives long sessions. */
export const TIME_WRAP = 3600;

/** Contiguous run of instances that one draw call can cover. */
export interface Batch { kind: LayerKind; first: number; count: number }
export interface Rect { x0: number; y0: number; x1: number; y1: number }
export interface Viewport { width: number; height: number }

/** Everything a render backend needs to draw one frame. Reused between frames. */
export interface Frame extends Viewport {
  time: number;
  instances: Float32Array;
  count: number;
  batches: Batch[];
  /** Pixel box covering every instance, unclipped. */
  bounds: Rect;
}

export interface FrameInput extends Viewport {
  time: number;
  /** Breath angle in radians for a given drop. */
  breathPhase: (cache: CargoCache) => number;
}

/** Glow reaches at most this far (px) past a sprite. Sprites this close to the
 *  viewport still have to be drawn. */
export const GLOW_MARGIN = 192;

/** Flattens live drops into per-kind instance batches. Blending is additive and
 *  so order-independent, which is what lets a kind batch across all drops. */
export class FrameBuilder {
  private readonly frame: Frame = {
    width: 0, height: 0, time: 0, count: 0, batches: [],
    instances: new Float32Array(64 * FLOATS_PER_INSTANCE),
    bounds: { x0: 0, y0: 0, x1: 0, y1: 0 },
  };

  build(caches: Iterable<CargoCache>, input: FrameInput): Frame {
    const { frame } = this;
    frame.width = input.width;
    frame.height = input.height;
    frame.time = input.time % TIME_WRAP;
    frame.count = 0;
    frame.batches.length = 0;
    frame.bounds = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };

    const byKind = new Map<LayerKind, [CargoCache, OwnedLayer][]>();
    for (const cache of caches) {
      for (const layer of cache.layers) {
        const group = byKind.get(layer.spec.kind);
        if (group) group.push([cache, layer]);
        else byKind.set(layer.spec.kind, [[cache, layer]]);
      }
    }
    for (const kind of LAYER_KINDS) {
      const first = frame.count;
      for (const [cache, layer] of byKind.get(kind) ?? []) this.pushLayer(cache, layer, input);
      if (frame.count > first) frame.batches.push({ kind, first, count: frame.count - first });
    }
    return frame;
  }

  private pushLayer(cache: CargoCache, { spec, emitter, effect, target }: OwnedLayer, input: FrameInput): void {
    const defaults = LAYER_DEFAULTS[spec.kind];
    const dmp = spec.dmp ?? defaults.dmp;
    const sizeOf = CURVES[spec.sizeCurve ?? defaults.sizeCurve];
    const alphaOf = CURVES[spec.alphaCurve ?? defaults.alphaCurve];
    const pose = effect ? REST : cache.pose(spec.kind, input.time);
    const breath = 0.5 + 0.5 * Math.sin(input.breathPhase(cache));
    const stretch = emitter.config.velocityStretch ?? 0;
    const { color } = cache.config;
    const { pool } = emitter;

    this.reserve(emitter.liveCount);
    for (let b = 0; b < emitter.liveCount * STRIDE; b += STRIDE) {
      const age = pool[b + P.age];
      const t = age / pool[b + P.life];
      const alpha = alphaOf(t) * pose.light;
      const scale = sizeOf(t);
      let w = pool[b + P.w] * scale * pose.scale;
      const h = pool[b + P.h] * scale * pose.scale;
      if (alpha <= 0 || w <= 0 || h <= 0) continue;

      let x = cache.x + pool[b + P.x] * pose.spread;
      let y = cache.y + pool[b + P.y] * pose.spread;
      if (target) {
        // Drift freely at first, then home in and arrive exactly at end of life.
        x = lerp(x, target.x, t * t * t);
        y = lerp(y, target.y, t * t * t);
      }
      let rotation = pool[b + P.rotation] + emitter.rotationRate * age;
      if (stretch > 0) {
        const vx = pool[b + P.vx], vy = pool[b + P.vy];
        // A homing particle's own velocity stops describing its path; ease the streak out.
        w += length(vx, vy) * stretch * scale * (target ? 1 - t : 1);
        rotation = Math.atan2(vy, vx);
      }
      // A rotated sprite stays inside the circle through its corners.
      const reach = 0.5 * length(w, h);
      const rx = rotation === 0 ? w / 2 : reach;
      const ry = rotation === 0 ? h / 2 : reach;
      if (!this.include(x - rx, y - ry, x + rx, y + ry)) continue;

      const out = this.frame.instances;
      const o = this.frame.count++ * FLOATS_PER_INSTANCE;
      out[o] = x; out[o + 1] = y; out[o + 2] = w; out[o + 3] = h;
      out[o + 4] = color[0]; out[o + 5] = color[1]; out[o + 6] = color[2]; out[o + 7] = alpha;
      out[o + 8] = dmp[0]; out[o + 9] = dmp[1]; out[o + 10] = dmp[2]; out[o + 11] = dmp[3];
      out[o + 12] = rotation; out[o + 13] = pool[b + P.seed]; out[o + 14] = age < TIME_WRAP ? age : age % TIME_WRAP; out[o + 15] = breath;
    }
  }

  /** Grow the bounds by a box, or return false if it can't affect the screen. */
  private include(x0: number, y0: number, x1: number, y1: number): boolean {
    const { width, height, bounds } = this.frame;
    if (x1 < -GLOW_MARGIN || y1 < -GLOW_MARGIN || x0 > width + GLOW_MARGIN || y0 > height + GLOW_MARGIN) return false;
    bounds.x0 = Math.min(bounds.x0, x0);
    bounds.y0 = Math.min(bounds.y0, y0);
    bounds.x1 = Math.max(bounds.x1, x1);
    bounds.y1 = Math.max(bounds.y1, y1);
    return true;
  }

  private reserve(extra: number): void {
    const needed = (this.frame.count + extra) * FLOATS_PER_INSTANCE;
    if (needed <= this.frame.instances.length) return;
    const grown = new Float32Array(Math.max(needed, this.frame.instances.length * 2));
    grown.set(this.frame.instances);
    this.frame.instances = grown;
  }
}
