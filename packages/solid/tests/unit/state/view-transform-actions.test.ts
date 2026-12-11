import { describe, it, expect, vi, afterEach } from 'vitest';
import { createComponent, createEffect, createRoot, createSignal, untrack } from 'solid-js';
import { createAnnotationStore } from '../../../src/state/annotation-store';
import { createUIStore } from '../../../src/state/ui-store';
import { createContextStore } from '../../../src/state/context-store';
import { createActions } from '../../../src/state/actions';
import { AnnotatorProvider, useAnnotator } from '../../../src/state/annotator-context';
import { createImageId, type CellTransform, type ImageId } from '@osdlabel/viewer-api';
import { DEFAULT_CELL_TRANSFORM } from '@osdlabel/viewer-api';

describe('View Transform Actions', () => {
  function createTestStore() {
    return createRoot((dispose) => {
      const { state: annotationState, setState: setAnnotationState } = createAnnotationStore();
      const { state: uiState, setState: setUIState } = createUIStore();
      const { state: contextState, setState: setContextState } = createContextStore();

      const actions = createActions(
        setAnnotationState,
        setUIState,
        setContextState,
        contextState,
        uiState,
        annotationState,
      );

      return { annotationState, uiState, setUIState, actions, dispose };
    });
  }

  const dummyImageId = createImageId('img1');

  it('rotateActiveImageCW rotates by 90 degrees', () => {
    const { uiState, setUIState, actions, dispose } = createTestStore();
    setUIState('gridAssignments', 0, dummyImageId);

    actions.rotateActiveImageCW();
    expect(uiState.cellTransforms[0]).toEqual({
      ...DEFAULT_CELL_TRANSFORM,
      rotation: 90,
    });

    actions.rotateActiveImageCW();
    expect(uiState.cellTransforms[0]).toEqual({
      ...DEFAULT_CELL_TRANSFORM,
      rotation: 180,
    });

    actions.rotateActiveImageCW();
    expect(uiState.cellTransforms[0]).toEqual({
      ...DEFAULT_CELL_TRANSFORM,
      rotation: 270,
    });

    actions.rotateActiveImageCW();
    expect(uiState.cellTransforms[0]).toEqual({
      ...DEFAULT_CELL_TRANSFORM,
      rotation: 0,
    });

    dispose();
  });

  it('rotateActiveImageCCW rotates by -90 degrees (270)', () => {
    const { uiState, setUIState, actions, dispose } = createTestStore();
    setUIState('gridAssignments', 0, dummyImageId);

    actions.rotateActiveImageCCW();
    expect(uiState.cellTransforms[0]).toEqual({
      ...DEFAULT_CELL_TRANSFORM,
      rotation: 270,
    });

    actions.rotateActiveImageCCW();
    expect(uiState.cellTransforms[0]).toEqual({
      ...DEFAULT_CELL_TRANSFORM,
      rotation: 180,
    });

    actions.rotateActiveImageCCW();
    expect(uiState.cellTransforms[0]).toEqual({
      ...DEFAULT_CELL_TRANSFORM,
      rotation: 90,
    });

    actions.rotateActiveImageCCW();
    expect(uiState.cellTransforms[0]).toEqual({
      ...DEFAULT_CELL_TRANSFORM,
      rotation: 0,
    });

    dispose();
  });

  it('flipActiveImageH toggles horizontal flip', () => {
    const { uiState, setUIState, actions, dispose } = createTestStore();
    setUIState('gridAssignments', 0, dummyImageId);

    actions.flipActiveImageH();
    expect(uiState.cellTransforms[0]).toEqual({
      ...DEFAULT_CELL_TRANSFORM,
      flippedH: true,
    });

    actions.flipActiveImageH();
    expect(uiState.cellTransforms[0]).toEqual({
      ...DEFAULT_CELL_TRANSFORM,
      flippedH: false,
    });

    dispose();
  });

  it('flipActiveImageV toggles vertical flip', () => {
    const { uiState, setUIState, actions, dispose } = createTestStore();
    setUIState('gridAssignments', 0, dummyImageId);

    actions.flipActiveImageV();
    expect(uiState.cellTransforms[0]).toEqual({
      ...DEFAULT_CELL_TRANSFORM,
      flippedV: true,
    });

    actions.flipActiveImageV();
    expect(uiState.cellTransforms[0]).toEqual({
      ...DEFAULT_CELL_TRANSFORM,
      flippedV: false,
    });

    dispose();
  });

  it('resetActiveImageView resets to default transform', () => {
    const { uiState, setUIState, actions, dispose } = createTestStore();
    setUIState('gridAssignments', 0, dummyImageId);

    actions.rotateActiveImageCW();
    actions.flipActiveImageH();

    actions.resetActiveImageView();
    expect(uiState.cellTransforms[0]).toEqual(DEFAULT_CELL_TRANSFORM);

    dispose();
  });

  it('only affects the active cell', () => {
    const { uiState, setUIState, actions, dispose } = createTestStore();
    setUIState('gridAssignments', 0, dummyImageId);
    setUIState('gridAssignments', 1, dummyImageId);

    // Flip on cell 0
    actions.flipActiveImageH();

    // Switch to cell 1 and rotate
    setUIState('activeCellIndex', 1);
    actions.rotateActiveImageCW();

    expect(uiState.cellTransforms[0]).toEqual({
      ...DEFAULT_CELL_TRANSFORM,
      flippedH: true,
    });
    expect(uiState.cellTransforms[1]).toEqual({
      ...DEFAULT_CELL_TRANSFORM,
      rotation: 90,
    });

    dispose();
  });
});

describe('setCellTransform / setActiveImageTransform (#256)', () => {
  function createTestStore() {
    return createRoot((dispose) => {
      const { state: annotationState, setState: setAnnotationState } = createAnnotationStore();
      const { state: uiState, setState: setUIState } = createUIStore();
      const { state: contextState, setState: setContextState } = createContextStore();
      const actions = createActions(
        setAnnotationState,
        setUIState,
        setContextState,
        contextState,
        uiState,
        annotationState,
      );
      return { uiState, actions, dispose };
    });
  }

  it('setCellTransform sets the given fields on the given cell and leaves the rest', () => {
    const { uiState, actions, dispose } = createTestStore();
    actions.setActiveImageExposure(0.4);

    actions.setCellTransform(0, { rotation: -90, flippedV: true });
    actions.setCellTransform(1, { flippedH: true, contrast: 5 });

    expect(uiState.cellTransforms[0]).toEqual({
      ...DEFAULT_CELL_TRANSFORM,
      rotation: 270,
      flippedV: true,
      exposure: 0.4,
    });
    expect(uiState.cellTransforms[1]).toEqual({
      ...DEFAULT_CELL_TRANSFORM,
      flippedH: true,
      contrast: 1,
    });
    dispose();
  });

  it('setCellTransform ignores non-finite values', () => {
    const { uiState, actions, dispose } = createTestStore();
    actions.setCellTransform(0, { rotation: 180 });
    actions.setCellTransform(0, { rotation: Number.NaN, exposure: Number.POSITIVE_INFINITY });
    expect(uiState.cellTransforms[0]).toEqual({ ...DEFAULT_CELL_TRANSFORM, rotation: 180 });
    dispose();
  });

  it('setActiveImageTransform targets the active cell', () => {
    const { uiState, actions, dispose } = createTestStore();
    actions.setGridDimensions(2, 1);
    actions.setActiveCell(1);
    actions.setActiveImageTransform({ rotation: 90, inverted: true });
    expect(uiState.cellTransforms[0]).toBeUndefined();
    expect(uiState.cellTransforms[1]).toEqual({
      ...DEFAULT_CELL_TRANSFORM,
      rotation: 90,
      inverted: true,
    });
    dispose();
  });
});

/**
 * The provider's `getInitialCellTransform` prop, through the real provider:
 * `assignImageToCell` (the filmstrip's path too) and `resetActiveImageView`
 * (the reset button's and the shortcut's) both read it. React covers the same
 * in its `view-transform-actions.test.ts`.
 */
describe('AnnotatorProvider getInitialCellTransform (#256)', () => {
  const IMG_A = createImageId('img-a');
  const IMG_B = createImageId('img-b');
  const stored: Partial<Record<ImageId, Partial<CellTransform>>> = {
    [IMG_A]: { rotation: 90, flippedH: true },
  };

  type Getter = ((imageId: ImageId) => Partial<CellTransform> | undefined) | undefined;
  let dispose: (() => void) | undefined;

  afterEach(() => {
    dispose?.();
    dispose = undefined;
  });

  function setup(initial: Getter) {
    const [getter, setGetter] = createSignal<Getter>(initial);
    let annotator: ReturnType<typeof useAnnotator> | undefined;
    createRoot((d) => {
      dispose = d;
      createComponent(AnnotatorProvider, {
        get getInitialCellTransform() {
          return getter();
        },
        get children() {
          // Untracked, as a component body is (see useAnnotationTool.config.test.ts).
          untrack(() => {
            annotator = useAnnotator();
          });
          return null;
        },
      });
    });
    expect(annotator).toBeDefined();
    return { annotator: annotator!, setGetter };
  }

  it('assignImageToCell starts the cell at the host transform', () => {
    const getter = vi.fn((id: ImageId) => stored[id]);
    const { annotator } = setup(getter);

    annotator.actions.assignImageToCell(0, IMG_A);

    expect(getter).toHaveBeenCalledWith(IMG_A);
    expect(annotator.uiState.cellTransforms[0]).toEqual({
      ...DEFAULT_CELL_TRANSFORM,
      rotation: 90,
      flippedH: true,
    });
  });

  it('assignImageToCell applies it in the same write: no observer sees the default', () => {
    const { annotator } = setup((id) => stored[id]);
    const seen: { imageId: ImageId | undefined; rotation: number | undefined }[] = [];
    createRoot((d) => {
      const prev = dispose;
      dispose = () => {
        d();
        prev?.();
      };
      createEffect(() => {
        seen.push({
          imageId: annotator.uiState.gridAssignments[0],
          rotation: annotator.uiState.cellTransforms[0]?.rotation,
        });
      });
    });
    seen.length = 0;

    annotator.actions.assignImageToCell(0, IMG_A);

    expect(seen).toEqual([{ imageId: IMG_A, rotation: 90 }]);
  });

  it('an image the host returns undefined for starts at the default', () => {
    const { annotator } = setup((id) => stored[id]);
    annotator.actions.assignImageToCell(0, IMG_B);
    expect(annotator.uiState.cellTransforms[0]).toEqual(DEFAULT_CELL_TRANSFORM);
  });

  it('resetActiveImageView returns to the host transform for the cell’s image', () => {
    const { annotator } = setup((id) => stored[id]);
    annotator.actions.assignImageToCell(0, IMG_A);
    annotator.actions.rotateActiveImageCW();
    annotator.actions.toggleActiveImageNegative();
    annotator.actions.setActiveImageExposure(0.5);

    annotator.actions.resetActiveImageView();

    expect(annotator.uiState.cellTransforms[0]).toEqual({
      ...DEFAULT_CELL_TRANSFORM,
      rotation: 90,
      flippedH: true,
    });
  });

  it('the reset shortcut returns to the host transform too', () => {
    const { annotator } = setup((id) => stored[id]);
    annotator.actions.assignImageToCell(0, IMG_A);
    annotator.actions.flipActiveImageV();

    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: ')', bubbles: true }));

    expect(annotator.uiState.cellTransforms[0]).toEqual({
      ...DEFAULT_CELL_TRANSFORM,
      rotation: 90,
      flippedH: true,
    });
  });

  it('reads the prop on every call, so a later change takes effect', () => {
    const { annotator, setGetter } = setup(undefined);
    annotator.actions.assignImageToCell(0, IMG_A);
    expect(annotator.uiState.cellTransforms[0]).toEqual(DEFAULT_CELL_TRANSFORM);

    setGetter(() => () => ({ rotation: 180 }));
    annotator.actions.resetActiveImageView();
    expect(annotator.uiState.cellTransforms[0]).toEqual({
      ...DEFAULT_CELL_TRANSFORM,
      rotation: 180,
    });
  });

  it('without the prop, reset returns to the default', () => {
    const { annotator } = setup(undefined);
    annotator.actions.assignImageToCell(0, IMG_A);
    annotator.actions.rotateActiveImageCW();
    annotator.actions.resetActiveImageView();
    expect(annotator.uiState.cellTransforms[0]).toEqual(DEFAULT_CELL_TRANSFORM);
  });

  it('resetting an empty cell does not consult the host', () => {
    const getter = vi.fn((id: ImageId) => stored[id]);
    const { annotator } = setup(getter);
    annotator.actions.rotateActiveImageCW();
    annotator.actions.resetActiveImageView();
    expect(getter).not.toHaveBeenCalled();
    expect(annotator.uiState.cellTransforms[0]).toEqual(DEFAULT_CELL_TRANSFORM);
  });

  it('a cell restored by a grid expand starts at the host transform, in the same write', () => {
    const { annotator } = setup((id) => stored[id]);
    const { actions, uiState } = annotator;
    actions.setGridDimensions(2, 1);
    actions.assignImageToCell(1, IMG_A);
    actions.setActiveCell(1);
    actions.rotateActiveImageCW();
    actions.setGridDimensions(1, 1);
    // A shrink keeps the assignment and drops the user's turn, as before.
    expect(uiState.gridAssignments[1]).toBe(IMG_A);
    expect(uiState.cellTransforms[1]).toBeUndefined();

    const seen: (number | undefined)[] = [];
    createRoot((d) => {
      const prev = dispose;
      dispose = () => {
        d();
        prev?.();
      };
      createEffect(() => {
        seen.push(uiState.cellTransforms[1]?.rotation);
      });
    });
    seen.length = 0;
    actions.setGridDimensions(2, 1);

    expect(seen).toEqual([90]);
    expect(uiState.cellTransforms[1]).toEqual({
      ...DEFAULT_CELL_TRANSFORM,
      rotation: 90,
      flippedH: true,
    });
  });

  it('without the prop, a cell restored by a grid expand has no transform, as before', () => {
    const { annotator } = setup(undefined);
    const { actions, uiState } = annotator;
    actions.setGridDimensions(2, 1);
    actions.assignImageToCell(1, IMG_A);
    actions.setActiveCell(1);
    actions.rotateActiveImageCW();
    actions.setGridDimensions(1, 1);
    actions.setGridDimensions(2, 1);
    expect(uiState.gridAssignments[1]).toBe(IMG_A);
    expect(uiState.cellTransforms[1]).toBeUndefined();
  });

  // Solid only: React has no tracking scope for an action to leak into.
  it('an action called from a host effect does not subscribe it to the host function’s reads', () => {
    const [rotation, setRotation] = createSignal(90);
    const { annotator } = setup((id) => (id === IMG_A ? { rotation: rotation() } : undefined));
    let runs = 0;
    createRoot((d) => {
      const prev = dispose;
      dispose = () => {
        d();
        prev?.();
      };
      createEffect(() => {
        runs += 1;
        annotator.actions.assignImageToCell(0, IMG_A);
        annotator.actions.resetActiveImageView();
        annotator.actions.setGridDimensions(1, 1);
      });
    });
    expect(runs).toBe(1);
    expect(annotator.uiState.cellTransforms[0]?.rotation).toBe(90);

    setRotation(180);
    expect(runs).toBe(1);
  });
});
