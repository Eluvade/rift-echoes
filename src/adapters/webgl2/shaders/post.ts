/** One triangle that covers the viewport; needs no vertex buffer. */
export const FULLSCREEN_VERT = `#version 300 es
out vec2 v_uv;
void main() {
  v_uv = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  gl_Position = vec4(v_uv * 2.0 - 1.0, 0.0, 1.0);
}`;

const HEADER = `#version 300 es
precision highp float;
in vec2 v_uv;
out vec4 fragColor;
`;

// The down / up pair is the "dual filter" blur (Bjorge, SIGGRAPH 2015): every
// tap lands between texels so the bilinear sampler does most of the averaging.
export const DOWN_FRAG = `${HEADER}
uniform sampler2D u_source;
uniform vec2 u_texel;
void main() {
  vec3 c = texture(u_source, v_uv).rgb * 4.0;
  c += texture(u_source, v_uv + u_texel * vec2(-1.0, -1.0)).rgb;
  c += texture(u_source, v_uv + u_texel * vec2( 1.0, -1.0)).rgb;
  c += texture(u_source, v_uv + u_texel * vec2(-1.0,  1.0)).rgb;
  c += texture(u_source, v_uv + u_texel * vec2( 1.0,  1.0)).rgb;
  fragColor = vec4(c / 8.0, 0.0);
}`;

export const UP_FRAG = `${HEADER}
uniform sampler2D u_source;
uniform vec2 u_texel;
void main() {
  vec3 c = texture(u_source, v_uv + u_texel * vec2(-1.0, 0.0)).rgb;
  c += texture(u_source, v_uv + u_texel * vec2( 1.0, 0.0)).rgb;
  c += texture(u_source, v_uv + u_texel * vec2(0.0, -1.0)).rgb;
  c += texture(u_source, v_uv + u_texel * vec2(0.0,  1.0)).rgb;
  c += texture(u_source, v_uv + u_texel * vec2(-0.5, -0.5)).rgb * 2.0;
  c += texture(u_source, v_uv + u_texel * vec2( 0.5, -0.5)).rgb * 2.0;
  c += texture(u_source, v_uv + u_texel * vec2(-0.5,  0.5)).rgb * 2.0;
  c += texture(u_source, v_uv + u_texel * vec2( 0.5,  0.5)).rgb * 2.0;
  fragColor = vec4(c / 12.0, 0.0);
}`;

export const COMPOSITE_FRAG = `${HEADER}
uniform sampler2D u_scene;
uniform sampler2D u_bloom;
uniform float u_intensity;
uniform float u_exposure;

// Interleaved gradient noise (Jimenez 2014): breaks up 8-bit banding.
float dither(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }

// ACES filmic curve (Narkowicz fit).
vec3 aces(vec3 x) {
  return clamp(x * (2.51 * x + 0.03) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
}

void main() {
  // Layers may emit negative light to darken; never let that go below black.
  vec3 hdr = max(texture(u_scene, v_uv).rgb + texture(u_bloom, v_uv).rgb * u_intensity, 0.0);
  vec3 color = aces(hdr * u_exposure);
  // The curve greys bright colours; push their saturation back up.
  color = clamp(mix(vec3(dot(color, vec3(0.2126, 0.7152, 0.0722))), color, 1.35), 0.0, 1.0);
  float cover = max(color.r, max(color.g, color.b));
  // Premultiplied: light covers the backdrop only as much as it is bright.
  color = color * cover + (dither(gl_FragCoord.xy) - 0.5) / 255.0 * smoothstep(0.0, 0.01, cover * cover);
  fragColor = vec4(clamp(color, 0.0, cover), cover);
}`;
