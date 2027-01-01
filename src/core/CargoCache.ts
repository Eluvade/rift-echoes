import { Emitter, scaleEmitter } from './Emitter.js';
import { Despawn, Pose, REST, burst, despawnPose } from './despawn.js';
import { Rng, TAU } from './math.js';
import { RARITY_CONFIGS } from './rarity.js';
import { Rarity } from './types.js';
import type { CargoCacheParams, LayerKind, LayerSpec, Point, RarityConfig } from './types.js';

export interface OwnedLayer {
  spec: LayerSpec;
  emitter: Emitter;
  /** Set on one-shot despawn layers: they ignore the despawn pose. */
  effect?: boolean;
  /** Where this layer's particles end up. Read every frame, so it may move. */
  target?: Readonly<Point>;
}

export interface DestroyOptions {
  /** Where the sparks should end up, in the same pixels as the drop's own x, y.
   *  Read every frame: pass a live object and they follow it. Omit it and they
   *  scatter. */
  toward?: Readonly<Point>;
}

/** One loot drop: a position plus one emitter per layer of its rarity's recipe. */
export class CargoCache {
  readonly rarity: Rarity;
  readonly config: RarityConfig;
  x: number;
  y: number;
  size: number;
  birthTime: number;

  readonly layers: OwnedLayer[];
  /** Offset into the breath cycle, so a field of drops doesn't pulse in unison. */
  readonly breathOffset: number;

  private _destroying = false;
  private toward?: Readonly<Point>;
  private despawn: Despawn | null = null;
  private pending: Despawn['effects'] = [];
  private _destroyTime = 0;
  private _finished = false;
  private _onFinished: (() => void) | null = null;

  constructor(params: CargoCacheParams, birthTime: number, private readonly rng: Rng = Math.random) {
    this.rarity = params.rarity;
    this.config = RARITY_CONFIGS[params.rarity];
    this.x = params.x ?? 0;
    this.y = params.y ?? 0;
    this.size = params.size ?? 1.0;
    this.birthTime = birthTime;
    this.breathOffset = rng() * TAU;
    this.layers = this.config.layers
      .filter((_, i) => params.layerMask?.includes(i) ?? true)
      .map((spec) => ({ spec, emitter: new Emitter(scaleEmitter(spec.emitter, this.size), rng) }));
  }

  /** Play the despawn animation; the renderer drops the cache when it ends. */
  destroy({ toward }: DestroyOptions = {}): void {
    if (this._destroying) return;
    this._destroying = true;
    this.toward = toward;
    this.despawn = burst(this.config, this.rarity / Rarity.Unique);
    this.pending = this.despawn.effects;
  }

  /** How the drop's own layers of this kind are posed right now. */
  pose(kind: LayerKind, now: number): Pose {
    return this.despawn && this._destroyTime > 0 ? despawnPose(this.despawn, kind, now - this._destroyTime) : REST;
  }

  /** Called by the engine each frame with its clock and the elapsed seconds. */
  tick(now: number, dt: number): void {
    if (this._destroying && this._destroyTime === 0) this._destroyTime = now;
    if (this._destroying) this.startEffects(now - this._destroyTime);
    for (const l of this.layers) l.emitter.tick(dt);

    if (!this._finished && this.despawn && now - this._destroyTime > this.despawn.seconds) {
      this._finished = true;
      this._onFinished?.();
    }
  }

  private startEffects(elapsed: number): void {
    const due = this.pending.filter((e) => e.at <= elapsed);
    if (!due.length) return;
    this.pending = this.pending.filter((e) => e.at > elapsed);
    for (const { layer } of due) {
      const target = layer.kind === 'partic' ? this.toward : undefined;
      this.layers.push({
        // Sparks with somewhere to be stay lit all the way, so each arrival is seen.
        spec: target ? { ...layer, sizeCurve: 'hold', alphaCurve: 'hold' } : layer,
        emitter: new Emitter(scaleEmitter(layer.emitter, this.size), this.rng),
        effect: true,
        target,
      });
    }
  }

  get destroying(): boolean { return this._destroying; }
  /** Clock time the despawn began; 0 = not despawning. */
  get destroyTime(): number { return this._destroyTime; }
  get finished(): boolean { return this._finished; }
  set onFinished(cb: (() => void) | null) { this._onFinished = cb; }
}
