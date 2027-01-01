import type { LayerKind } from '../../../core/types.js';
import type { LayerShader } from './common.js';
import { flare } from './flare.js';
import { flash } from './flash.js';
import { partic } from './partic.js';
import { glow, ring } from './ring.js';
import { sphere } from './sphere.js';
import { star } from './star.js';

export { layerFragment, layerVertex } from './common.js';
export type { LayerShader } from './common.js';

export const LAYER_SHADERS: Record<LayerKind, LayerShader> = {
  glow, ring, flare, star, sphere, flash,
  partic, partic2: partic, partic3: partic, orb: partic,
};
