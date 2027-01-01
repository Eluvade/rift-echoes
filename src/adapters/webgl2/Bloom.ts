import type { Rect, Viewport } from '../../core/frame.js';
import { Program, createProgram } from './program.js';
import { COMPOSITE_FRAG, DOWN_FRAG, FULLSCREEN_VERT, UP_FRAG } from './shaders/post.js';
import { Target, createTarget, deleteTarget } from './target.js';

/** How much of each pyramid level is replaced by the blurrier one below it, from
 *  half size down. 1 = entirely. Equals a gaussian of sigma 20 px. */
const CARRY = [1, 1, 1, 0.24];
const LEVELS = CARRY.length + 1;
const INTENSITY = 1.0;
const EXPOSURE = 1.15;

/** HDR scene target plus the glow and tonemap that bring it to the canvas.
 *
 *  The blur walks down a pyramid of half-size targets and back up, mixing each
 *  level into the next, so a wide halo costs a handful of texture reads per pixel
 *  no matter how wide it is. Every pass is scissored to the lit region. */
export class Bloom {
  private readonly down: Program<'u_source' | 'u_texel'>;
  private readonly up: Program<'u_source' | 'u_texel'>;
  private readonly composite: Program<'u_scene' | 'u_bloom' | 'u_intensity' | 'u_exposure'>;
  private readonly vao: WebGLVertexArrayObject;
  /** [0] is the full-size scene, [1..LEVELS] the blur pyramid. */
  private targets: Target[] = [];

  constructor(private readonly gl: WebGL2RenderingContext) {
    // Either one makes RGBA16F renderable; some Apple devices only have the second.
    if (!gl.getExtension('EXT_color_buffer_float') && !gl.getExtension('EXT_color_buffer_half_float')) {
      throw new Error('Half-float render targets are required for HDR bloom');
    }
    this.down = createProgram(gl, FULLSCREEN_VERT, DOWN_FRAG, ['u_source', 'u_texel']);
    this.up = createProgram(gl, FULLSCREEN_VERT, UP_FRAG, ['u_source', 'u_texel']);
    this.composite = createProgram(gl, FULLSCREEN_VERT, COMPOSITE_FRAG,
      ['u_scene', 'u_bloom', 'u_intensity', 'u_exposure']);
    this.vao = gl.createVertexArray()!;
  }

  resize({ width, height }: Viewport): void {
    if (this.targets[0]?.width === width && this.targets[0].height === height) return;
    this.release();
    this.targets = Array.from({ length: LEVELS + 1 }, (_, i) =>
      createTarget(this.gl, Math.max(1, width >> i), Math.max(1, height >> i)));
  }

  /** Clear the HDR target and direct drawing into it. */
  begin(): void {
    const { gl } = this;
    gl.disable(gl.SCISSOR_TEST);
    gl.clearColor(0, 0, 0, 0);
    // Blur passes read slightly outside the lit region, so no level may keep
    // pixels from an earlier frame.
    for (const t of [...this.targets].reverse()) {
      this.bind(t);
      gl.clear(gl.COLOR_BUFFER_BIT);
    }
  }

  /** Blur, tonemap and write to the canvas. `lit` is in top-left-origin pixels
   *  and must already include room for the glow. */
  present(lit: Rect): void {
    const { gl, targets } = this;
    gl.enable(gl.SCISSOR_TEST);
    gl.bindVertexArray(this.vao);
    gl.activeTexture(gl.TEXTURE0);

    gl.disable(gl.BLEND);
    gl.useProgram(this.down.handle);
    for (let i = 1; i <= LEVELS; i++) this.pass(this.down, targets[i - 1], targets[i], lit);

    gl.enable(gl.BLEND);
    gl.useProgram(this.up.handle);
    gl.blendFunc(gl.CONSTANT_ALPHA, gl.ONE_MINUS_CONSTANT_ALPHA);
    for (let i = LEVELS; i > 1; i--) {
      gl.blendColor(0, 0, 0, CARRY[i - 2]);
      this.pass(this.up, targets[i], targets[i - 1], lit);
    }

    gl.disable(gl.BLEND);
    const [scene, bloom] = targets;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, scene.width, scene.height);
    gl.disable(gl.SCISSOR_TEST);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.SCISSOR_TEST);
    this.scissor(scene, lit);
    const { handle, uniforms } = this.composite;
    gl.useProgram(handle);
    gl.uniform1i(uniforms.u_scene, 0);
    gl.uniform1i(uniforms.u_bloom, 1);
    gl.uniform1f(uniforms.u_intensity, INTENSITY);
    gl.uniform1f(uniforms.u_exposure, EXPOSURE);
    gl.bindTexture(gl.TEXTURE_2D, scene.texture);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, bloom.texture);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.disable(gl.SCISSOR_TEST);
  }

  destroy(): void {
    this.release();
    for (const p of [this.down, this.up, this.composite]) this.gl.deleteProgram(p.handle);
    this.gl.deleteVertexArray(this.vao);
  }

  private pass(program: Program<'u_source' | 'u_texel'>, from: Target, to: Target, lit: Rect): void {
    const { gl } = this;
    this.bind(to);
    this.scissor(to, lit);
    gl.bindTexture(gl.TEXTURE_2D, from.texture);
    gl.uniform1i(program.uniforms.u_source, 0);
    gl.uniform2f(program.uniforms.u_texel, 1 / from.width, 1 / from.height);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  private bind({ framebuffer, width, height }: Target): void {
    this.gl.bindFramebuffer(this.gl.FRAMEBUFFER, framebuffer);
    this.gl.viewport(0, 0, width, height);
  }

  /** Scissor `target` to the lit box, flipped to GL's bottom-left origin. */
  private scissor(target: Target, lit: Rect): void {
    const [scene] = this.targets;
    const sx = target.width / scene.width, sy = target.height / scene.height;
    const x = Math.floor(lit.x0 * sx), y = Math.floor((scene.height - lit.y1) * sy);
    this.gl.scissor(x, y, Math.ceil(lit.x1 * sx) - x, Math.ceil((scene.height - lit.y0) * sy) - y);
  }

  private release(): void {
    for (const t of this.targets) deleteTarget(this.gl, t);
    this.targets = [];
  }
}
