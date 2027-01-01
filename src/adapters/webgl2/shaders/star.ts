import type { LayerShader } from './common.js';

/** L4, the hero: a four-armed cross that is brightest on its axes and tapers
 *  along them. The breath lengthens the arms and brightens the light.
 *  dmp: x, y = horizontal, vertical arm reach. */
export const star: LayerShader = {
  // Arms end at 1.25x their nominal reach; nothing is lit beyond that.
  extent: 'min(a_dmp.xy * 1.25, vec2(1.0))',
  shade: `
// |x|*|y| is zero along both axes, so this is a thin self-tapering '+'.
float cross4(vec2 a, float sharpness) { return max(0.0, 1.0 - a.x * a.y * sharpness); }

vec3 shade(vec2 uv) {
  vec2 a = abs(uv);
  float left = max(0.0, 1.0 - length(uv / (v_dmp.xy * 1.25 * breath(0.8, 1.0))));
  float falloff = pow(left, 1.4);

  float rays = cross4(a, 70.0) * falloff;
  // A broad, dim copy of the same cross: light streaming along the arms.
  float shafts = cross4(a, 9.0) * pow(left, 2.2);
  float core = 1.3 * exp(-length(uv) * 18.0);

  // Only the slender centreline of each arm, and the core, burn white.
  float power = breath(0.9, 1.25);
  float spine = cross4(a, 300.0) * falloff;
  float white = smoothstep(0.45, 0.95, max(spine, core) * power);
  return mix(v_color.rgb, vec3(1.0), white) * (rays + shafts * 0.35 + core) * power * 0.95;
}`,
};
