import type { TSliceToken } from './spending-ring.types';

export const RING_SIZE = 236;
export const RING_STROKE = 24;
/** a picked part swells to this */
export const RING_STROKE_PICKED = 32;
/** of the outline's corners: nearer a square than a circle */
export const RING_RADIUS = 48;
/** between two parts */
export const RING_GAP = 3;
/** quick enough never to be waited for */
export const RING_MOVE_MS = 320;
export const RING_PICK_MS = 160;
/** a place on the ring per color: a part keeps its own while the split changes, so it slides and grows instead of being redrawn */
export const RING_TOKENS: TSliceToken[] = ['chart-1', 'chart-2', 'chart-3', 'chart-4', 'chart-5', 'chart-6', 'slate', 'line'];
