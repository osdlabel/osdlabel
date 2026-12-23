import type OpenSeadragon from 'openseadragon';
import { keepSingleTileSize } from './single-tile-size.js';
import { growSketchCanvas } from './sketch-canvas-size.js';

/** Viewers that already have the handler. Weak: it keeps no viewer alive. */
const prepared = new WeakSet<OpenSeadragon.Viewer>();

/**
 * Correct what OpenSeadragon's canvas drawer gets wrong under annotations.
 *
 * Call it once on a viewer you create yourself, right after creating it and
 * before opening an image. `ViewerCell` does this for its own.
 *
 * ```ts
 * const viewer = OpenSeadragon({ ...DEFAULT_VIEWER_OPTIONS, element });
 * prepareViewer(viewer);
 * ```
 *
 * It keeps an image that is a single tile, such as a plain image, at its true
 * size, where the drawer would stretch it by a CSS pixel; and it keeps a tiled
 * image whole when the view is rotated after the cell was resized. On another
 * drawer, or an OpenSeadragon version without the internals it corrects, it
 * does nothing.
 *
 * Calling it again is harmless. Call it again after `viewer.requestDrawer()`,
 * which makes a new drawer. It is undone when the viewer is destroyed.
 */
export function prepareViewer(viewer: OpenSeadragon.Viewer): void {
  keepSingleTileSize(viewer);

  if (prepared.has(viewer)) return;
  prepared.add(viewer);
  const onRotate = (): void => growSketchCanvas(viewer);
  viewer.addHandler('rotate', onRotate);
  viewer.addOnceHandler('destroy', () => viewer.removeHandler('rotate', onRotate));
}
