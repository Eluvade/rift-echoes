import type { EmitterConfig } from './Emitter.js';
import { sprite } from './layers.js';
import { Rarity, RarityConfig } from './types.js';

// Each drop, back to front: soft centre glow, ring, energy flare (Legendary+),
// star, particles drawn inward (Uncommon+). Tiers differ in colour, star and
// ring size, flare and particle count; everything else is shared.

const GLOW_SIZE = 200;
const FLARE_SIZE = 480;
const PARTICLE_LIFE: [number, number] = [1.7, 2.7];

interface Tier {
  color: [number, number, number];
  /** Star quad size in px. */
  star: number;
  /** Horizontal arm reach relative to the vertical one (1 = equal). */
  starWidth: number;
  /** Ring quad size in px; grows gently so the ring keeps framing the star. */
  ring: number;
  /** Particles in flight at once. */
  particles?: number;
  flare?: boolean;
}

/** Motes that fade in at the ring, spiral inward and are consumed at the core. */
const drawnInward = (count: number): EmitterConfig => ({
  spawnRate: count / ((PARTICLE_LIFE[0] + PARTICLE_LIFE[1]) / 2),
  lifetime: PARTICLE_LIFE,
  size: { kind: 'rangeUniform', min: 22, max: 52 },
  spawnShape: { kind: 'ring', radius: 165 },
  velocityFromPoint: -40,
  attractToCenter: 200,   // must stay well above swirl + wander, or motes escape
  drag: 1.6,
  swirl: 22,
  wanderStrength: 34,
  wanderRate: [0.5, 1.6],
});

const makeRarity = ({ color, star, starWidth, ring, particles = 0, flare = false }: Tier): RarityConfig => ({
  color,
  layers: [
    sprite('glow', GLOW_SIZE, [0, 0.16, 0.7, 0.7]),
    sprite('ring', ring, [0.5, 0.085, 0.26, 0.9]),
    ...(flare ? [sprite('flare', FLARE_SIZE, [1, 0.35, 0.95, 2.6])] : []),
    sprite('star', star, [starWidth, 1.2, 1, 1]),
    ...(particles > 0
      ? [{ kind: 'partic', sizeCurve: 'rampDown', alphaCurve: 'bell', emitter: drawnInward(particles) } as const]
      : []),
  ],
});

export const RARITY_CONFIGS: Record<Rarity, RarityConfig> = {
  [Rarity.Common]:    makeRarity({ color: [0.85, 0.85, 0.90], star: 340, starWidth: 0.70, ring: 560 }),
  [Rarity.Uncommon]:  makeRarity({ color: [0.25, 0.95, 0.40], star: 450, starWidth: 0.70, ring: 620, particles: 8 }),
  [Rarity.Rare]:      makeRarity({ color: [0.30, 0.55, 1.00], star: 520, starWidth: 0.68, ring: 680, particles: 14 }),
  [Rarity.Epic]:      makeRarity({ color: [0.75, 0.30, 1.00], star: 660, starWidth: 0.66, ring: 740, particles: 22 }),
  [Rarity.Legendary]: makeRarity({ color: [1.00, 0.50, 0.03], star: 800, starWidth: 0.64, ring: 820, particles: 32, flare: true }),
  [Rarity.Unique]:    makeRarity({ color: [1.00, 0.18, 0.18], star: 900, starWidth: 0.62, ring: 880, particles: 40, flare: true }),
};
