import type { Frame, Viewport } from './core/frame.js';
import type { LayerKind } from './core/types.js';

/** Draws finished frames. Knows nothing about rarities, emitters or time. */
export interface RenderBackend {
  /** Get these layer kinds ready up front; others are prepared on first use. */
  prepare(kinds: Iterable<LayerKind>): void;
  render(frame: Frame): void;
  destroy(): void;
}

/** Calls back once per display frame. */
export interface FrameLoop {
  request(callback: (nowMs: number) => void): number;
  cancel(handle: number): void;
}

/** Where the result is shown; measured in device pixels. */
export interface Surface {
  measure(): Viewport;
}
