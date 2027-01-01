import { Range, Rng, TAU, length, sample, scaled, upper } from './math.js';

export type LifetimeSpec = Range;
export type SizeSpec =
  | { kind: 'fixed'; value: number }
  | { kind: 'rangeXY'; min: [number, number]; max: [number, number] }
  | { kind: 'rangeUniform'; min: number; max: number };

export type SpawnShape =
  | { kind: 'point' }
  | { kind: 'disc';  radius: number }
  | { kind: 'ring';  radius: number };

export interface EmitterConfig {
  spawnRate: number;
  /** Burst mode: spawn exactly this many particles once, on the first tick,
   *  then never spawn again (spawnRate is ignored for spawning). Pair with a
   *  'hold' curve + long lifetime for a single static instance (e.g. the ring)
   *  that doesn't smear across staggered ages. */
  burst?: number;
  lifetime: LifetimeSpec;
  size: SizeSpec;
  rotationRate?: number;
  spawnRadius?: number;            // legacy alias for {kind:'disc'}
  spawnShape?: SpawnShape;
  /** Initial radial speed from emitter origin (px/sec). Number or [min,max]. */
  velocityFromPoint?: Range;
  /** Velocity decay coefficient: v *= exp(-drag * dt). */
  drag?: number;
  /** Approximated curl-noise: per-particle constant accel magnitude (px/sec²). */
  curlNoiseStrength?: number;
  /** Inward "suck" toward the emitter origin (px/sec²), recomputed each frame
   *  from the particle's current offset so it genuinely accelerates to center. */
  attractToCenter?: number;
  /** Tangential acceleration (px/sec²) perpendicular to the radius, so an inward
   *  pull becomes a spiral. Positive = counter-clockwise. */
  swirl?: number;
  /** Meandering "firefly" force (px/sec²): a per-particle push whose direction
   *  rotates slowly over the particle's life. */
  wanderStrength?: number;
  /** Wander direction rotation speed (rad/sec), sampled per particle. Default 1. */
  wanderRate?: Range;
  /** If false, initial rotation is 0 (axis-aligned) instead of random. */
  randomRotation?: boolean;
  /** Constant offset (px) added to every spawn position. */
  positionOffset?: [number, number];
  /** Motion streak, in seconds of travel: the sprite turns to face its velocity
   *  and grows `speed * velocityStretch` px along it. Default 0 (off). */
  velocityStretch?: number;
}

/** Field offsets of one particle inside `Emitter.pool`. */
export const P = {
  x: 0, y: 1, vx: 2, vy: 3, w: 4, h: 5, age: 6, life: 7,
  rotation: 8, ax: 9, ay: 10, wanderPhase: 11, wanderRate: 12, seed: 13,
} as const;
export const STRIDE = 14;

/** Config fields a drop's `size` multiplies. `swirl` and `wanderStrength` are left
 *  out on purpose: small drops need livelier motion to read at all. */
const SPATIAL = [
  'spawnRadius', 'velocityFromPoint', 'curlNoiseStrength', 'attractToCenter',
  'positionOffset',
] as const;

const scaleSize = (s: SizeSpec, by: number): SizeSpec => {
  switch (s.kind) {
    case 'fixed':        return { ...s, value: s.value * by };
    case 'rangeUniform': return { ...s, min: s.min * by, max: s.max * by };
    case 'rangeXY':      return { ...s, min: scaled(s.min, by), max: scaled(s.max, by) };
  }
};

/** The same emitter, `by` times larger. */
export function scaleEmitter(config: EmitterConfig, by: number): EmitterConfig {
  const out: EmitterConfig = { ...config, size: scaleSize(config.size, by) };
  for (const key of SPATIAL) {
    const value = config[key];
    if (value != null) Object.assign(out, { [key]: scaled(value, by) });
  }
  if (config.spawnShape && config.spawnShape.kind !== 'point') {
    out.spawnShape = { ...config.spawnShape, radius: config.spawnShape.radius * by };
  }
  return out;
}

const sampleSize = (s: SizeSpec, rng: Rng): [number, number] => {
  switch (s.kind) {
    case 'fixed':        return [s.value, s.value];
    case 'rangeUniform': { const v = sample([s.min, s.max], rng); return [v, v]; }
    case 'rangeXY':      return [sample([s.min[0], s.max[0]], rng), sample([s.min[1], s.max[1]], rng)];
  }
};

const capacityOf = (c: EmitterConfig): number =>
  Math.max(2, c.burst ?? Math.ceil(c.spawnRate * upper(c.lifetime) * 1.25) + 2);

/** Fixed-size particle pool: spawns, moves and retires particles. Live ones
 *  occupy the first `liveCount` slots of `pool` (see P for the slot layout). */
export class Emitter {
  readonly pool: Float32Array;
  private readonly capacity: number;
  private readonly shape: SpawnShape;
  private count = 0;
  private spawnAccum = 0;
  private bursted = false;

  constructor(readonly config: EmitterConfig, private readonly rng: Rng = Math.random) {
    this.capacity = capacityOf(config);
    this.pool = new Float32Array(this.capacity * STRIDE);
    this.shape = config.spawnShape
      ?? (config.spawnRadius ? { kind: 'disc', radius: config.spawnRadius } : { kind: 'point' });
  }

  get liveCount(): number { return this.count; }
  get rotationRate(): number { return this.config.rotationRate ?? 0; }

  /** Advance by `dt` seconds. Ageing, motion and spawning all use this one
   *  delta, so a slow frame slows the emitter evenly instead of draining it. */
  tick(dt: number): void {
    this.move(dt);
    this.retire();
    if (this.config.burst == null) this.spawnContinuous(dt);
    else if (!this.bursted) this.spawnBurst(this.config.burst);
  }

  private move(dt: number): void {
    const { pool } = this;
    const { drag = 0, attractToCenter: attract = 0, swirl = 0, wanderStrength: wander = 0 } = this.config;
    const dragMul = Math.exp(-drag * dt);
    for (let b = 0; b < this.count * STRIDE; b += STRIDE) {
      const x = pool[b + P.x], y = pool[b + P.y];
      let ax = pool[b + P.ax], ay = pool[b + P.ay];
      if (attract !== 0 || swirl !== 0) {
        const d = length(x, y) || 1e-4;
        ax += (-x * attract - y * swirl) / d;
        ay += (-y * attract + x * swirl) / d;
      }
      if (wander !== 0) {
        const angle = pool[b + P.age] * pool[b + P.wanderRate] + pool[b + P.wanderPhase];
        ax += Math.cos(angle) * wander;
        ay += Math.sin(angle) * wander;
      }
      pool[b + P.x] += pool[b + P.vx] * dt;
      pool[b + P.y] += pool[b + P.vy] * dt;
      pool[b + P.vx] = pool[b + P.vx] * dragMul + ax * dt;
      pool[b + P.vy] = pool[b + P.vy] * dragMul + ay * dt;
      pool[b + P.age] += dt;
    }
  }

  private retire(): void {
    const { pool } = this;
    for (let i = this.count - 1; i >= 0; i--) {
      const b = i * STRIDE;
      if (pool[b + P.age] < pool[b + P.life]) continue;
      const last = --this.count * STRIDE;
      if (b !== last) pool.copyWithin(b, last, last + STRIDE);
    }
  }

  private spawnBurst(n: number): void {
    for (let i = 0; i < n; i++) this.spawn();
    this.bursted = true;
  }

  private spawnContinuous(dt: number): void {
    this.spawnAccum += dt * this.config.spawnRate;
    while (this.spawnAccum >= 1 && this.count < this.capacity) {
      this.spawn();
      this.spawnAccum -= 1;
    }
    if (this.count >= this.capacity) this.spawnAccum = 0;
  }

  private spawn(): void {
    const { config: c, pool, rng, shape } = this;
    const b = this.count++ * STRIDE;

    const angle = rng() * TAU;
    const dirX = Math.cos(angle), dirY = Math.sin(angle);
    const radius = shape.kind === 'point' ? 0
      : shape.kind === 'ring' ? shape.radius
      : shape.radius * Math.sqrt(rng());
    const speed = sample(c.velocityFromPoint ?? 0, rng);
    const curlAngle = rng() * TAU;
    const curl = (c.curlNoiseStrength ?? 0) * sample([0.5, 1], rng);
    const [w, h] = sampleSize(c.size, rng);

    pool[b + P.x] = dirX * radius + (c.positionOffset?.[0] ?? 0);
    pool[b + P.y] = dirY * radius + (c.positionOffset?.[1] ?? 0);
    pool[b + P.vx] = dirX * speed;
    pool[b + P.vy] = dirY * speed;
    pool[b + P.w] = w;
    pool[b + P.h] = h;
    pool[b + P.age] = 0;
    pool[b + P.life] = sample(c.lifetime, rng);
    pool[b + P.rotation] = c.randomRotation === false ? 0 : rng() * TAU;
    pool[b + P.ax] = Math.cos(curlAngle) * curl;
    pool[b + P.ay] = Math.sin(curlAngle) * curl;
    pool[b + P.wanderPhase] = rng() * TAU;
    pool[b + P.wanderRate] = sample(c.wanderRate ?? 1, rng);
    pool[b + P.seed] = rng();
  }
}
