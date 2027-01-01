import type { LayerShader } from './common.js';

/** L3: a fat soft bubble of light with a hot centre.   dmp: x = brightness. */
export const partic: LayerShader = {
  shade: `
vec3 shade(vec2 uv) {
  float r = length(uv);
  if (r >= 1.0) return vec3(0.0);
  float body = r < 0.5 ? mix(1.0, 0.45, r * 2.0) : mix(0.45, 0.0, r * 2.0 - 1.0);
  float rim = 1.0 - smoothstep(0.6, 1.0, r);
  float heart = pow(1.0 - r, 3.0) * 0.7;
  return lit(body * (rim + heart) * v_dmp.x * 6.5 * breath(0.6, 1.5), 0.0);
}`,
};
