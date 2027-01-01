import type { FrameLoop, Surface } from '../../ports.js';

/** Append a canvas that fills its containing block. */
export function createFullscreenCanvas(): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  Object.assign(canvas.style, { position: 'absolute', top: '0', left: '0', width: '100%', height: '100%' });
  document.body.appendChild(canvas);
  return canvas;
}

export const canvasSurface = (canvas: HTMLCanvasElement): Surface => ({
  measure() {
    const dpr = window.devicePixelRatio || 1;
    return {
      width: Math.round(canvas.clientWidth * dpr),
      height: Math.round(canvas.clientHeight * dpr),
    };
  },
});

export const animationFrameLoop: FrameLoop = {
  request: (callback) => requestAnimationFrame(callback),
  cancel: (handle) => cancelAnimationFrame(handle),
};
