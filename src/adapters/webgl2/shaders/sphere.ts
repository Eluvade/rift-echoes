import type { LayerShader } from './common.js';

/** Opt-in: a soft ball with an optional hollow.
 *  dmp: x, y = outer, inner radius (0..0.5) · z, w = their densities. */
export const sphere: LayerShader = {
  shade: `
float halo(float r, float radius, float density) {
  if (radius <= 0.0 || r >= radius) return 0.0;
  float k = (1.0 - r / radius) * density;
  return 1.0 - exp(-k * k);
}

vec3 shade(vec2 uv) {
  float r = length(uv) * 0.5;
  return lit(4.0 * max(halo(r, v_dmp.x, v_dmp.z) - halo(r, v_dmp.y, v_dmp.w), 0.0), 0.0);
}`,
};
