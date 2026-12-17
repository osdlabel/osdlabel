import type { MaskRegion } from '@osdlabel/mask';
import { DEFAULT_MAX_MASK_CANVAS_PIXELS, MAX_MASK_CANVAS_SIDE } from '../mask-canvas-limit.js';
import { mipBox } from './preview-mip.js';

/**
 * The largest `s` in [0, 1] for which a `width` x `height` box grown by
 * `s · marginX` and `s · marginY` on each side has an area within `maxArea`.
 */
export function marginScale(
  width: number,
  height: number,
  marginX: number,
  marginY: number,
  maxArea: number,
): number {
  const grown = (width + 2 * marginX) * (height + 2 * marginY);
  if (grown <= maxArea) return 1;
  // (w + 2s·mx)(h + 2s·my) = maxArea, a quadratic in s with a = 4·mx·my,
  // b = 2(w·my + h·mx) and c = w·h − maxArea ≤ 0: its non-negative root.
  const a = 4 * marginX * marginY;
  const b = 2 * (width * marginY + height * marginX);
  const c = width * height - maxArea;
  if (c >= 0 || b === 0) return 0;
  const root = a === 0 ? -c / b : (-b + Math.sqrt(b * b - 4 * a * c)) / (2 * a);
  return Math.max(0, Math.min(1, root));
}

/**
 * The live preview's next bounds: `bounds` (the mask's box, in cells) grown by
 * a margin so the preview is not rebuilt at every step, clipped to the
 * `imageWidth` x `imageHeight` cell grid, and always containing `bounds`.
 * Pure, so the margin rule can be tested without drawing a preview.
 *
 * `factor` is the display mip the preview is drawn at, the level
 * `previewMipFactor` gives `bounds` alone under `budget` (1 when the box fits
 * it). The margin is measured, capped and rounded in cells of that mip, so the
 * preview's canvas, `mipBox(result, factor)`, always fits the budget and the
 * canvas side whenever the box does: the margin never pushes the preview to a
 * coarser level than the committed mask is drawn at, nor past the budget.
 *
 * It is also capped at the larger of {@link DEFAULT_MAX_MASK_CANVAS_PIXELS} and
 * twice the box's own canvas: a host that raises the budget gets a margin that
 * scales with the mask, not one that fills its budget around a small mask,
 * so no preview costs more than twice the canvas its mask is drawn on, or the
 * default budget, whichever is larger. At the default budget, or below it,
 * that cap is the budget itself.
 */
export function growPreviewBounds(
  bounds: MaskRegion,
  imageWidth: number,
  imageHeight: number,
  budget: number = DEFAULT_MAX_MASK_CANVAS_PIXELS,
  factor = 1,
): MaskRegion {
  // In cells of the mip the preview is drawn at: identical to the box and
  // grid themselves at factor 1.
  const box = mipBox(bounds, factor);
  const gridWidth = Math.ceil(imageWidth / factor);
  const gridHeight = Math.ceil(imageHeight / factor);
  const area = box.width * box.height;
  // #158, #243 P5, round 3: half the extent on every side made a preview up to
  // 4x the buffer — 466 MB of RGBA for a 53 MB mask — and a mask of 4 Mi cells
  // a preview past the 16 Mi an iPad draws. The cap below keeps the margin
  // inside the budget, so it never costs the preview a level, and inside
  // twice the box's canvas (or the default budget, for a small box), so a
  // raised budget does not bring back the 4x previews. Under the cap the
  // margin still scales with the extent, so growth stays geometric; at it,
  // growth costs a bounded number of copies of at most the cap each.
  const limit = Math.min(budget, Math.max(DEFAULT_MAX_MASK_CANVAS_PIXELS, 2 * area));
  // Never growing a side past what a canvas can draw: the margin is a
  // convenience, and a preview pushed a level coarser for its margin alone
  // would be drawn blockier than the mask it previews.
  const sideX = Math.max(
    0,
    Math.min(Math.ceil(box.width / 2), Math.floor((MAX_MASK_CANVAS_SIDE - box.width) / 2)),
  );
  const sideY = Math.max(
    0,
    Math.min(Math.ceil(box.height / 2), Math.floor((MAX_MASK_CANVAS_SIDE - box.height) / 2)),
  );
  // Each side's margin clipped to the room the image leaves first: the
  // budget was charged for margin the edge then clipped away, so near it the
  // margin shrank below a growth chunk and the preview was rebuilt about
  // once per chunk (23 previews on a full-height 20,000 x 2,000 bar; #243
  // round 2, minor 6).
  const room = {
    left: Math.min(sideX, box.x),
    right: Math.min(sideX, Math.max(0, gridWidth - box.x - box.width)),
    top: Math.min(sideY, box.y),
    bottom: Math.min(sideY, Math.max(0, gridHeight - box.y - box.height)),
  };
  // `marginScale` grows each axis by twice its margin, so an axis's two
  // sides are passed as their mean.
  const scale = marginScale(
    box.width,
    box.height,
    (room.left + room.right) / 2,
    (room.top + room.bottom) / 2,
    limit,
  );
  // Whole mip cells, floored, so the grown mip box stays within `limit`.
  const left = box.x - Math.floor(room.left * scale);
  const top = box.y - Math.floor(room.top * scale);
  const right = box.x + box.width + Math.floor(room.right * scale);
  const bottom = box.y + box.height + Math.floor(room.bottom * scale);

  // Back in cells. `min`/`max` against `bounds` on both sides, so containment
  // is structural rather than a property the margins happen to preserve.
  // Whatever the image size says, the preview always covers what the buffer
  // holds; the far edges clip to the image, which only trims a mip cell the
  // grid ends inside.
  const x = Math.min(bounds.x, Math.max(0, left * factor));
  const y = Math.min(bounds.y, Math.max(0, top * factor));
  const r = Math.max(bounds.x + bounds.width, Math.min(imageWidth, right * factor));
  const b = Math.max(bounds.y + bounds.height, Math.min(imageHeight, bottom * factor));
  return { x, y, width: r - x, height: b - y };
}
