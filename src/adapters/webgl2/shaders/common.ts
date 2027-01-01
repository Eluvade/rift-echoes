import { INSTANCE_FIELDS } from '../../../core/frame.js';

/** One layer's look. Every layer shares the same vertex transform and inputs. */
export interface LayerShader {
  /** GLSL body defining: vec3 shade(vec2 uv). uv is quad-local, [-1,1] across
   *  the sprite; the result is emitted light, free to exceed 1. */
  shade: string;
  /** GLSL vec2: fraction of the quad worth rasterising. Default: all of it. */
  extent?: string;
}

const inputs = INSTANCE_FIELDS.map((name, i) => `layout(location=${i}) in vec4 a_${name};`).join('\n');
const passed = INSTANCE_FIELDS.slice(1);

export const layerVertex = ({ extent = 'vec2(1.0)' }: LayerShader): string => `#version 300 es
precision highp float;
${inputs}
uniform vec2 u_resolution;
out vec2 v_uv;
${passed.map((name) => `flat out vec4 v_${name};`).join('\n')}

void main() {
  vec2 corner = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0 - 1.0;
  v_uv = corner * ${extent};
${passed.map((name) => `  v_${name} = a_${name};`).join('\n')}

  vec2 local = v_uv * 0.5 * a_rect.zw;
  float c = cos(a_state.x), s = sin(a_state.x);
  vec2 px = a_rect.xy + vec2(local.x * c - local.y * s, local.x * s + local.y * c);
  // Pixel space has its origin at the top left; clip space points up.
  vec2 ndc = px / u_resolution * 2.0 - 1.0;
  gl_Position = vec4(ndc.x, -ndc.y, 0.0, 1.0);
}`;

export const layerFragment = ({ shade }: LayerShader): string => `#version 300 es
precision highp float;
uniform float u_time;
uniform sampler2D u_noise;   // tiling, one channel
in vec2 v_uv;
${passed.map((name) => `flat in vec4 v_${name};`).join('\n')}
out vec4 fragColor;

const float TAU = 6.28318530718;

// Rarity-coloured light plus white heat.
vec3 lit(float tint, float heat) { return v_color.rgb * tint + heat; }

// The star is the drop's only light source: layers it lights swing between
// these two levels in step with its breath.
float breath(float lo, float hi) { return mix(lo, hi, v_state.w); }

${shade}

void main() { fragColor = vec4(shade(v_uv) * v_color.a, 0.0); }`;
