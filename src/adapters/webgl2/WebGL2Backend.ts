import { Frame, GLOW_MARGIN, Rect } from '../../core/frame.js';
import { clamp, seededRng } from '../../core/math.js';
import { tilingNoise } from '../../core/noise.js';
import type { LayerKind } from '../../core/types.js';
import type { RenderBackend } from '../../ports.js';
import { Bloom } from './Bloom.js';
import { InstanceStream } from './instances.js';
import { Program, createProgram } from './program.js';
import { LAYER_SHADERS, LayerShader, layerFragment, layerVertex } from './shaders/index.js';

const UNIFORMS = ['u_resolution', 'u_time', 'u_noise'] as const;
type LayerProgram = Program<(typeof UNIFORMS)[number]>;

const NOISE_SIZE = 256;
const NOISE_CELLS = 16;
const NOISE_SEED = 7; // fixed, so flares look the same on every load

const createNoiseTexture = (gl: WebGL2RenderingContext): WebGLTexture => {
  const texture = gl.createTexture()!;
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, NOISE_SIZE, NOISE_SIZE, 0, gl.RED, gl.UNSIGNED_BYTE,
    tilingNoise(NOISE_SIZE, NOISE_CELLS, seededRng(NOISE_SEED)));
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  return texture;
};

/** The box a frame can touch once its glow is added, clipped to the viewport. */
const litRegion = ({ bounds: b, width, height }: Frame): Rect => ({
  x0: clamp(Math.floor(b.x0 - GLOW_MARGIN), 0, width),
  y0: clamp(Math.floor(b.y0 - GLOW_MARGIN), 0, height),
  x1: clamp(Math.ceil(b.x1 + GLOW_MARGIN), 0, width),
  y1: clamp(Math.ceil(b.y1 + GLOW_MARGIN), 0, height),
});

/** Draws each batch additively into an HDR target, then blooms and tonemaps. */
export class WebGL2Backend implements RenderBackend {
  private readonly gl: WebGL2RenderingContext;
  private readonly bloom: Bloom;
  private readonly stream: InstanceStream;
  private readonly noise: WebGLTexture;
  // Keyed by shader, so kinds that look alike share one program.
  private readonly programs = new Map<LayerShader, LayerProgram>();
  private blank = true;

  constructor(private readonly canvas: HTMLCanvasElement) {
    const gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false });
    if (!gl) throw new Error('WebGL2 not supported');
    this.gl = gl;
    this.bloom = new Bloom(gl);
    this.stream = new InstanceStream(gl);
    this.noise = createNoiseTexture(gl);
  }

  prepare(kinds: Iterable<LayerKind>): void {
    for (const kind of kinds) this.programFor(kind);
  }

  render(frame: Frame): void {
    this.resize(frame);
    if (frame.count === 0) return this.clear();
    this.blank = false;

    const { gl } = this;
    this.bloom.begin();
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.noise);
    this.stream.upload(frame);
    for (const { kind, first, count } of frame.batches) {
      const { handle, uniforms } = this.programFor(kind);
      gl.useProgram(handle);
      gl.uniform2f(uniforms.u_resolution, frame.width, frame.height);
      gl.uniform1f(uniforms.u_time, frame.time);
      gl.uniform1i(uniforms.u_noise, 0);
      this.stream.draw(first, count);
    }
    this.bloom.present(litRegion(frame));
  }

  destroy(): void {
    for (const { handle } of this.programs.values()) this.gl.deleteProgram(handle);
    this.gl.deleteTexture(this.noise);
    this.stream.destroy();
    this.bloom.destroy();
  }

  private programFor(kind: LayerKind): LayerProgram {
    const shader = LAYER_SHADERS[kind];
    let program = this.programs.get(shader);
    if (!program) {
      program = createProgram(this.gl, layerVertex(shader), layerFragment(shader), UNIFORMS);
      this.programs.set(shader, program);
    }
    return program;
  }

  private resize({ width, height }: Frame): void {
    // The host may have set the canvas size itself, so check the real thing.
    if (this.canvas.width !== width || this.canvas.height !== height) {
      this.canvas.width = width;
      this.canvas.height = height;
      this.blank = true; // resizing a canvas clears it
    }
    this.bloom.resize({ width, height });
  }

  /** Nothing to draw: wipe the last picture once, then do no GPU work at all. */
  private clear(): void {
    if (this.blank) return;
    const { gl } = this;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    this.blank = true;
  }
}
