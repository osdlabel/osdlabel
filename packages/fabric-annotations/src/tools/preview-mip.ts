import {
  MAX_MASK_DOWNSAMPLE,
  denseRaster,
  majorityCoarsen,
  type MaskBuffer,
  type MaskRegion,
} from '@osdlabel/mask';
import { MAX_MASK_CANVAS_SIDE } from '../mask-canvas-limit.js';

/**
 * The brush's live preview past the display budget (I8): drawn from a display
 * mip of the stroke's buffer, as `buildMaskFabricObject` draws a committed
 * mask past it, so no preview canvas is larger than a committed mask's. The
 * buffer itself stays at its own resolution; only what is drawn is coarser.
 */

/**
 * `box`, in cells, as the cells of a mip `factor` times coarser it touches:
 * rounded out, so the mip box covers every cell of `box`.
 */
export function mipBox(box: MaskRegion, factor: number): MaskRegion {
  if (factor === 1) return box;
  const x = Math.floor(box.x / factor);
  const y = Math.floor(box.y / factor);
  return {
    x,
    y,
    width: Math.ceil((box.x + box.width) / factor) - x,
    height: Math.ceil((box.y + box.height) / factor) - y,
  };
}

/**
 * The factor a preview of `box` (cells at `downsample`) is drawn at under a
 * display budget of `budget` canvas pixels: 1 when the box fits, else the
 * smallest power of two whose mip box fits — the level `buildMaskFabricObject`
 * reaches by halving the committed mask until it fits. Fitting is the
 * renderer's test: the budget's area, and no side past
 * {@link MAX_MASK_CANVAS_SIDE}, so a stroke too long for one canvas is drawn
 * coarser rather than refused. `null` when even the coarsest grid
 * (`MAX_MASK_DOWNSAMPLE`) does not fit, which takes a budget of a few pixels.
 *
 * The brush passes the mask's own box, never the preview's cover with its
 * growth margin: the margin is sized to fit at this level, so it never makes
 * the preview coarser than the committed mask.
 */
export function previewMipFactor(
  box: MaskRegion,
  downsample: number,
  budget: number,
): number | null {
  let factor = 1;
  for (;;) {
    if (fitsCanvas(mipBox(box, factor), budget)) return factor;
    if (downsample * factor * 2 > MAX_MASK_DOWNSAMPLE) return null;
    factor *= 2;
  }
}

/** Whether a canvas over `box` fits `budget` pixels, with no side past what a canvas draws. */
export function fitsCanvas(box: MaskRegion, budget: number): boolean {
  return (
    box.width <= MAX_MASK_CANVAS_SIDE &&
    box.height <= MAX_MASK_CANVAS_SIDE &&
    box.width * box.height <= budget
  );
}

/** The most buffer cells one band of a mip repaint reads at a time: bounds its scratch memory. */
const BAND_CELLS = 4 * 1024 * 1024;

/**
 * Visits the set cells of `region` — in cells of the mip `factor` times
 * coarser than `buffer` — as row spans `(my, mx0, mx1)` in absolute mip
 * coordinates, in row-major order.
 *
 * A mip cell's value is the built-in majority rule (`majorityCoarsen`)
 * applied `log2(factor)` times, exactly as the renderer builds a committed
 * mask's display mip: each level's cell depends only on its own children, so
 * a region aligned to whole mip cells coarsens to the same cells the whole
 * mask would. Only the buffer cells under `region` that the buffer has
 * allocated are read, a band at a time, so the cost is proportional to the
 * region, never to the mask.
 */
export function forEachMipSpan(
  buffer: MaskBuffer,
  factor: number,
  region: MaskRegion,
  visit: (my: number, mx0: number, mx1: number) => void,
): void {
  // Nothing outside the buffer's allocation is set: clip to it, rounded out
  // to whole mip cells so every cell read is a whole block.
  const allocated = mipBox(buffer.cellBounds, factor);
  const left = Math.max(region.x, allocated.x);
  const top = Math.max(region.y, allocated.y);
  const right = Math.min(region.x + region.width, allocated.x + allocated.width);
  const bottom = Math.min(region.y + region.height, allocated.y + allocated.height);
  if (right <= left || bottom <= top) return;

  const x0 = left * factor;
  const x1 = Math.min(buffer.gridWidth, right * factor);
  if (x1 <= x0) return;
  const width = x1 - x0;
  const bandRows = Math.max(1, Math.floor(BAND_CELLS / (width * factor)));
  let row: Uint8Array | null = null;
  for (let my = top; my < bottom; my += bandRows) {
    const y0 = my * factor;
    const y1 = Math.min(buffer.gridHeight, Math.min(bottom, my + bandRows) * factor);
    if (y1 <= y0) break;
    const data = new Uint8Array(width * (y1 - y0));
    for (let cy = y0; cy < y1; cy++) {
      const into = data.subarray((cy - y0) * width, (cy - y0 + 1) * width);
      if (buffer.copyRow) {
        buffer.copyRow(cy, x0, x1, into);
      } else {
        row ??= new Uint8Array(width);
        for (let i = 0; i < width; i++) row[i] = buffer.get(x0 + i, cy);
        into.set(row);
      }
    }
    let raster = denseRaster({
      cells: { x: x0, y: y0, width, height: y1 - y0 },
      data,
      imageWidth: buffer.imageWidth,
      imageHeight: buffer.imageHeight,
      downsample: buffer.downsample,
    });
    for (let f = 1; f < factor; f *= 2) raster = majorityCoarsen(raster);
    raster.forEachSpan(visit);
  }
}
