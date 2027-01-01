import { animationFrameLoop, canvasSurface, createFullscreenCanvas } from './adapters/browser/canvas.js';
import { WebGL2Backend } from './adapters/webgl2/WebGL2Backend.js';
import { RiftEngine } from './RiftEngine.js';

export interface RiftRendererOptions {
  /** Canvas to draw into. Omit to have a full-size one appended to the page. */
  canvas?: HTMLCanvasElement;
}

/** The engine wired to a browser canvas through WebGL2. */
export class RiftRenderer extends RiftEngine {
  constructor(options: RiftRendererOptions = {}) {
    const canvas = options.canvas ?? createFullscreenCanvas();
    super({
      backend: new WebGL2Backend(canvas),
      loop: animationFrameLoop,
      surface: canvasSurface(canvas),
    });
  }
}
