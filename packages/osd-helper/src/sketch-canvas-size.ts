import type OpenSeadragon from 'openseadragon';

/** The parts of OSD's canvas drawer this reads; all private, so any may be missing. */
interface SketchDrawer {
  readonly sketchCanvas?: HTMLCanvasElement | null;
  _calculateSketchCanvasSize?(): { readonly x: number; readonly y: number };
}

/**
 * Give the canvas drawer's second canvas the room a rotated view needs.
 *
 * Above 110% of full size, OSD composes an image of several tiles on a second
 * ("sketch") canvas and then draws that one rotated, so it has to be a square
 * with the cell's diagonal as its side. OSD 5.0.1 grows it from a `rotate`
 * handler that removes itself after the first turn, and otherwise resizes it
 * only with the cell. So after turning the view back to 0 and resizing the
 * cell, which shrinks the canvas to the cell's own size, the next turn left up
 * to half of the image undrawn. 6.1.1 has the same code.
 *
 * Only ever grows it. During an animated turn back to 0 the size OSD asks for
 * is already the small one, while the view on screen is still rotated.
 *
 * @internal
 */
export function growSketchCanvas(viewer: OpenSeadragon.Viewer): void {
  const drawer = viewer.drawer as unknown as SketchDrawer | null | undefined;
  const canvas = drawer?.sketchCanvas;
  if (!canvas || typeof drawer._calculateSketchCanvasSize !== 'function') return;
  const needed = drawer._calculateSketchCanvasSize();
  if (!(needed.x > canvas.width || needed.y > canvas.height)) return;
  const context = canvas.getContext('2d');
  const smoothing = context?.imageSmoothingEnabled;
  canvas.width = needed.x;
  canvas.height = needed.y;
  // Sizing a canvas resets its context, and OSD sets this one only when it
  // sizes the canvas itself.
  if (context && smoothing !== undefined) context.imageSmoothingEnabled = smoothing;
}
