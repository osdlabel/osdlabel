import { MAX_BRUSH_RADIUS, MIN_BRUSH_RADIUS } from '@osdlabel/viewer-api';

/**
 * Resizing steps proportionally, so the brush feels responsive whether it is
 * 2px or 200px across.
 */
export function nextBrushRadius(current: number, direction: 1 | -1): number {
  const step = Math.max(1, Math.round(current * 0.25));
  return Math.min(MAX_BRUSH_RADIUS, Math.max(MIN_BRUSH_RADIUS, current + step * direction));
}
