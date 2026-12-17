import { describe, expect, it } from 'vitest';
import type { AnnotationId, ToolType } from '@osdlabel/annotation';
import { createAnnotationContextId } from '@osdlabel/annotation-context';
import type {
  AnnotationState,
  CellTransform,
  ImageId,
  ViewerControlId,
} from '@osdlabel/viewer-api';
import {
  createImageId,
  DEFAULT_CELL_TRANSFORM,
  MAX_BRUSH_RADIUS,
  MIN_BRUSH_RADIUS,
} from '@osdlabel/viewer-api';
import {
  applyAnnotationAction,
  applyUIAction,
  isSameCellTransform,
  resolveInitialCellTransform,
} from '../../src/actions.js';
import { createInitialAnnotationState, createInitialUIState } from '../../src/initial-state.js';
import type { OsdAnnotation, OsdFields } from '../../src/types.js';

const RECTANGLE: ToolType = 'rectangle';
const TONE: ViewerControlId = 'tone';
const annId = (s: string): AnnotationId => s as AnnotationId;

describe('applyUIAction — tool / viewer-control mutual exclusivity', () => {
  it('SET_ACTIVE_VIEWER_CONTROL clears an active tool', () => {
    const state = createInitialUIState();
    applyUIAction(state, { type: 'SET_ACTIVE_TOOL', payload: RECTANGLE });
    expect(state.activeTool).toBe(RECTANGLE);

    applyUIAction(state, { type: 'SET_ACTIVE_VIEWER_CONTROL', payload: TONE });
    expect(state.activeViewerControl).toBe(TONE);
    expect(state.activeTool).toBeNull();
  });

  it('SET_ACTIVE_TOOL clears an active viewer control', () => {
    const state = createInitialUIState();
    applyUIAction(state, { type: 'SET_ACTIVE_VIEWER_CONTROL', payload: TONE });
    expect(state.activeViewerControl).toBe(TONE);

    applyUIAction(state, { type: 'SET_ACTIVE_TOOL', payload: RECTANGLE });
    expect(state.activeTool).toBe(RECTANGLE);
    expect(state.activeViewerControl).toBeNull();
  });

  it('clearing the tool to null leaves the viewer control untouched', () => {
    const state = createInitialUIState();
    applyUIAction(state, { type: 'SET_ACTIVE_VIEWER_CONTROL', payload: TONE });

    applyUIAction(state, { type: 'SET_ACTIVE_TOOL', payload: null });
    expect(state.activeTool).toBeNull();
    expect(state.activeViewerControl).toBe(TONE);
  });

  it('clearing the viewer control to null leaves the tool untouched', () => {
    const state = createInitialUIState();
    applyUIAction(state, { type: 'SET_ACTIVE_TOOL', payload: RECTANGLE });

    applyUIAction(state, { type: 'SET_ACTIVE_VIEWER_CONTROL', payload: null });
    expect(state.activeViewerControl).toBeNull();
    expect(state.activeTool).toBe(RECTANGLE);
  });

  it('selecting the select tool also clears the viewer control', () => {
    const state = createInitialUIState();
    applyUIAction(state, { type: 'SET_ACTIVE_VIEWER_CONTROL', payload: TONE });

    applyUIAction(state, { type: 'SET_ACTIVE_TOOL', payload: 'select' });
    expect(state.activeTool).toBe('select');
    expect(state.activeViewerControl).toBeNull();
  });
});

describe('applyUIAction — contrast', () => {
  it('INCREASE_CONTRAST steps by 0.1 and clamps at 1', () => {
    const state = createInitialUIState();
    applyUIAction(state, { type: 'INCREASE_CONTRAST', payload: { cellIndex: 0 } });
    expect(state.cellTransforms[0]?.contrast).toBe(0.1);

    applyUIAction(state, { type: 'SET_CONTRAST', payload: { cellIndex: 0, value: 0.95 } });
    applyUIAction(state, { type: 'INCREASE_CONTRAST', payload: { cellIndex: 0 } });
    expect(state.cellTransforms[0]?.contrast).toBe(1);
  });

  it('DECREASE_CONTRAST steps by 0.1 and clamps at -1', () => {
    const state = createInitialUIState();
    applyUIAction(state, { type: 'DECREASE_CONTRAST', payload: { cellIndex: 1 } });
    expect(state.cellTransforms[1]?.contrast).toBe(-0.1);

    applyUIAction(state, { type: 'SET_CONTRAST', payload: { cellIndex: 1, value: -0.95 } });
    applyUIAction(state, { type: 'DECREASE_CONTRAST', payload: { cellIndex: 1 } });
    expect(state.cellTransforms[1]?.contrast).toBe(-1);
  });

  it('SET_CONTRAST clamps to [-1, 1] and keeps the drag control resolution', () => {
    const state = createInitialUIState();
    applyUIAction(state, { type: 'SET_CONTRAST', payload: { cellIndex: 0, value: 0.025 } });
    expect(state.cellTransforms[0]?.contrast).toBe(0.025);

    applyUIAction(state, { type: 'SET_CONTRAST', payload: { cellIndex: 0, value: 2 } });
    expect(state.cellTransforms[0]?.contrast).toBe(1);

    applyUIAction(state, { type: 'SET_CONTRAST', payload: { cellIndex: 0, value: -2 } });
    expect(state.cellTransforms[0]?.contrast).toBe(-1);
  });

  it('contrast and exposure are independent, and RESET_VIEW clears both', () => {
    const state = createInitialUIState();
    applyUIAction(state, { type: 'SET_CONTRAST', payload: { cellIndex: 2, value: 0.4 } });
    applyUIAction(state, { type: 'SET_EXPOSURE', payload: { cellIndex: 2, value: -0.3 } });
    expect(state.cellTransforms[2]?.contrast).toBe(0.4);
    expect(state.cellTransforms[2]?.exposure).toBe(-0.3);

    applyUIAction(state, { type: 'RESET_VIEW', payload: { cellIndex: 2 } });
    expect(state.cellTransforms[2]?.contrast).toBe(0);
    expect(state.cellTransforms[2]?.exposure).toBe(0);
  });
});

describe('applyUIAction — ASSIGN_IMAGE_TO_CELL', () => {
  const IMG_A = createImageId('img-a');
  const IMG_B = createImageId('img-b');

  const assign = (state: ReturnType<typeof createInitialUIState>, imageId: typeof IMG_A) =>
    applyUIAction(state, { type: 'ASSIGN_IMAGE_TO_CELL', payload: { cellIndex: 0, imageId } });

  it('keeps the cell’s view when it is given the image it already shows (#212)', () => {
    // Pressing the active cell's own filmstrip thumbnail dispatches exactly
    // this. It used to reset the view with nothing visible changing.
    const state = createInitialUIState();
    assign(state, IMG_A);
    applyUIAction(state, { type: 'TOGGLE_NEGATIVE', payload: { cellIndex: 0 } });
    const before = state.cellTransforms[0];
    expect(before!.inverted).toBe(true);

    assign(state, IMG_A);

    expect(state.gridAssignments[0]).toBe(IMG_A);
    expect(state.cellTransforms[0]).toEqual(before);
  });

  it('still resets the view when the cell is given a different image', () => {
    const state = createInitialUIState();
    assign(state, IMG_A);
    applyUIAction(state, { type: 'TOGGLE_NEGATIVE', payload: { cellIndex: 0 } });

    assign(state, IMG_B);

    expect(state.gridAssignments[0]).toBe(IMG_B);
    expect(state.cellTransforms[0]).toEqual(DEFAULT_CELL_TRANSFORM);
  });
});

describe('applyUIAction — UNASSIGN_IMAGE_FROM_CELL', () => {
  const IMG_A = createImageId('img-a');
  const IMG_B = createImageId('img-b');

  it('returns the cell to the empty state, deleting the key rather than blanking it', () => {
    const state = createInitialUIState();
    applyUIAction(state, {
      type: 'ASSIGN_IMAGE_TO_CELL',
      payload: { cellIndex: 0, imageId: IMG_A },
    });
    expect(state.gridAssignments[0]).toBe(IMG_A);

    applyUIAction(state, { type: 'UNASSIGN_IMAGE_FROM_CELL', payload: { cellIndex: 0 } });

    expect(state.gridAssignments[0]).toBeUndefined();
    // Delete, not blank. No consumer enumerates this record today — every read
    // is by cell index — but it is public state on a `Record<number, ImageId>`,
    // and an absent cell is what we mean. A key left holding `undefined` would
    // make any future enumerating reader see a cell that is not there.
    expect(Object.keys(state.gridAssignments)).toHaveLength(0);
    expect(0 in state.gridAssignments).toBe(false);
  });

  it('drops the cell transform, mirroring the reset ASSIGN_IMAGE_TO_CELL performs', () => {
    const state = createInitialUIState();
    applyUIAction(state, {
      type: 'ASSIGN_IMAGE_TO_CELL',
      payload: { cellIndex: 0, imageId: IMG_A },
    });
    applyUIAction(state, { type: 'TOGGLE_NEGATIVE', payload: { cellIndex: 0 } });
    expect(state.cellTransforms[0]!.inverted).toBe(true);

    applyUIAction(state, { type: 'UNASSIGN_IMAGE_FROM_CELL', payload: { cellIndex: 0 } });

    expect(state.cellTransforms[0]).toBeUndefined();
  });

  it('leaves other cells untouched', () => {
    const state = createInitialUIState();
    applyUIAction(state, {
      type: 'ASSIGN_IMAGE_TO_CELL',
      payload: { cellIndex: 0, imageId: IMG_A },
    });
    applyUIAction(state, {
      type: 'ASSIGN_IMAGE_TO_CELL',
      payload: { cellIndex: 1, imageId: IMG_B },
    });

    applyUIAction(state, { type: 'UNASSIGN_IMAGE_FROM_CELL', payload: { cellIndex: 0 } });

    expect(state.gridAssignments[0]).toBeUndefined();
    expect(state.gridAssignments[1]).toBe(IMG_B);
    expect(state.cellTransforms[1]).toBeDefined();
  });

  it('is a no-op on a cell that is already empty', () => {
    const state = createInitialUIState();

    expect(() =>
      applyUIAction(state, { type: 'UNASSIGN_IMAGE_FROM_CELL', payload: { cellIndex: 3 } }),
    ).not.toThrow();

    expect(state.gridAssignments[3]).toBeUndefined();
  });

  it('leaves selectedAnnotationId alone, since another cell may still show that image', () => {
    const state = createInitialUIState();
    const selected = annId('ann-1');
    applyUIAction(state, {
      type: 'ASSIGN_IMAGE_TO_CELL',
      payload: { cellIndex: 0, imageId: IMG_A },
    });
    applyUIAction(state, { type: 'SET_SELECTED_ANNOTATION', payload: selected });

    applyUIAction(state, { type: 'UNASSIGN_IMAGE_FROM_CELL', payload: { cellIndex: 0 } });

    expect(state.selectedAnnotationId).toBe(selected);
  });

  it('round-trips: a re-assigned cell is indistinguishable from a freshly assigned one', () => {
    const state = createInitialUIState();
    applyUIAction(state, {
      type: 'ASSIGN_IMAGE_TO_CELL',
      payload: { cellIndex: 0, imageId: IMG_A },
    });
    applyUIAction(state, { type: 'UNASSIGN_IMAGE_FROM_CELL', payload: { cellIndex: 0 } });
    applyUIAction(state, {
      type: 'ASSIGN_IMAGE_TO_CELL',
      payload: { cellIndex: 0, imageId: IMG_A },
    });

    expect(state.gridAssignments[0]).toBe(IMG_A);
    expect(state.cellTransforms[0]).toEqual(DEFAULT_CELL_TRANSFORM);
  });
});

describe('applyUIAction — SET_GRID_DIMENSIONS keeps the active cell in range', () => {
  it('clamps activeCellIndex to the last cell when the grid shrinks past it', () => {
    const state = createInitialUIState();
    applyUIAction(state, { type: 'SET_GRID_DIMENSIONS', payload: { columns: 3, rows: 3 } });
    applyUIAction(state, { type: 'SET_ACTIVE_CELL', payload: 8 });

    applyUIAction(state, { type: 'SET_GRID_DIMENSIONS', payload: { columns: 2, rows: 2 } });

    // 3 rather than 0: shrinking from 3x3 to 2x2 distinguishes "clamp to the
    // last cell" from "reset to the first", which a 2x1 -> 1x1 shrink cannot.
    // This reducer is the only clamp, so without it a shrink from any caller
    // leaves the active cell offscreen — and every action keyed on it then
    // edits invisible state.
    expect(state.activeCellIndex).toBe(3);
  });

  it('floors the grid at one cell, so the active cell always has one to address', () => {
    const state = createInitialUIState();

    // `setGridDimensions` is public and takes raw numbers. A zero-cell grid
    // would make `maxIndex` -1, and then every clamp lands on cell 0 — a cell
    // that does not exist — which quietly re-breaks the invariant the rest of
    // this file relies on.
    applyUIAction(state, { type: 'SET_GRID_DIMENSIONS', payload: { columns: 0, rows: 0 } });
    expect(state.gridColumns).toBe(1);
    expect(state.gridRows).toBe(1);
    expect(state.activeCellIndex).toBe(0);
  });

  it('floors a negative or fractional dimension too', () => {
    const state = createInitialUIState();

    applyUIAction(state, { type: 'SET_GRID_DIMENSIONS', payload: { columns: -3, rows: 2.7 } });

    expect(state.gridColumns).toBe(1);
    expect(state.gridRows).toBe(2);
  });

  it('leaves activeCellIndex alone when it still fits', () => {
    const state = createInitialUIState();
    applyUIAction(state, { type: 'SET_GRID_DIMENSIONS', payload: { columns: 2, rows: 2 } });
    applyUIAction(state, { type: 'SET_ACTIVE_CELL', payload: 2 });

    applyUIAction(state, { type: 'SET_GRID_DIMENSIONS', payload: { columns: 2, rows: 2 } });

    expect(state.activeCellIndex).toBe(2);
  });

  it('keeps assignments for pruned cells so a shrink/expand round trip restores them', () => {
    const state = createInitialUIState();
    const img = createImageId('img-pruned');
    applyUIAction(state, { type: 'SET_GRID_DIMENSIONS', payload: { columns: 2, rows: 1 } });
    applyUIAction(state, { type: 'ASSIGN_IMAGE_TO_CELL', payload: { cellIndex: 1, imageId: img } });

    applyUIAction(state, { type: 'SET_GRID_DIMENSIONS', payload: { columns: 1, rows: 1 } });
    expect(state.gridAssignments[1]).toBe(img);

    applyUIAction(state, { type: 'SET_GRID_DIMENSIONS', payload: { columns: 2, rows: 1 } });
    expect(state.gridAssignments[1]).toBe(img);
  });
});

describe('applyUIAction — SET_ACTIVE_CELL keeps the active cell inside the grid', () => {
  it('activates a cell the grid renders', () => {
    const state = createInitialUIState();
    applyUIAction(state, { type: 'SET_GRID_DIMENSIONS', payload: { columns: 2, rows: 2 } });

    applyUIAction(state, { type: 'SET_ACTIVE_CELL', payload: 3 });

    expect(state.activeCellIndex).toBe(3);
  });

  it('clamps a cell past the end of the grid', () => {
    const state = createInitialUIState();
    applyUIAction(state, { type: 'SET_GRID_DIMENSIONS', payload: { columns: 2, rows: 1 } });

    applyUIAction(state, { type: 'SET_ACTIVE_CELL', payload: 8 });

    // The invariant everything downstream relies on: the active cell always
    // addresses a cell on screen, so reads keyed on it never reach state the
    // user cannot see, and need no scoping of their own.
    expect(state.activeCellIndex).toBe(1);
  });

  it('clamps a negative cell index', () => {
    const state = createInitialUIState();
    applyUIAction(state, { type: 'SET_GRID_DIMENSIONS', payload: { columns: 2, rows: 2 } });

    applyUIAction(state, { type: 'SET_ACTIVE_CELL', payload: -3 });

    expect(state.activeCellIndex).toBe(0);
  });

  it('counts rows as well as columns', () => {
    const state = createInitialUIState();
    applyUIAction(state, { type: 'SET_GRID_DIMENSIONS', payload: { columns: 2, rows: 2 } });

    // Cell 3 exists on a 2x2; a clamp that only looked at columns would reject
    // every cell below the first row.
    applyUIAction(state, { type: 'SET_ACTIVE_CELL', payload: 3 });
    expect(state.activeCellIndex).toBe(3);
  });

  it('lands on a cell that exists even when the grid was asked for zero cells', () => {
    const state = createInitialUIState();
    applyUIAction(state, { type: 'SET_GRID_DIMENSIONS', payload: { columns: 0, rows: 0 } });

    applyUIAction(state, { type: 'SET_ACTIVE_CELL', payload: 4 });

    // Cell 0 is a real cell here only because SET_GRID_DIMENSIONS floored the
    // grid to 1x1. Without that floor this assertion would pass while naming a
    // cell nobody renders — which is exactly how the invariant leaked before.
    expect(state.gridColumns * state.gridRows).toBeGreaterThan(0);
    expect(state.activeCellIndex).toBe(0);
  });

  it('holds the invariant whichever order a host sizes and selects in', () => {
    // The ordering rule this imposes on hosts: size the grid first, or the
    // index is clamped to what currently exists. Both reducers clamp, so
    // neither sequence can leave the active cell outside the grid.
    const sizeThenSelect = createInitialUIState();
    applyUIAction(sizeThenSelect, {
      type: 'SET_GRID_DIMENSIONS',
      payload: { columns: 2, rows: 2 },
    });
    applyUIAction(sizeThenSelect, { type: 'SET_ACTIVE_CELL', payload: 3 });
    expect(sizeThenSelect.activeCellIndex).toBe(3);

    const selectThenSize = createInitialUIState();
    applyUIAction(selectThenSize, { type: 'SET_ACTIVE_CELL', payload: 3 });
    applyUIAction(selectThenSize, {
      type: 'SET_GRID_DIMENSIONS',
      payload: { columns: 2, rows: 2 },
    });
    // Clamped on the way in by the 1x1 grid that existed at the time, so the
    // saved index is not recovered — hence the ordering rule.
    expect(selectThenSize.activeCellIndex).toBe(0);
  });
});

describe('applyUIAction — the active cell is a whole, finite, in-grid index', () => {
  it('truncates a fractional cell index', () => {
    const state = createInitialUIState();
    applyUIAction(state, { type: 'SET_GRID_DIMENSIONS', payload: { columns: 2, rows: 2 } });

    applyUIAction(state, { type: 'SET_ACTIVE_CELL', payload: 1.5 });

    // A clamp alone would leave 1.5 untouched — it is inside the grid by every
    // comparison, yet `gridAssignments[1.5]` and `cellTransforms[1.5]` are both
    // permanently `undefined`, so the active cell would show no image and offer
    // no clear affordance. Whole numbers are what the records are keyed by.
    expect(state.activeCellIndex).toBe(1);
  });

  it('maps a NaN cell index to the first cell', () => {
    const state = createInitialUIState();
    applyUIAction(state, { type: 'SET_GRID_DIMENSIONS', payload: { columns: 2, rows: 2 } });
    applyUIAction(state, { type: 'SET_ACTIVE_CELL', payload: 3 });

    applyUIAction(state, { type: 'SET_ACTIVE_CELL', payload: NaN });

    // NaN is the one value the clamp cannot reject: every Math.min/Math.max
    // involving it yields NaN, so it would sail through and poison every
    // reader keyed on the active cell.
    expect(state.activeCellIndex).toBe(0);
  });

  it('clamps an infinite cell index like any other out-of-range one', () => {
    const state = createInitialUIState();
    applyUIAction(state, { type: 'SET_GRID_DIMENSIONS', payload: { columns: 2, rows: 1 } });

    applyUIAction(state, { type: 'SET_ACTIVE_CELL', payload: Infinity });
    expect(state.activeCellIndex).toBe(1);

    applyUIAction(state, { type: 'SET_ACTIVE_CELL', payload: -Infinity });
    expect(state.activeCellIndex).toBe(0);
  });

  it('floors a NaN grid dimension rather than propagating it', () => {
    const state = createInitialUIState();

    applyUIAction(state, { type: 'SET_GRID_DIMENSIONS', payload: { columns: NaN, rows: 2 } });

    // `Math.max(1, NaN)` is NaN, so a bare floor would leave the grid — and
    // then `maxIndex`, and then every clamp derived from it — NaN.
    expect(state.gridColumns).toBe(1);
    expect(state.gridRows).toBe(2);
    expect(state.activeCellIndex).toBe(0);
  });

  it('floors an infinite grid dimension to a grid that can be rendered', () => {
    const state = createInitialUIState();

    applyUIAction(state, { type: 'SET_GRID_DIMENSIONS', payload: { columns: Infinity, rows: 1 } });

    expect(state.gridColumns).toBe(1);
    expect(Number.isFinite(state.gridColumns * state.gridRows)).toBe(true);
  });

  it('holds the invariant for every value the public API accepts', () => {
    // The whole point of the invariant: whatever a host passes, what comes out
    // addresses a cell the grid renders.
    const payloads = [0, 3, -3, 1.5, -0.5, NaN, Infinity, -Infinity, 1e21];
    for (const payload of payloads) {
      const state = createInitialUIState();
      applyUIAction(state, { type: 'SET_GRID_DIMENSIONS', payload: { columns: 2, rows: 2 } });
      applyUIAction(state, { type: 'SET_ACTIVE_CELL', payload });

      const cellCount = state.gridColumns * state.gridRows;
      expect(Number.isInteger(state.activeCellIndex)).toBe(true);
      expect(state.activeCellIndex).toBeGreaterThanOrEqual(0);
      expect(state.activeCellIndex).toBeLessThan(cellCount);
    }
  });
});

describe('applyUIAction — an invalid cell index never touches a real cell', () => {
  const IMG = createImageId('img-norm');
  const SEEDED = createImageId('img-seeded');

  /** A 2x2 grid with cell 0 showing `SEEDED` under a non-default transform. */
  const seeded = () => {
    const state = createInitialUIState();
    applyUIAction(state, { type: 'SET_GRID_DIMENSIONS', payload: { columns: 2, rows: 2 } });
    applyUIAction(state, {
      type: 'ASSIGN_IMAGE_TO_CELL',
      payload: { cellIndex: 0, imageId: SEEDED },
    });
    applyUIAction(state, { type: 'TOGGLE_NEGATIVE', payload: { cellIndex: 0 } });
    return state;
  };

  /** Cell 0 is exactly as `seeded` left it. */
  const expectCellZeroUntouched = (state: ReturnType<typeof seeded>) => {
    expect(state.gridAssignments[0]).toBe(SEEDED);
    expect(state.cellTransforms[0]!.inverted).toBe(true);
  };

  // Cell 0 is the one cell every grid always renders, so it is exactly where a
  // "fall back to the first cell" rule would do damage. A caller bug that
  // passes a bad index must be a no-op, not a write to whatever the user is
  // looking at.

  for (const bad of [-1, -0.5, NaN, Infinity, -Infinity]) {
    it(`UNASSIGN_IMAGE_FROM_CELL(${String(bad)}) leaves cell 0 alone`, () => {
      const state = seeded();

      applyUIAction(state, { type: 'UNASSIGN_IMAGE_FROM_CELL', payload: { cellIndex: bad } });

      expectCellZeroUntouched(state);
    });

    it(`ASSIGN_IMAGE_TO_CELL(${String(bad)}) leaves cell 0 alone and writes nothing`, () => {
      const state = seeded();

      applyUIAction(state, {
        type: 'ASSIGN_IMAGE_TO_CELL',
        payload: { cellIndex: bad, imageId: IMG },
      });

      expectCellZeroUntouched(state);
      expect(Object.keys(state.gridAssignments)).toEqual(['0']);
      expect(Object.keys(state.cellTransforms)).toEqual(['0']);
    });
  }

  it('truncates a fractional index on ASSIGN_IMAGE_TO_CELL', () => {
    const state = createInitialUIState();
    applyUIAction(state, { type: 'SET_GRID_DIMENSIONS', payload: { columns: 2, rows: 2 } });

    applyUIAction(state, {
      type: 'ASSIGN_IMAGE_TO_CELL',
      payload: { cellIndex: 1.5, imageId: IMG },
    });

    // Cell 1, not a `"1.5"` key that `GridView` never reads.
    expect(state.gridAssignments[1]).toBe(IMG);
    expect(Object.keys(state.gridAssignments)).toEqual(['1']);
    expect(state.cellTransforms[1]).toBeDefined();
  });

  it('truncates a fractional index on UNASSIGN_IMAGE_FROM_CELL', () => {
    const state = createInitialUIState();
    applyUIAction(state, { type: 'SET_GRID_DIMENSIONS', payload: { columns: 2, rows: 2 } });
    applyUIAction(state, { type: 'ASSIGN_IMAGE_TO_CELL', payload: { cellIndex: 1, imageId: IMG } });

    applyUIAction(state, { type: 'UNASSIGN_IMAGE_FROM_CELL', payload: { cellIndex: 1.5 } });

    // Without the truncation this deletes a key that was never written, and
    // cell 1 keeps its image while the caller believes it cleared it.
    expect(state.gridAssignments[1]).toBeUndefined();
    expect(state.cellTransforms[1]).toBeUndefined();
  });

  it('keeps an out-of-grid assignment, which is deliberate, not an oversight', () => {
    // Rejecting invalid indices is not screening against the grid.
    // `SET_GRID_DIMENSIONS` retains the assignments of pruned cells so a
    // shrink/expand round trip restores them, which makes an index outside the
    // current grid meaningful here. Only the *active* cell is clamped.
    const state = createInitialUIState();

    applyUIAction(state, { type: 'ASSIGN_IMAGE_TO_CELL', payload: { cellIndex: 3, imageId: IMG } });
    expect(state.gridAssignments[3]).toBe(IMG);

    applyUIAction(state, { type: 'SET_GRID_DIMENSIONS', payload: { columns: 2, rows: 2 } });
    expect(state.gridAssignments[3]).toBe(IMG);
  });
});

describe('applyUIAction — brush state', () => {
  it('starts at the default radius, painting rather than erasing', () => {
    // Fixed literals, not the constants under test: deriving the expectation
    // from the implementation makes the assertion pass for any value.
    const state = createInitialUIState();
    expect(state.brushRadius).toBe(12);
    expect(state.brushErasing).toBe(false);
  });

  it('SET_BRUSH_RADIUS stores a rounded value', () => {
    const state = createInitialUIState();
    applyUIAction(state, { type: 'SET_BRUSH_RADIUS', payload: 7.6 });
    expect(state.brushRadius).toBe(8);
  });

  it('SET_BRUSH_RADIUS clamps to the supported range', () => {
    const state = createInitialUIState();
    applyUIAction(state, { type: 'SET_BRUSH_RADIUS', payload: 100_000 });
    expect(state.brushRadius).toBe(MAX_BRUSH_RADIUS);
    applyUIAction(state, { type: 'SET_BRUSH_RADIUS', payload: -5 });
    expect(state.brushRadius).toBe(MIN_BRUSH_RADIUS);
  });

  it('SET_BRUSH_RADIUS ignores a non-finite value rather than storing it', () => {
    // NaN survives both Math.round and the min/max pair, and a stored NaN is
    // unrecoverable from the keyboard — the resize keys step from the current
    // value. A host binding a text field (`Number(input.value)`) hits this.
    const state = createInitialUIState();
    applyUIAction(state, { type: 'SET_BRUSH_RADIUS', payload: 9 });
    applyUIAction(state, { type: 'SET_BRUSH_RADIUS', payload: Number.NaN });
    expect(state.brushRadius).toBe(9);
  });

  it('SET_BRUSH_ERASING stores what it is given, both ways', () => {
    const state = createInitialUIState();
    applyUIAction(state, { type: 'SET_BRUSH_ERASING', payload: true });
    expect(state.brushErasing).toBe(true);
    applyUIAction(state, { type: 'SET_BRUSH_ERASING', payload: false });
    expect(state.brushErasing).toBe(false);
  });

  it('the brush is a tool like any other for mutual exclusivity', () => {
    const state = createInitialUIState();
    applyUIAction(state, { type: 'SET_ACTIVE_VIEWER_CONTROL', payload: TONE });
    applyUIAction(state, { type: 'SET_ACTIVE_TOOL', payload: 'segmentationBrush' });
    expect(state.activeTool).toBe('segmentationBrush');
    expect(state.activeViewerControl).toBeNull();
  });
});

describe('applyAnnotationAction — UPDATE_ANNOTATIONS', () => {
  const IMAGE: ImageId = createImageId('img-batch');
  const STAMP = '2026-01-01T00:00:00.000Z';

  function square(id: string, x: number): OsdAnnotation {
    return {
      id: annId(id),
      imageId: IMAGE,
      contextId: createAnnotationContextId('ctx'),
      toolType: 'rectangle',
      geometry: { type: 'rectangle', origin: { x, y: 0 }, width: 10, height: 10, rotation: 0 },
      rawAnnotationData: { format: 'fabric', fabricVersion: 'test', data: { left: x } },
      createdAt: STAMP,
      updatedAt: STAMP,
    };
  }

  function stateOf(...annotations: OsdAnnotation[]): AnnotationState<OsdFields> {
    const state = createInitialAnnotationState();
    state.byImage[IMAGE] = Object.fromEntries(annotations.map((a) => [a.id, a]));
    return state;
  }

  const moved = (x: number) =>
    ({
      geometry: { type: 'rectangle', origin: { x, y: 5 }, width: 10, height: 10, rotation: 0 },
      rawAnnotationData: { format: 'fabric', fabricVersion: 'test', data: { left: x } },
    }) as const;

  it('patches every listed annotation as one change, with one timestamp', () => {
    const state = stateOf(square('a', 0), square('b', 20), square('c', 40));
    const before = state.changeCounter;

    applyAnnotationAction(state, {
      type: 'UPDATE_ANNOTATIONS',
      payload: {
        imageId: IMAGE,
        updates: [
          { id: annId('a'), patch: moved(100) },
          { id: annId('c'), patch: moved(140) },
        ],
      },
    });

    const bucket = state.byImage[IMAGE];
    expect(bucket).toBeDefined();
    expect(bucket![annId('a')]!.geometry).toEqual(moved(100).geometry);
    expect(bucket![annId('a')]!.rawAnnotationData).toEqual(moved(100).rawAnnotationData);
    expect(bucket![annId('c')]!.geometry).toEqual(moved(140).geometry);
    // Untouched: not listed.
    expect(bucket![annId('b')]).toEqual(square('b', 20));
    // One edit of several annotations is one change, as the host sees it.
    expect(state.changeCounter).toBe(before + 1);
    const stamp = bucket![annId('a')]!.updatedAt;
    expect(stamp).not.toBe(STAMP);
    expect(bucket![annId('c')]!.updatedAt).toBe(stamp);
    // The fields a patch may not change are kept.
    expect(bucket![annId('a')]!.createdAt).toBe(STAMP);
    expect(bucket![annId('a')]!.id).toBe(annId('a'));
  });

  it('skips an id the image does not hold, and is no change when it holds none', () => {
    const state = stateOf(square('a', 0));
    const before = state.changeCounter;

    applyAnnotationAction(state, {
      type: 'UPDATE_ANNOTATIONS',
      payload: {
        imageId: IMAGE,
        updates: [
          { id: annId('gone'), patch: moved(1) },
          { id: annId('a'), patch: moved(2) },
        ],
      },
    });
    expect(state.byImage[IMAGE]![annId('a')]!.geometry).toEqual(moved(2).geometry);
    expect(state.byImage[IMAGE]![annId('gone')]).toBeUndefined();
    expect(state.changeCounter).toBe(before + 1);

    applyAnnotationAction(state, {
      type: 'UPDATE_ANNOTATIONS',
      payload: { imageId: IMAGE, updates: [{ id: annId('gone'), patch: moved(3) }] },
    });
    applyAnnotationAction(state, {
      type: 'UPDATE_ANNOTATIONS',
      payload: {
        imageId: createImageId('no-such-image'),
        updates: [{ id: annId('a'), patch: moved(4) }],
      },
    });
    applyAnnotationAction(state, {
      type: 'UPDATE_ANNOTATIONS',
      payload: { imageId: IMAGE, updates: [] },
    });
    expect(state.changeCounter).toBe(before + 1);
    expect(state.byImage[IMAGE]![annId('a')]!.geometry).toEqual(moved(2).geometry);
    expect(state.byImage[IMAGE]![annId('gone')]).toBeUndefined();
  });
});

describe('applyUIAction — SET_CELL_TRANSFORM (#256)', () => {
  const set = (
    state: ReturnType<typeof createInitialUIState>,
    transform: Partial<CellTransform>,
    cellIndex = 0,
  ) => applyUIAction(state, { type: 'SET_CELL_TRANSFORM', payload: { cellIndex, transform } });

  it('sets every field it is given, in one action', () => {
    const state = createInitialUIState();
    const transform: CellTransform = {
      rotation: 270,
      flippedH: true,
      flippedV: true,
      exposure: 0.25,
      contrast: -0.5,
      inverted: true,
    };
    set(state, transform);
    expect(state.cellTransforms[0]).toEqual(transform);
  });

  it('leaves the fields it is not given untouched', () => {
    const state = createInitialUIState();
    applyUIAction(state, { type: 'TOGGLE_NEGATIVE', payload: { cellIndex: 0 } });
    applyUIAction(state, { type: 'SET_EXPOSURE', payload: { cellIndex: 0, value: 0.4 } });
    applyUIAction(state, { type: 'SET_CONTRAST', payload: { cellIndex: 0, value: -0.3 } });

    set(state, { rotation: 90, flippedV: true });

    expect(state.cellTransforms[0]).toEqual({
      rotation: 90,
      flippedH: false,
      flippedV: true,
      exposure: 0.4,
      contrast: -0.3,
      inverted: true,
    });
  });

  it('starts from the default when the cell has no transform yet', () => {
    const state = createInitialUIState();
    set(state, { flippedH: true }, 3);
    expect(state.cellTransforms[3]).toEqual({ ...DEFAULT_CELL_TRANSFORM, flippedH: true });
  });

  it('touches no other cell', () => {
    const state = createInitialUIState();
    set(state, { rotation: 180 }, 1);
    expect(state.cellTransforms[0]).toBeUndefined();
    expect(state.cellTransforms[1]!.rotation).toBe(180);
  });

  it.each([
    [0, 0],
    [90, 90],
    [360, 0],
    [450, 90],
    [-90, 270],
    [-450, 270],
    [100, 90],
    [135, 180],
    [-10, 0],
    [719, 0],
    // Ties round up, towards +Infinity, as Math.round does.
    [45, 90],
    [-45, 0],
    [225, 270],
    [-135, 270],
  ])('normalizes rotation %d to %d', (input, expected) => {
    const state = createInitialUIState();
    set(state, { rotation: input });
    expect(state.cellTransforms[0]!.rotation).toBe(expected);
    expect(Object.is(state.cellTransforms[0]!.rotation, -0)).toBe(false);
  });

  it.each([
    ['exposure', 2, 1],
    ['exposure', -7, -1],
    ['exposure', 0.1 + 0.2, 0.3],
    ['contrast', 1.5, 1],
    ['contrast', -1.5, -1],
    ['contrast', 0.12345, 0.123],
  ] as const)('clamps %s %d to %d, as SET_EXPOSURE / SET_CONTRAST do', (field, input, expected) => {
    const state = createInitialUIState();
    set(state, { [field]: input });
    expect(state.cellTransforms[0]![field]).toBe(expected);
  });

  it.each(['exposure', 'contrast'] as const)(
    'stores a %s that rounds to zero from below as 0, not -0',
    (field) => {
      const state = createInitialUIState();
      set(state, { [field]: -0.0001 });
      expect(Object.is(state.cellTransforms[0]![field], 0)).toBe(true);
      set(state, { [field]: -0 });
      expect(Object.is(state.cellTransforms[0]![field], 0)).toBe(true);
    },
  );

  it.each([Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY])(
    'ignores a non-finite value (%d) and keeps the field',
    (bad) => {
      const state = createInitialUIState();
      set(state, { rotation: 90, exposure: 0.5, contrast: 0.5 });
      set(state, { rotation: bad, exposure: bad, contrast: bad, flippedH: true });
      expect(state.cellTransforms[0]).toEqual({
        ...DEFAULT_CELL_TRANSFORM,
        rotation: 90,
        exposure: 0.5,
        contrast: 0.5,
        flippedH: true,
      });
    },
  );

  it('ignores a flag that is not a boolean', () => {
    const state = createInitialUIState();
    set(state, { flippedH: true });
    // An untyped caller can pass anything; the payload is public.
    set(state, { flippedH: 'no' } as unknown as Partial<CellTransform>);
    expect(state.cellTransforms[0]!.flippedH).toBe(true);
  });

  it('stores flip flags exactly as given, without canonicalizing', () => {
    const state = createInitialUIState();
    set(state, { rotation: 0, flippedH: true, flippedV: true });
    expect(state.cellTransforms[0]).toMatchObject({ rotation: 0, flippedH: true, flippedV: true });
    set(state, { rotation: 0, flippedH: false, flippedV: true });
    expect(state.cellTransforms[0]).toMatchObject({ rotation: 0, flippedH: false, flippedV: true });
  });

  it.each([-1, Number.NaN, Number.POSITIVE_INFINITY])(
    'ignores a cell index that names no cell (%d)',
    (bad) => {
      const state = createInitialUIState();
      set(state, { rotation: 90 }, bad);
      expect(state.cellTransforms).toEqual({});
    },
  );

  it('truncates a fractional cell index', () => {
    const state = createInitialUIState();
    set(state, { rotation: 90 }, 1.7);
    expect(state.cellTransforms[1]!.rotation).toBe(90);
  });
});

describe('applyUIAction — ASSIGN_IMAGE_TO_CELL with a transform (#256)', () => {
  const IMG_A = createImageId('img-a');
  const IMG_B = createImageId('img-b');

  it('starts the cell at the given transform, merged over the default', () => {
    const state = createInitialUIState();
    applyUIAction(state, {
      type: 'ASSIGN_IMAGE_TO_CELL',
      payload: { cellIndex: 0, imageId: IMG_A, transform: { rotation: 90, flippedH: true } },
    });
    expect(state.gridAssignments[0]).toBe(IMG_A);
    expect(state.cellTransforms[0]).toEqual({
      ...DEFAULT_CELL_TRANSFORM,
      rotation: 90,
      flippedH: true,
    });
  });

  it('replaces, rather than merges over, the previous image’s transform', () => {
    const state = createInitialUIState();
    applyUIAction(state, {
      type: 'ASSIGN_IMAGE_TO_CELL',
      payload: { cellIndex: 0, imageId: IMG_A },
    });
    applyUIAction(state, { type: 'TOGGLE_NEGATIVE', payload: { cellIndex: 0 } });
    applyUIAction(state, { type: 'FLIP_V', payload: { cellIndex: 0 } });

    applyUIAction(state, {
      type: 'ASSIGN_IMAGE_TO_CELL',
      payload: { cellIndex: 0, imageId: IMG_B, transform: { rotation: 180 } },
    });

    expect(state.cellTransforms[0]).toEqual({ ...DEFAULT_CELL_TRANSFORM, rotation: 180 });
  });

  it('normalizes the transform as SET_CELL_TRANSFORM does', () => {
    const state = createInitialUIState();
    applyUIAction(state, {
      type: 'ASSIGN_IMAGE_TO_CELL',
      payload: {
        cellIndex: 0,
        imageId: IMG_A,
        transform: { rotation: -90, exposure: 3, contrast: Number.NaN },
      },
    });
    expect(state.cellTransforms[0]).toEqual({
      ...DEFAULT_CELL_TRANSFORM,
      rotation: 270,
      exposure: 1,
    });
  });

  it('is ignored when the cell already shows the image (#212)', () => {
    const state = createInitialUIState();
    applyUIAction(state, {
      type: 'ASSIGN_IMAGE_TO_CELL',
      payload: { cellIndex: 0, imageId: IMG_A },
    });
    applyUIAction(state, {
      type: 'ASSIGN_IMAGE_TO_CELL',
      payload: { cellIndex: 0, imageId: IMG_A, transform: { rotation: 90 } },
    });
    expect(state.cellTransforms[0]).toEqual(DEFAULT_CELL_TRANSFORM);
  });

  it('an undefined transform starts at the default', () => {
    const state = createInitialUIState();
    applyUIAction(state, {
      type: 'ASSIGN_IMAGE_TO_CELL',
      payload: { cellIndex: 0, imageId: IMG_A, transform: undefined },
    });
    expect(state.cellTransforms[0]).toEqual(DEFAULT_CELL_TRANSFORM);
    expect(state.cellTransforms[0]).not.toBe(DEFAULT_CELL_TRANSFORM);
  });
});

describe('applyUIAction — RESET_VIEW with a transform (#256)', () => {
  it('returns the cell to the given transform, merged over the default', () => {
    const state = createInitialUIState();
    applyUIAction(state, { type: 'ROTATE_CW', payload: { cellIndex: 0 } });
    applyUIAction(state, { type: 'TOGGLE_NEGATIVE', payload: { cellIndex: 0 } });
    applyUIAction(state, { type: 'SET_EXPOSURE', payload: { cellIndex: 0, value: 0.5 } });

    applyUIAction(state, {
      type: 'RESET_VIEW',
      payload: { cellIndex: 0, transform: { rotation: 270, flippedV: true } },
    });

    expect(state.cellTransforms[0]).toEqual({
      ...DEFAULT_CELL_TRANSFORM,
      rotation: 270,
      flippedV: true,
    });
  });

  it('normalizes the transform', () => {
    const state = createInitialUIState();
    applyUIAction(state, {
      type: 'RESET_VIEW',
      payload: { cellIndex: 0, transform: { rotation: 630, contrast: -9 } },
    });
    expect(state.cellTransforms[0]).toEqual({
      ...DEFAULT_CELL_TRANSFORM,
      rotation: 270,
      contrast: -1,
    });
  });

  it('without a transform returns to the default, as before', () => {
    const state = createInitialUIState();
    applyUIAction(state, { type: 'FLIP_H', payload: { cellIndex: 0 } });
    applyUIAction(state, { type: 'RESET_VIEW', payload: { cellIndex: 0, transform: undefined } });
    expect(state.cellTransforms[0]).toEqual(DEFAULT_CELL_TRANSFORM);
  });

  it.each([-1, Number.NaN, Number.POSITIVE_INFINITY])(
    'ignores a cell index that names no cell (%d)',
    (bad) => {
      const state = createInitialUIState();
      applyUIAction(state, { type: 'RESET_VIEW', payload: { cellIndex: bad } });
      expect(state.cellTransforms).toEqual({});
    },
  );

  it('truncates a fractional cell index', () => {
    const state = createInitialUIState();
    applyUIAction(state, { type: 'FLIP_H', payload: { cellIndex: 1 } });
    applyUIAction(state, { type: 'RESET_VIEW', payload: { cellIndex: 1.5 } });
    expect(Object.keys(state.cellTransforms)).toEqual(['1']);
    expect(state.cellTransforms[1]).toEqual(DEFAULT_CELL_TRANSFORM);
  });
});

describe('applyUIAction — SET_GRID_DIMENSIONS with initial transforms (#256)', () => {
  const IMG_A = createImageId('img-a');
  const IMG_B = createImageId('img-b');

  /** A 2x1 grid with IMG_A in cell 1, turned by the user, then shrunk to 1x1. */
  function shrunk() {
    const state = createInitialUIState();
    applyUIAction(state, { type: 'SET_GRID_DIMENSIONS', payload: { columns: 2, rows: 1 } });
    applyUIAction(state, {
      type: 'ASSIGN_IMAGE_TO_CELL',
      payload: { cellIndex: 1, imageId: IMG_A, transform: { rotation: 90 } },
    });
    applyUIAction(state, { type: 'ROTATE_CW', payload: { cellIndex: 1 } });
    applyUIAction(state, { type: 'SET_GRID_DIMENSIONS', payload: { columns: 1, rows: 1 } });
    return state;
  }

  it('a shrink prunes the transform but keeps the assignment, as before', () => {
    const state = shrunk();
    expect(state.gridAssignments[1]).toBe(IMG_A);
    expect(state.cellTransforms[1]).toBeUndefined();
  });

  it('starts a restored cell at its initial transform, in the resize itself', () => {
    const state = shrunk();
    applyUIAction(state, {
      type: 'SET_GRID_DIMENSIONS',
      payload: { columns: 2, rows: 1, initialTransforms: { 1: { rotation: 90, exposure: 4 } } },
    });
    expect(state.cellTransforms[1]).toEqual({
      ...DEFAULT_CELL_TRANSFORM,
      rotation: 90,
      exposure: 1,
    });
  });

  it('without initial transforms a restored cell has none, as before', () => {
    const state = shrunk();
    applyUIAction(state, { type: 'SET_GRID_DIMENSIONS', payload: { columns: 2, rows: 1 } });
    expect(state.gridAssignments[1]).toBe(IMG_A);
    expect(state.cellTransforms[1]).toBeUndefined();
  });

  it('applies an entry only to an assigned cell inside the new grid that has no transform', () => {
    const state = shrunk();
    // Cell 5: assigned but still outside the grid after this resize.
    applyUIAction(state, {
      type: 'ASSIGN_IMAGE_TO_CELL',
      payload: { cellIndex: 5, imageId: IMG_B },
    });
    // Cell 0: in the grid and already has a transform.
    applyUIAction(state, { type: 'FLIP_V', payload: { cellIndex: 0 } });
    const cell0 = { ...state.cellTransforms[0]! };

    applyUIAction(state, {
      type: 'SET_GRID_DIMENSIONS',
      payload: {
        columns: 3,
        rows: 1,
        initialTransforms: {
          0: { rotation: 180 },
          // Assigned and restored, but the host gave nothing.
          1: undefined,
          // In the grid after the resize, but unassigned.
          2: { rotation: 180 },
          5: { rotation: 180 },
        },
      },
    });

    expect(state.cellTransforms[0]).toEqual(cell0);
    expect(state.cellTransforms[1]).toBeUndefined();
    expect(state.cellTransforms[2]).toBeUndefined();
    // Outside the 3x1 grid: pruned, and not written.
    expect(state.cellTransforms[5]).toBeUndefined();
  });
});

describe('resolveInitialCellTransform (#256)', () => {
  it('gives a fresh default for undefined', () => {
    const resolved = resolveInitialCellTransform(undefined);
    expect(resolved).toEqual(DEFAULT_CELL_TRANSFORM);
    expect(resolved).not.toBe(DEFAULT_CELL_TRANSFORM);
  });

  it('merges over the default and normalizes as the reducer does', () => {
    const partial = {
      rotation: -90,
      flippedH: true,
      exposure: 9,
      contrast: Number.NaN,
    } as const;
    expect(resolveInitialCellTransform(partial)).toEqual({
      ...DEFAULT_CELL_TRANSFORM,
      rotation: 270,
      flippedH: true,
      exposure: 1,
    });

    // Exactly what ASSIGN_IMAGE_TO_CELL and RESET_VIEW store for the same input.
    const state = createInitialUIState();
    applyUIAction(state, {
      type: 'ASSIGN_IMAGE_TO_CELL',
      payload: { cellIndex: 0, imageId: createImageId('img'), transform: partial },
    });
    expect(state.cellTransforms[0]).toEqual(resolveInitialCellTransform(partial));
    applyUIAction(state, { type: 'ROTATE_CW', payload: { cellIndex: 0 } });
    applyUIAction(state, { type: 'RESET_VIEW', payload: { cellIndex: 0, transform: partial } });
    expect(state.cellTransforms[0]).toEqual(resolveInitialCellTransform(partial));
  });
});

describe('isSameCellTransform', () => {
  const base: CellTransform = { ...DEFAULT_CELL_TRANSFORM };

  it('is true for equal values in different objects', () => {
    expect(isSameCellTransform(base, { ...DEFAULT_CELL_TRANSFORM })).toBe(true);
  });

  it.each([
    ['rotation', { rotation: 90 }],
    ['flippedH', { flippedH: true }],
    ['flippedV', { flippedV: true }],
    ['exposure', { exposure: 0.5 }],
    ['contrast', { contrast: -0.5 }],
    ['inverted', { inverted: true }],
  ] as const)('is false when %s differs', (_field, patch) => {
    expect(isSameCellTransform(base, { ...base, ...patch })).toBe(false);
  });
});
