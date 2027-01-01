import type { LayerShader } from './common.js';

/** L2: a few flame tongues streaming out from the centre, dark between them.
 *  dmp: x = tongue density (whole number), y = speed, z = reach, w = intensity. */
export const flare: LayerShader = {
  extent: 'vec2(min(a_dmp.z, 1.0))',
  shade: `
vec3 shade(vec2 uv) {
  float r = length(uv) / v_dmp.z;
  if (r >= 1.0) return vec3(0.0);
  // The noise tiles, so a whole number of repeats closes the circle seamlessly.
  float turn = atan(uv.y, uv.x) / TAU * max(1.0, round(v_dmp.x)) + v_state.y;
  float flow = u_time * v_dmp.y * 0.1;

  // Bend the tongues sideways, more the further out they get.
  float bend = texture(u_noise, vec2(turn, r * 0.25 - flow * 0.8)).r - 0.5;
  float n = texture(u_noise, vec2(turn + bend * 0.05 * r, r * 0.05 - flow * 0.5)).r;
  float gaps = texture(u_noise, vec2(turn + 0.37, flow * 0.3)).r;

  // Light gathers on the crest line of the noise: thin filaments, not clouds.
  float crest = 1.0 - abs(2.0 * n - 1.0);
  float flame = pow(crest, mix(1.5, 26.0, r)) * smoothstep(0.42, 0.66, gaps);
  float body = smoothstep(0.03, 0.25, r) * (1.0 - r) * (1.0 - 0.5 * r);
  float light = flame * body * v_dmp.w * breath(0.85, 1.15);
  return lit(light * 1.5, light * light * 0.4);
}`,
};
