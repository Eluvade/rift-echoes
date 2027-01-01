import { CargoCache } from './core/CargoCache.js';
import { FrameBuilder } from './core/frame.js';
import { TAU, clamp } from './core/math.js';
import { RARITY_CONFIGS } from './core/rarity.js';
import type { CargoCacheParams } from './core/types.js';
import type { FrameLoop, RenderBackend, Surface } from './ports.js';

/** Longest step one frame may advance the sim. A stall slows time evenly
 *  rather than making everything jump. */
const MAX_STEP = 0.05;
const BREATH_RATE = 1.25; // rad/sec

export interface EnginePorts { backend: RenderBackend; loop: FrameLoop; surface: Surface }

/** Owns the live drops and the simulation clock, and feeds frames to a backend. */
export class RiftEngine {
  /** When non-null, pins every drop's breath at this phase (radians) so
   *  captures are comparable. */
  breathPhase: number | null = null;

  private readonly caches = new Set<CargoCache>();
  private readonly frames = new FrameBuilder();
  private animFrameId = 0;
  private lastTickMs: number | null = null;
  // The one clock: spawning, ageing and shader time all advance by the same
  // clamped step, so they can't drift apart when the frame rate dips.
  private simTime = 0;
  private destroyed = false;

  constructor(private readonly ports: EnginePorts) {
    this.tick = this.tick.bind(this);
    ports.backend.prepare(new Set(
      Object.values(RARITY_CONFIGS).flatMap((c) => c.layers.map((l) => l.kind)),
    ));
    this.animFrameId = ports.loop.request(this.tick);
  }

  /** Resolves once the renderer is ready to draw. */
  ready(): Promise<void> { return Promise.resolve(); }

  /** Simulation time in seconds (advances by the clamped per-frame step). */
  get clock(): number { return this.simTime; }

  createCargoCache(params: CargoCacheParams): CargoCache {
    const cache = new CargoCache(params, this.simTime);
    this.caches.add(cache);
    return cache;
  }

  /** Drop a cache immediately, skipping the destroy() animation. */
  removeCargoCache(cache: CargoCache): void { this.caches.delete(cache); }

  /** Fast-forward the simulation without drawing, in fixed sub-steps. */
  advance(seconds: number): void {
    const step = 1 / 60;
    for (let t = 0; t < seconds; t += step) this.simulate(step);
  }

  /** Draw the current state once, without advancing the simulation. */
  draw(): void {
    const view = this.ports.surface.measure();
    if (view.width < 1 || view.height < 1) return;
    this.ports.backend.render(this.frames.build(this.caches, {
      ...view,
      time: this.simTime,
      breathPhase: (cache) => this.breathPhase ?? (this.simTime * BREATH_RATE + cache.breathOffset) % TAU,
    }));
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.ports.loop.cancel(this.animFrameId);
    this.ports.backend.destroy();
    this.caches.clear();
  }

  private simulate(dt: number): void {
    this.simTime += dt;
    for (const cache of this.caches) {
      cache.tick(this.simTime, dt);
      if (cache.finished) this.caches.delete(cache);
    }
  }

  private tick(nowMs: number): void {
    if (this.destroyed) return;
    const elapsed = (nowMs - (this.lastTickMs ?? nowMs)) / 1000;
    this.lastTickMs = nowMs;
    this.simulate(clamp(elapsed, 0, MAX_STEP));
    this.draw();
    this.animFrameId = this.ports.loop.request(this.tick);
  }
}
