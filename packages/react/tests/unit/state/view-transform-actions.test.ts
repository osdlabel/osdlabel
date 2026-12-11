import { describe, it, expect, afterEach, vi } from 'vitest';
import { act } from 'react';
import {
  DEFAULT_CELL_TRANSFORM,
  createImageId,
  type CellTransform,
  type ImageId,
} from '@osdlabel/viewer-api';
import type { UIAction } from 'osdlabel';
import { createActions } from '../../../src/state/actions.js';
import { renderAnnotator, type AnnotatorHarness } from '../render-annotator.js';
import { unmountAll } from '../mount.js';
import { imageId } from '../fixtures.js';

/**
 * The React counterpart of Solid's `view-transform-actions.test.ts`. Every
 * view action targets `getUIState().activeCellIndex`, read from the provider's
 * store, so these also pin that the getter follows the active cell rather than
 * the one current when `createActions` ran. Following a cell made active
 * earlier in the same batch is pinned in `actions.test.ts` (#217).
 */
describe('View Transform Actions', () => {
  afterEach(unmountAll);

  function createTestStore(): AnnotatorHarness {
    const h = renderAnnotator();
    h.run((a) => {
      a.setGridDimensions(2, 1);
      a.assignImageToCell(0, imageId);
    });
    return h;
  }

  it('rotateActiveImageCW rotates by 90 degrees', () => {
    const h = createTestStore();
    for (const rotation of [90, 180, 270, 0]) {
      h.run((a) => a.rotateActiveImageCW());
      expect(h.current.uiState.cellTransforms[0]).toEqual({ ...DEFAULT_CELL_TRANSFORM, rotation });
    }
  });

  it('rotateActiveImageCCW rotates by -90 degrees (270)', () => {
    const h = createTestStore();
    for (const rotation of [270, 180, 90, 0]) {
      h.run((a) => a.rotateActiveImageCCW());
      expect(h.current.uiState.cellTransforms[0]).toEqual({ ...DEFAULT_CELL_TRANSFORM, rotation });
    }
  });

  it('flipActiveImageH toggles horizontal flip', () => {
    const h = createTestStore();
    h.run((a) => a.flipActiveImageH());
    expect(h.current.uiState.cellTransforms[0]).toEqual({
      ...DEFAULT_CELL_TRANSFORM,
      flippedH: true,
    });
    h.run((a) => a.flipActiveImageH());
    expect(h.current.uiState.cellTransforms[0]).toEqual({
      ...DEFAULT_CELL_TRANSFORM,
      flippedH: false,
    });
  });

  it('flipActiveImageV toggles vertical flip', () => {
    const h = createTestStore();
    h.run((a) => a.flipActiveImageV());
    expect(h.current.uiState.cellTransforms[0]).toEqual({
      ...DEFAULT_CELL_TRANSFORM,
      flippedV: true,
    });
    h.run((a) => a.flipActiveImageV());
    expect(h.current.uiState.cellTransforms[0]).toEqual({
      ...DEFAULT_CELL_TRANSFORM,
      flippedV: false,
    });
  });

  it('resetActiveImageView resets to default transform', () => {
    const h = createTestStore();
    h.run((a) => {
      // Neither reads state, so one batch is fine.
      a.rotateActiveImageCW();
      a.flipActiveImageH();
    });
    h.run((a) => a.resetActiveImageView());
    expect(h.current.uiState.cellTransforms[0]).toEqual(DEFAULT_CELL_TRANSFORM);
  });

  it('only affects the active cell', () => {
    const h = createTestStore();
    h.run((a) => a.assignImageToCell(1, imageId));
    h.run((a) => a.flipActiveImageH());

    // Switch to cell 1 in its own commit, then rotate: the action must read
    // the current active cell, not the one in force at creation.
    h.run((a) => a.setActiveCell(1));
    h.run((a) => a.rotateActiveImageCW());

    expect(h.current.uiState.cellTransforms[0]).toEqual({
      ...DEFAULT_CELL_TRANSFORM,
      flippedH: true,
    });
    expect(h.current.uiState.cellTransforms[1]).toEqual({
      ...DEFAULT_CELL_TRANSFORM,
      rotation: 90,
    });
  });
});

describe('setCellTransform / setActiveImageTransform (#256)', () => {
  afterEach(unmountAll);

  it('setCellTransform sets the given fields on the given cell and leaves the rest', () => {
    const h = renderAnnotator();
    h.run((a) => a.setActiveImageExposure(0.4));

    h.run((a) => {
      a.setCellTransform(0, { rotation: -90, flippedV: true });
      a.setCellTransform(1, { flippedH: true, contrast: 5 });
    });

    expect(h.current.uiState.cellTransforms[0]).toEqual({
      ...DEFAULT_CELL_TRANSFORM,
      rotation: 270,
      flippedV: true,
      exposure: 0.4,
    });
    expect(h.current.uiState.cellTransforms[1]).toEqual({
      ...DEFAULT_CELL_TRANSFORM,
      flippedH: true,
      contrast: 1,
    });
  });

  it('setCellTransform ignores non-finite values', () => {
    const h = renderAnnotator();
    h.run((a) => a.setCellTransform(0, { rotation: 180 }));
    h.run((a) =>
      a.setCellTransform(0, { rotation: Number.NaN, exposure: Number.POSITIVE_INFINITY }),
    );
    expect(h.current.uiState.cellTransforms[0]).toEqual({
      ...DEFAULT_CELL_TRANSFORM,
      rotation: 180,
    });
  });

  it('setActiveImageTransform targets the active cell', () => {
    const h = renderAnnotator();
    // One batch: the action reads the active cell from the store (#217).
    h.run((a) => {
      a.setGridDimensions(2, 1);
      a.setActiveCell(1);
      a.setActiveImageTransform({ rotation: 90, inverted: true });
    });
    expect(h.current.uiState.cellTransforms[0]).toBeUndefined();
    expect(h.current.uiState.cellTransforms[1]).toEqual({
      ...DEFAULT_CELL_TRANSFORM,
      rotation: 90,
      inverted: true,
    });
  });
});

/**
 * The provider's `getInitialCellTransform` prop: `assignImageToCell` (the
 * filmstrip's path too) and `resetActiveImageView` (the reset button's and the
 * shortcut's) both read it. The React counterpart of the same block in Solid's
 * `view-transform-actions.test.ts`; it also pins that the stable actions read
 * the latest prop through a ref rather than the one at mount.
 */
describe('AnnotatorProvider getInitialCellTransform (#256)', () => {
  afterEach(unmountAll);

  const IMG_A = createImageId('img-a');
  const IMG_B = createImageId('img-b');
  const stored: Partial<Record<ImageId, Partial<CellTransform>>> = {
    [IMG_A]: { rotation: 90, flippedH: true },
  };

  it('assignImageToCell starts the cell at the host transform', () => {
    const getter = vi.fn((id: ImageId) => stored[id]);
    const h = renderAnnotator({ getInitialCellTransform: getter });

    h.run((a) => a.assignImageToCell(0, IMG_A));

    expect(getter).toHaveBeenCalledWith(IMG_A);
    expect(h.current.uiState.cellTransforms[0]).toEqual({
      ...DEFAULT_CELL_TRANSFORM,
      rotation: 90,
      flippedH: true,
    });
  });

  it('assignImageToCell applies it in the same write: no subscriber sees the default', () => {
    const h = renderAnnotator({ getInitialCellTransform: (id) => stored[id] });
    const seen: { imageId: ImageId | undefined; rotation: number | undefined }[] = [];
    const unsubscribe = h.current.store.subscribe(() => {
      const { uiState } = h.current.store.getSnapshot();
      seen.push({
        imageId: uiState.gridAssignments[0],
        rotation: uiState.cellTransforms[0]?.rotation,
      });
    });

    h.run((a) => a.assignImageToCell(0, IMG_A));
    unsubscribe();

    expect(seen).toEqual([{ imageId: IMG_A, rotation: 90 }]);
  });

  it('an image the host returns undefined for starts at the default', () => {
    const h = renderAnnotator({ getInitialCellTransform: (id) => stored[id] });
    h.run((a) => a.assignImageToCell(0, IMG_B));
    expect(h.current.uiState.cellTransforms[0]).toEqual(DEFAULT_CELL_TRANSFORM);
  });

  it('resetActiveImageView returns to the host transform for the cell’s image', () => {
    const h = renderAnnotator({ getInitialCellTransform: (id) => stored[id] });
    h.run((a) => {
      a.assignImageToCell(0, IMG_A);
      a.rotateActiveImageCW();
      a.toggleActiveImageNegative();
      a.setActiveImageExposure(0.5);
    });

    h.run((a) => a.resetActiveImageView());

    expect(h.current.uiState.cellTransforms[0]).toEqual({
      ...DEFAULT_CELL_TRANSFORM,
      rotation: 90,
      flippedH: true,
    });
  });

  it('the reset shortcut returns to the host transform too', () => {
    const h = renderAnnotator({ getInitialCellTransform: (id) => stored[id] });
    h.run((a) => {
      a.assignImageToCell(0, IMG_A);
      a.flipActiveImageV();
    });

    act(() => {
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key: ')', bubbles: true }));
    });

    expect(h.current.uiState.cellTransforms[0]).toEqual({
      ...DEFAULT_CELL_TRANSFORM,
      rotation: 90,
      flippedH: true,
    });
  });

  it('reads the latest prop, so a later change takes effect without rebuilding the actions', () => {
    const h = renderAnnotator();
    h.run((a) => a.assignImageToCell(0, IMG_A));
    expect(h.current.uiState.cellTransforms[0]).toEqual(DEFAULT_CELL_TRANSFORM);
    const actionsBefore = h.current.actions;

    h.rerender({ getInitialCellTransform: () => ({ rotation: 180 }) });
    expect(h.current.actions).toBe(actionsBefore);
    h.run((a) => a.resetActiveImageView());

    expect(h.current.uiState.cellTransforms[0]).toEqual({
      ...DEFAULT_CELL_TRANSFORM,
      rotation: 180,
    });
  });

  it('without the prop, reset returns to the default', () => {
    const h = renderAnnotator();
    h.run((a) => {
      a.assignImageToCell(0, IMG_A);
      a.rotateActiveImageCW();
    });
    h.run((a) => a.resetActiveImageView());
    expect(h.current.uiState.cellTransforms[0]).toEqual(DEFAULT_CELL_TRANSFORM);
  });

  it('resetting an empty cell does not consult the host', () => {
    const getter = vi.fn((id: ImageId) => stored[id]);
    const h = renderAnnotator({ getInitialCellTransform: getter });
    h.run((a) => {
      a.rotateActiveImageCW();
      a.resetActiveImageView();
    });
    expect(getter).not.toHaveBeenCalled();
    expect(h.current.uiState.cellTransforms[0]).toEqual(DEFAULT_CELL_TRANSFORM);
  });

  it('a cell restored by a grid expand starts at the host transform, in the same write', () => {
    const h = renderAnnotator({ getInitialCellTransform: (id) => stored[id] });
    h.run((a) => {
      a.setGridDimensions(2, 1);
      a.assignImageToCell(1, IMG_A);
      a.setActiveCell(1);
      a.rotateActiveImageCW();
    });
    h.run((a) => a.setGridDimensions(1, 1));
    // A shrink keeps the assignment and drops the user's turn, as before.
    expect(h.current.uiState.gridAssignments[1]).toBe(IMG_A);
    expect(h.current.uiState.cellTransforms[1]).toBeUndefined();

    const seen: (number | undefined)[] = [];
    const unsubscribe = h.current.store.subscribe(() => {
      seen.push(h.current.store.getSnapshot().uiState.cellTransforms[1]?.rotation);
    });
    h.run((a) => a.setGridDimensions(2, 1));
    unsubscribe();

    expect(seen).toEqual([90]);
    expect(h.current.uiState.cellTransforms[1]).toEqual({
      ...DEFAULT_CELL_TRANSFORM,
      rotation: 90,
      flippedH: true,
    });
  });

  it('without the prop, a cell restored by a grid expand has no transform, as before', () => {
    const h = renderAnnotator();
    h.run((a) => {
      a.setGridDimensions(2, 1);
      a.assignImageToCell(1, IMG_A);
      a.setActiveCell(1);
      a.rotateActiveImageCW();
    });
    h.run((a) => a.setGridDimensions(1, 1));
    h.run((a) => a.setGridDimensions(2, 1));
    expect(h.current.uiState.gridAssignments[1]).toBe(IMG_A);
    expect(h.current.uiState.cellTransforms[1]).toBeUndefined();
  });
});

/**
 * React only: `createActions` is public here, and #256 widened what it reads
 * from `getUIState`. Solid's `createActions` takes the store itself, so its
 * signature did not change.
 */
describe('createActions with the pre-#256 getUIState shape', () => {
  it('still accepts a getter returning only activeCellIndex', () => {
    const dispatched: UIAction[] = [];
    const getter = vi.fn((): Partial<CellTransform> => ({ rotation: 90 }));
    const actions = createActions(
      () => undefined,
      (action) => dispatched.push(action),
      () => undefined,
      () => ({ contexts: [], activeContextId: null, displayedContextIds: [] }),
      () => ({ activeCellIndex: 2 }),
      () => ({ byImage: {}, changeCounter: 0 }),
      getter,
    );

    actions.resetActiveImageView();
    actions.setGridDimensions(3, 1);

    // No image to look up, so the reset goes to the default and the resize
    // restores nothing; the host is never asked.
    expect(getter).not.toHaveBeenCalled();
    expect(dispatched).toEqual([
      { type: 'RESET_VIEW', payload: { cellIndex: 2, transform: undefined } },
      {
        type: 'SET_GRID_DIMENSIONS',
        payload: { columns: 3, rows: 1, initialTransforms: undefined },
      },
    ]);
  });
});
