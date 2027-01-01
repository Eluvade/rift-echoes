import type { LayerShader } from './common.js';

const EMISSIVE = '1.4';

/** L1: a soft band, dark inside, that frames the star. It stays steady; a
 *  pulsing ring reads as fake.
 *  dmp: x = radius, y = peak, z = glow reach, w = falloff exponent. */
export const ring: LayerShader = {
  extent: 'vec2(min(a_dmp.x + a_dmp.z, 1.0))',
  shade: `
const float DARKEN = 0.14;

vec3 shade(vec2 uv) {
  float r = length(uv);
  // The inner fade is never wider than the outer one, so a short reach is a thin line.
  float inner = smoothstep(v_dmp.x - min(0.16, v_dmp.z), v_dmp.x, r);
  float outer = pow(1.0 - clamp((r - v_dmp.x) / v_dmp.z, 0.0, 1.0), v_dmp.w);
  // Always dark before the square quad edge, whatever the knobs say.
  float contain = 1.0 - smoothstep(0.86, 0.99, r);
  float band = inner * outer * contain * v_dmp.y * ${EMISSIVE};

  // Negative light between the star and the ring. It takes away just enough to
  // turn the faint haze there black; the star and particles are far brighter and
  // hardly notice.
  float gap = smoothstep(0.3, 0.75, r / v_dmp.x) * (1.0 - smoothstep(0.78, 1.0, r / v_dmp.x));
  return lit(band - gap * DARKEN, 0.0);
}`,
};

/** L0: soft centre light that breathes with the star.
 *  dmp: y = peak, z = reach, w = falloff exponent. */
export const glow: LayerShader = {
  extent: 'vec2(min(a_dmp.z, 1.0))',
  shade: `
vec3 shade(vec2 uv) {
  float left = 1.0 - clamp(length(uv) / v_dmp.z, 0.0, 1.0);
  return lit(pow(left, v_dmp.w) * v_dmp.y * breath(0.68, 1.4) * ${EMISSIVE}, 0.0);
}`,
};
