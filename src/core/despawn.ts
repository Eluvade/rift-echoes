import { sprite } from './layers.js';
import { lerp, smoothstep } from './math.js';
import type { LayerKind, LayerSpec, RarityConfig } from './types.js';

/** Keyframes as [seconds, value], eased in between and held at both ends. */
export type Track = readonly (readonly [time: number, value: number])[];

/** How one of a drop's own layers is altered while it despawns. */
export interface Pose {
  scale: number;
  /** Brightness multiplier. */
  light: number;
  /** Multiplier on each particle's distance from the centre. */
  spread: number;
}
export const REST: Pose = { scale: 1, light: 1, spread: 1 };

type Motion = Partial<Record<keyof Pose, Track>>;

export interface Despawn {
  /** When the drop is gone, in seconds. */
  seconds: number;
  /** Per layer kind; `rest` covers kinds not listed. */
  motion: Partial<Record<LayerKind, Motion>> & { rest: Motion };
  /** One-shot layers added part-way through. */
  effects: { at: number; layer: LayerSpec }[];
}

export function trackAt(track: Track, t: number): number {
  const next = track.findIndex(([time]) => time > t);
  if (next === 0) return track[0][1];
  if (next === -1) return track[track.length - 1][1];
  const [t0, v0] = track[next - 1], [t1, v1] = track[next];
  return lerp(v0, v1, smoothstep((t - t0) / (t1 - t0)));
}

/** Pose of a layer `t` seconds into the despawn. */
export function despawnPose({ motion }: Despawn, kind: LayerKind, t: number): Pose {
  const pose = { ...REST };
  for (const [channel, track] of Object.entries(motion[kind] ?? motion.rest)) {
    pose[channel as keyof Pose] = trackAt(track, t);
  }
  return pose;
}

const sizeOf = (config: RarityConfig, kind: LayerKind): number => {
  const size = config.layers.find((l) => l.kind === kind)?.emitter.size;
  return size?.kind === 'fixed' ? size.value : 0;
};

const oneShot = (kind: 'ring' | 'glow', size: number, dmp: LayerSpec['dmp'], lifetime: number): LayerSpec =>
  sprite(kind, size, dmp!, { lifetime, sizeCurve: 'expand', alphaCurve: 'rampDown' });

const shockwave = (size: number, lifetime: number, peak: number): LayerSpec =>
  oneShot('ring', size, [0.85, peak, 0.1, 1.5], lifetime);

const sparks = (count: number, topSpeed: number, longest: number): LayerSpec => ({
  // Dimmer than idle particles: a dense burst would glow into a single blob.
  kind: 'partic', dmp: [0.3, 1, 1, 1], sizeCurve: 'rampDown', alphaCurve: 'rampDown',
  emitter: {
    spawnRate: 0, burst: count, lifetime: [longest * 0.55, longest], drag: 3.6,
    size: { kind: 'rangeUniform', min: 18, max: 44 },
    spawnShape: { kind: 'disc', radius: 14 },
    velocityFromPoint: [300, topSpeed], velocityStretch: 0.07,
  },
});

/** The drop breathes in, then bursts into a shockwave and sparks. `power` runs
 *  from 0 (quick and modest) to 1 (the full spectacle). */
export function burst(config: RarityConfig, power: number): Despawn {
  const seconds = lerp(0.62, 1.15, power);
  const hit = lerp(0.1, 0.2, power);
  const left = seconds - hit;
  const star = sizeOf(config, 'star'), ring = sizeOf(config, 'ring');
  const second = hit + 0.12;
  return {
    seconds,
    motion: {
      star: {
        scale: [[0, 1], [hit, lerp(0.8, 0.55, power)], [hit + 0.07, lerp(1.1, 1.4, power)], [hit + left * 0.5, 0]],
        light: [[0, 1], [hit + 0.05, lerp(1.3, 2, power)], [hit + left * 0.5, 0]],
      },
      ring: { scale: [[0, 1], [hit, 0.3]], light: [[0, 1], [hit * 0.8, lerp(1.5, 3, power)], [hit + 0.02, 0]] },
      rest: { scale: [[0, 1], [hit, 0.5]], spread: [[0, 1], [hit, 0]], light: [[0, 1], [hit + 0.02, 0]] },
    },
    effects: [
      { at: hit, layer: oneShot('glow', star * lerp(0.5, 0.95, power), [0, lerp(0.4, 0.8, power), 1, 1.5], left * 0.4) },
      { at: hit, layer: shockwave(ring * lerp(0.85, 1.3, power), left * 0.65, lerp(0.3, 0.7, power)) },
      // The top tiers ring twice.
      ...(power > 0.7 ? [{ at: second, layer: shockwave(ring * 0.9, left * 0.6, 0.4) }] : []),
      { at: hit, layer: sparks(Math.round(lerp(8, 44, power)), lerp(700, 1700, power), left) },
    ],
  };
}
