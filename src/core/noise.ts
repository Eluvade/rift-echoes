import { Rng, lerp, smoothstep } from './math.js';

/** Two octaves of value noise, `size`² bytes, tiling seamlessly on both axes. */
export function tilingNoise(size: number, cells: number, rng: Rng): Uint8Array {
  const octave = (n: number): ((x: number, y: number) => number) => {
    const lattice = Float32Array.from({ length: n * n }, rng);
    const at = (x: number, y: number): number => lattice[(y % n) * n + (x % n)];
    return (x, y) => {
      const px = (x / size) * n, py = (y / size) * n;
      const ix = Math.floor(px), iy = Math.floor(py);
      const fx = smoothstep(px - ix), fy = smoothstep(py - iy);
      return lerp(
        lerp(at(ix, iy), at(ix + 1, iy), fx),
        lerp(at(ix, iy + 1), at(ix + 1, iy + 1), fx),
        fy,
      );
    };
  };
  const low = octave(cells), high = octave(cells * 2);
  return Uint8Array.from({ length: size * size }, (_, i) => {
    const x = i % size, y = Math.floor(i / size);
    return Math.round(255 * lerp(low(x, y), high(x, y), 0.3));
  });
}
