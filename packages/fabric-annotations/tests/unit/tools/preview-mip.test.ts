import { describe, it, expect } from 'vitest';
import {
  BoundedDenseMaskBuffer,
  MAX_MASK_DOWNSAMPLE,
  majorityCoarsen,
  toDenseSnapshot,
  type MaskRaster,
} from '@osdlabel/mask';
import { forEachMipSpan, mipBox, previewMipFactor } from '../../../src/tools/preview-mip.js';

/** A deterministic pseudo-random sequence in [0, 1). */
function random(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1_664_525 + 1_013_904_223) >>> 0;
    return s / 2 ** 32;
  };
}

/** Whether mip cell (`x`, `y`) of `raster` is set. */
function cellOf(raster: MaskRaster): (x: number, y: number) => boolean {
  const dense = toDenseSnapshot(raster);
  const { x, y, width, height } = dense.cells;
  return (cx, cy) =>
    cx >= x &&
    cy >= y &&
    cx < x + width &&
    cy < y + height &&
    dense.data[(cy - y) * width + (cx - x)] === 1;
}

describe('mipBox', () => {
  it('rounds a box out to the mip cells it touches', () => {
    expect(mipBox({ x: 3, y: 4, width: 5, height: 1 }, 1)).toEqual({
      x: 3,
      y: 4,
      width: 5,
      height: 1,
    });
    expect(mipBox({ x: 3, y: 4, width: 5, height: 1 }, 4)).toEqual({
      x: 0,
      y: 1,
      width: 2,
      height: 1,
    });
  });
});

describe('previewMipFactor', () => {
  it('is 1 for a box within the budget, and the smallest power of two that fits past it', () => {
    expect(previewMipFactor({ x: 0, y: 0, width: 100, height: 100 }, 1, 10_000)).toBe(1);
    expect(previewMipFactor({ x: 0, y: 0, width: 101, height: 100 }, 1, 10_000)).toBe(2);
    expect(previewMipFactor({ x: 0, y: 0, width: 400, height: 400 }, 1, 10_000)).toBe(4);
    // Rounded out: an odd origin can take one more mip cell a side.
    expect(previewMipFactor({ x: 1, y: 1, width: 400, height: 400 }, 1, 10_000)).toBe(8);
    expect(previewMipFactor({ x: 0, y: 0, width: 4_096, height: 4_096 }, 1, Infinity)).toBe(1);
  });

  it('also halves for the canvas side, as the renderer does, whatever the budget', () => {
    expect(previewMipFactor({ x: 0, y: 0, width: 32_767, height: 1 }, 1, Infinity)).toBe(1);
    expect(previewMipFactor({ x: 0, y: 0, width: 32_768, height: 1 }, 1, Infinity)).toBe(2);
    expect(previewMipFactor({ x: 0, y: 0, width: 11, height: 40_000 }, 1, Infinity)).toBe(2);
    // 70,000 wide needs a quarter to come within the side.
    expect(previewMipFactor({ x: 0, y: 0, width: 70_000, height: 900 }, 1, Infinity)).toBe(4);
  });

  it('is null when not even the coarsest grid fits', () => {
    const box = { x: 0, y: 0, width: 100_000, height: 100_000 };
    // 100,000 cells a side needs a factor past MAX_MASK_DOWNSAMPLE to fit one pixel.
    expect(previewMipFactor(box, 1, 1)).toBeNull();
    expect(previewMipFactor(box, MAX_MASK_DOWNSAMPLE / 2, 0.5)).toBeNull();
  });
});

describe('forEachMipSpan', () => {
  it('draws exactly the display mip the renderer would, any region, any level, any edge', () => {
    // An odd-sized image, so the last mip row and column have fewer children
    // at every level, and a mask touching both edges.
    for (const seed of [1, 2, 3]) {
      const next = random(seed);
      const buffer = new BoundedDenseMaskBuffer({ imageWidth: 203, imageHeight: 157 });
      for (let y = 0; y < 157; y++) {
        for (let x = 0; x < 203; x++) {
          if (next() < (x > 100 ? 0.8 : 0.35)) buffer.set(x, y, 1);
        }
      }
      for (const factor of [2, 4, 8, 16]) {
        let expected: MaskRaster = buffer.raster();
        for (let f = 1; f < factor; f *= 2) expected = majorityCoarsen(expected);
        const isSet = cellOf(expected);
        const grid = mipBox({ x: 0, y: 0, width: 203, height: 157 }, factor);
        for (const region of [
          grid,
          { x: 1, y: 2, width: 3, height: 2 },
          { x: grid.width - 2, y: grid.height - 1, width: 5, height: 5 },
        ]) {
          const seen = new Set<string>();
          forEachMipSpan(buffer, factor, region, (my, mx0, mx1) => {
            for (let mx = mx0; mx < mx1; mx++) seen.add(`${mx},${my}`);
          });
          for (let my = region.y; my < region.y + region.height; my++) {
            for (let mx = region.x; mx < region.x + region.width; mx++) {
              expect(seen.has(`${mx},${my}`), `seed ${seed} factor ${factor} (${mx}, ${my})`).toBe(
                isSet(mx, my),
              );
            }
          }
        }
      }
    }
  });

  it('reads only the rows under the region, not the whole mask', () => {
    const buffer = new BoundedDenseMaskBuffer({ imageWidth: 4_000, imageHeight: 4_000 });
    buffer.reserve!({ x: 0, y: 0, width: 4_000, height: 4_000 });
    let rows = 0;
    const copyRow = buffer.copyRow.bind(buffer);
    buffer.copyRow = (cy, x0, x1, into) => {
      rows++;
      copyRow(cy, x0, x1, into);
    };
    forEachMipSpan(buffer, 8, { x: 100, y: 100, width: 3, height: 2 }, () => {});
    expect(rows).toBe(16);
  });
});
