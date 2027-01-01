import type { LayerShader } from './common.js';

/** Opt-in: a ring of rays from two drifting noise samples.
 *  dmp: x, y = first sample's ray count, drift · z, w = the second's. */
export const flash: LayerShader = {
  shade: `
vec3 shade(vec2 uv) {
  float r = length(uv);
  if (r >= 1.0) return vec3(0.0);
  float turn = fract(atan(uv.y, uv.x) / TAU);
  vec2 n = vec2(
    texture(u_noise, vec2(turn * v_dmp.x, r * 0.05 - v_state.z * v_dmp.y)).r,
    texture(u_noise, vec2(turn * v_dmp.z, r * 0.05 - v_state.z * v_dmp.w)).r);
  float mask = 1.0 - r;
  float core = pow(mask, 15.0);
  return lit(2.0 * ((n.x + n.y) * mask * mask * 0.5 + dot(n, n) * core * 3.0 + core * 0.5), 0.0);
}`,
};
