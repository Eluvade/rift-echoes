import { FLOATS_PER_INSTANCE, Frame, INSTANCE_FIELDS } from '../../core/frame.js';

const BYTES = Float32Array.BYTES_PER_ELEMENT;
const STRIDE_BYTES = FLOATS_PER_INSTANCE * BYTES;

/** GPU copy of a frame's instances. The whole frame goes up in one call; each
 *  batch then points the attributes at its own slice. */
export class InstanceStream {
  private readonly buffer: WebGLBuffer;
  private readonly vao: WebGLVertexArrayObject;

  constructor(private readonly gl: WebGL2RenderingContext) {
    this.buffer = gl.createBuffer()!;
    this.vao = gl.createVertexArray()!;
    gl.bindVertexArray(this.vao);
    INSTANCE_FIELDS.forEach((_, location) => {
      gl.enableVertexAttribArray(location);
      gl.vertexAttribDivisor(location, 1);
    });
    gl.bindVertexArray(null);
  }

  upload({ instances, count }: Frame): void {
    const { gl } = this;
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    gl.bufferData(gl.ARRAY_BUFFER, instances, gl.STREAM_DRAW, 0, count * FLOATS_PER_INSTANCE);
  }

  draw(first: number, count: number): void {
    const { gl } = this;
    INSTANCE_FIELDS.forEach((_, location) => {
      gl.vertexAttribPointer(location, 4, gl.FLOAT, false, STRIDE_BYTES, first * STRIDE_BYTES + location * 4 * BYTES);
    });
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);
  }

  destroy(): void {
    this.gl.deleteBuffer(this.buffer);
    this.gl.deleteVertexArray(this.vao);
  }
}
