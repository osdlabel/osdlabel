import { describe, it, expect } from 'vitest';
import { growPreviewBounds, marginScale } from '../../../src/tools/margin-scale.js';
import {
  DEFAULT_MAX_MASK_CANVAS_PIXELS,
  MAX_MASK_CANVAS_SIDE,
} from '../../../src/mask-canvas-limit.js';
import { fitsCanvas, mipBox, previewMipFactor } from '../../../src/tools/preview-mip.js';
import type { MaskRegion } from '@osdlabel/mask';

describe('marginScale', () => {
  it('keeps the full margin when the grown box fits', () => {
    expect(marginScale(100, 50, 50, 25, 200 * 100)).toBe(1);
  });

  it('scales the margin so the grown box meets the area exactly', () => {
    for (const [w, h, mx, my, max] of [
      [4_000, 3_000, 2_000, 1_500, 16 * 1024 * 1024],
      [30_000, 10, 1_383, 5, 400_000],
      [10, 30_000, 0, 15_000, 400_000],
    ] as const) {
      const s = marginScale(w, h, mx, my, max);
      expect(s).toBeGreaterThan(0);
      expect(s).toBeLessThan(1);
      expect((w + 2 * s * mx) * (h + 2 * s * my)).toBeCloseTo(max, 0);
    }
  });

  it('gives no margin to a box already at the area', () => {
    expect(marginScale(100, 100, 50, 50, 100 * 100)).toBe(0);
    expect(marginScale(100, 100, 50, 50, 50)).toBe(0);
  });
});

describe('growPreviewBounds', () => {
  it('spends no margin on room the image edge clips away (#243 round 2, minor 6)', () => {
    // A full-height 7,000 x 2,000 box at the left edge of a 20,000 x 2,000
    // grid: 14 M cells, under 16 Mi. Only the right side has room. Charging
    // the clipped top, bottom and left margins against the budget left the
    // right one 331 cells, so the preview was rebuilt about once per 64-cell
    // chunk near the budget: 18 previews, 310 Mi px, on a full-height bar.
    const box = { x: 0, y: 0, width: 7_000, height: 2_000 };
    const grown = growPreviewBounds(box, 20_000, 2_000);
    expect([grown.x, grown.y, grown.height]).toEqual([0, 0, 2_000]);
    // The budget's whole remainder goes right: 16 Mi / 2,000 - 7,000 = 1,388.
    expect(grown.width - box.width).toBe(1_388);
    expect(grown.width * grown.height).toBeLessThanOrEqual(DEFAULT_MAX_MASK_CANVAS_PIXELS);
  });

  it('always contains the box, and stays in the grid', () => {
    for (const [box, w, h] of [
      [{ x: 0, y: 0, width: 10, height: 10 }, 10, 10],
      [{ x: 5, y: 5, width: 4_000, height: 4_000 }, 5_000, 5_000],
      [{ x: 30_000, y: 0, width: 32_767, height: 1 }, 100_000, 3],
    ] as const) {
      const grown = growPreviewBounds(box, w, h);
      expect(grown.x).toBeLessThanOrEqual(box.x);
      expect(grown.y).toBeLessThanOrEqual(box.y);
      expect(grown.x + grown.width).toBeGreaterThanOrEqual(box.x + box.width);
      expect(grown.y + grown.height).toBeGreaterThanOrEqual(box.y + box.height);
      expect(grown.x).toBeGreaterThanOrEqual(0);
      expect(grown.y + grown.height).toBeLessThanOrEqual(Math.max(h, box.y + box.height));
    }
  });

  /** The canvas a preview over `cover` is drawn on at `factor`, in pixels. */
  const canvasOf = (cover: MaskRegion, factor: number) => {
    const mip = mipBox(cover, factor);
    return mip.width * mip.height;
  };

  it("keeps the preview at its box's own level, within the budget, for any budget", () => {
    // The level is the box's (what the renderer draws the committed mask at);
    // the margin is sized at that level, so the cover needs the same one.
    // Before, past the budget the cover could reach twice the box's area and
    // a level coarser, and a budget raised past 16 Mi capped the margin at
    // 16 Mi, so a box that fitted the budget was previewed a level coarser.
    const RAISED = 32 * 1024 * 1024;
    for (const budget of [1_000_000, DEFAULT_MAX_MASK_CANVAS_PIXELS, RAISED, 256 * 1024 * 1024]) {
      for (const side of [700, 1_000, 3_000, 4_096, 4_500, 5_700, 6_000, 8_000, 12_000]) {
        for (const offset of [0, 1, 777, 4_000]) {
          const box = { x: offset, y: offset + 3, width: side, height: side - 5 };
          const factor = previewMipFactor(box, 1, budget)!;
          const cover = growPreviewBounds(box, 40_000, 40_000, budget, factor);
          const label = `budget ${budget}, ${side} at ${offset}`;
          expect(fitsCanvas(mipBox(cover, factor), budget), label).toBe(true);
          expect(previewMipFactor(cover, 1, budget), label).toBe(factor);
          // Contains the box, inside the image.
          expect(cover.x <= box.x && cover.y <= box.y, label).toBe(true);
          expect(cover.x + cover.width, label).toBeGreaterThanOrEqual(box.x + box.width);
          expect(cover.y + cover.height, label).toBeGreaterThanOrEqual(box.y + box.height);
          expect(cover.x + cover.width, label).toBeLessThanOrEqual(40_000);
        }
      }
    }
  });

  it('gives a box that fits a raised budget its whole margin within it, past 16 Mi', () => {
    // 5,000 square is 25 M cells: under a 32 Mi budget, over the default.
    // The old 16 Mi cap on the margin made the cover twice the box, 50 M,
    // which only fitted a level coarser.
    const box = { x: 10_000, y: 10_000, width: 5_000, height: 5_000 };
    const budget = 32 * 1024 * 1024;
    const cover = growPreviewBounds(box, 40_000, 40_000, budget, 1);
    expect(cover.width * cover.height).toBeLessThanOrEqual(budget);
    expect(cover.width * cover.height).toBeGreaterThan(0.99 * budget);
  });

  it('never costs more than twice the box, or the default budget, however high the budget', () => {
    // A raised budget must not bring back previews many times their mask
    // (#158): 466 MB of RGBA for a 53 MB mask, when the margin was half the
    // extent on every side.
    const budget = 256 * 1024 * 1024;
    for (const side of [1_000, 2_500, 3_000, 5_000, 10_000]) {
      const cap = Math.max(DEFAULT_MAX_MASK_CANVAS_PIXELS, 2 * side * side);
      const box = { x: 15_000, y: 15_000, width: side, height: side };
      const cover = growPreviewBounds(box, 40_000, 40_000, budget, 1);
      expect(cover.width * cover.height, `${side}`).toBeLessThanOrEqual(cap);
      // And the margin is used up to it, or to its usual half extent a side
      // (4x the box) when that is less, so growth stays geometric.
      const full = Math.min(cap, 4 * side * side);
      expect(cover.width * cover.height, `${side}`).toBeGreaterThan(0.99 * full);
    }
    // Past the budget, the same rule in the mip's own cells.
    const box = { x: 20_000, y: 20_000, width: 30_000, height: 17_000 };
    const factor = previewMipFactor(box, 1, budget)!;
    expect(factor).toBe(2);
    const cover = growPreviewBounds(box, 100_000, 100_000, budget, factor);
    expect(canvasOf(cover, factor)).toBeLessThanOrEqual(budget);
    expect(canvasOf(cover, factor)).toBeLessThanOrEqual(2 * canvasOf(box, factor));
  });

  it('grows a mask past the canvas side within the side, at the mip it is drawn from', () => {
    // 40,000 x 11 cells: drawn at level 2, 20,000 x 6. Its margin may take
    // the mip to the side, never past it.
    const box = { x: 30_000, y: 100, width: 40_000, height: 11 };
    const factor = previewMipFactor(box, 1, DEFAULT_MAX_MASK_CANVAS_PIXELS)!;
    expect(factor).toBe(2);
    const cover = growPreviewBounds(box, 100_000, 200, DEFAULT_MAX_MASK_CANVAS_PIXELS, factor);
    const mip = mipBox(cover, factor);
    expect(mip.width).toBeLessThanOrEqual(MAX_MASK_CANVAS_SIDE);
    expect(mip.width).toBeGreaterThan(20_000);
  });
});
