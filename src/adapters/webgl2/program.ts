export interface Program<U extends string> {
  handle: WebGLProgram;
  uniforms: Record<U, WebGLUniformLocation | null>;
}

const compile = (gl: WebGL2RenderingContext, type: number, source: string): WebGLShader => {
  const shader = gl.createShader(type)!;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  return shader;
};

/** Compile, link and look up uniforms. Shader status is only queried when the
 *  link fails, because asking forces the driver to finish compiling. */
export function createProgram<U extends string>(
  gl: WebGL2RenderingContext,
  vertex: string,
  fragment: string,
  uniforms: readonly U[],
): Program<U> {
  const handle = gl.createProgram()!;
  const shaders = [compile(gl, gl.VERTEX_SHADER, vertex), compile(gl, gl.FRAGMENT_SHADER, fragment)];
  for (const s of shaders) gl.attachShader(handle, s);
  gl.linkProgram(handle);
  if (!gl.getProgramParameter(handle, gl.LINK_STATUS)) {
    const log = [gl.getProgramInfoLog(handle), ...shaders.map((s) => gl.getShaderInfoLog(s))];
    throw new Error(`Shader program failed: ${log.filter(Boolean).join('\n')}`);
  }
  for (const s of shaders) gl.deleteShader(s);
  return {
    handle,
    uniforms: Object.fromEntries(
      uniforms.map((name) => [name, gl.getUniformLocation(handle, name)]),
    ) as Program<U>['uniforms'],
  };
}
