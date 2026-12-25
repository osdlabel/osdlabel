import { untrack } from 'solid-js';
import { type SetStoreFunction, produce } from 'solid-js/store';
import type { AnnotationId, ToolType } from '@osdlabel/annotation';
import type {
  AnnotationState,
  CellTransform,
  ImageId,
  UIState,
  ViewerControlId,
} from '@osdlabel/viewer-api';
import type {
  AnnotationContext,
  AnnotationContextId,
  ContextState,
} from '@osdlabel/annotation-context';
import type {
  AnnotationAction,
  AnnotationPatch,
  AnnotationUpdate,
  ContextAction,
  OsdAnnotation,
  OsdFields,
} from 'osdlabel';
import {
  applyAnnotationAction,
  applyUIAction,
  applyContextAction,
  validateAddAnnotation,
  computeConstraintStatus,
  processConvertCircleToRectangle,
  nextBrushRadius,
  getGridCellCount,
} from 'osdlabel';
import { isSelectionShown } from 'osdlabel/annotator-lifecycle';
import { annotationOptions } from './store-raw.js';

export function createActions(
  setAnnotationState: SetStoreFunction<AnnotationState<OsdFields>>,
  setUIState: SetStoreFunction<UIState>,
  setContextState: SetStoreFunction<ContextState>,
  contextState: ContextState,
  uiState: UIState,
  annotationState: AnnotationState<OsdFields>,
  /**
   * The host's `getInitialCellTransform`, read on every call so a later prop
   * change takes effect. Returns `undefined` when the host gives none.
   */
  getInitialCellTransform: (imageId: ImageId) => Partial<CellTransform> | undefined = () =>
    undefined,
  /** Runs the write that replaces every annotation (`loadAnnotations`). */
  replaceAnnotations: (write: () => void) => void = (write) => write(),
) {
  // The reducers copy what the host passes in. Untracked: an action called from
  // a host's `createEffect` must not subscribe it to every field of the host's
  // own store.
  function writeAnnotations(action: AnnotationAction): void {
    untrack(() =>
      setAnnotationState(
        produce((draft) =>
          applyAnnotationAction(draft, action, annotationOptions(annotationState)),
        ),
      ),
    );
  }
  function writeContexts(action: ContextAction): void {
    untrack(() => setContextState(produce((draft) => applyContextAction(draft, action))));
  }

  /**
   * The host function, called untracked: an action called from a host's
   * `createEffect` must not subscribe that effect to whatever the function
   * reads.
   */
  function initialTransformFor(imageId: ImageId): Partial<CellTransform> | undefined {
    return untrack(() => getInitialCellTransform(imageId));
  }

  function addAnnotation(annotation: Omit<OsdAnnotation, 'createdAt' | 'updatedAt'>): void {
    if (!validateAddAnnotation(annotation, contextState)) return;
    writeAnnotations({ type: 'ADD_ANNOTATION', payload: annotation });
  }

  function updateAnnotation(id: AnnotationId, imageId: ImageId, patch: AnnotationPatch): void {
    writeAnnotations({
      type: 'UPDATE_ANNOTATION',
      payload: { id, imageId, patch },
    });
  }

  /**
   * Updates several annotations on one image as one change: one store write,
   * so one rebuild of the canvas and one `onAnnotationsChange`. Ids the image
   * does not hold are skipped. A moved, scaled or rotated multi-selection is
   * committed this way.
   */
  function updateAnnotations(imageId: ImageId, updates: readonly AnnotationUpdate[]): void {
    writeAnnotations({
      type: 'UPDATE_ANNOTATIONS',
      payload: { imageId, updates },
    });
  }

  /**
   * Converts a circle annotation to its bounding-box rectangle in place.
   * No-ops when the annotation is missing, is not a circle, or the active
   * context cannot hold another rectangle (constraint guard).
   */
  function convertAnnotation(id: AnnotationId, imageId: ImageId): void {
    const annotation = annotationState.byImage[imageId]?.[id];
    if (!annotation) return;
    const status = computeConstraintStatus(contextState, annotationState, imageId);
    if (!status.rectangle.enabled) return;
    const patch = processConvertCircleToRectangle(annotation);
    if (!patch) return;
    updateAnnotation(id, imageId, patch);
  }

  function deleteAnnotation(id: AnnotationId, imageId: ImageId): void {
    writeAnnotations({ type: 'DELETE_ANNOTATION', payload: { id, imageId } });
  }

  function setActiveTool(tool: ToolType | 'select' | null): void {
    setUIState(
      produce((draft) => applyUIAction(draft, { type: 'SET_ACTIVE_TOOL', payload: tool })),
    );
  }

  function setBrushRadius(radius: number): void {
    setUIState(
      produce((draft) => applyUIAction(draft, { type: 'SET_BRUSH_RADIUS', payload: radius })),
    );
  }

  /** Steps the brush radius proportionally; used by the resize shortcuts. */
  function adjustBrushRadius(direction: 1 | -1): void {
    setBrushRadius(nextBrushRadius(uiState.brushRadius, direction));
  }

  function setBrushErasing(erasing: boolean): void {
    setUIState(
      produce((draft) => applyUIAction(draft, { type: 'SET_BRUSH_ERASING', payload: erasing })),
    );
  }

  function setActiveViewerControl(control: ViewerControlId | null): void {
    setUIState(
      produce((draft) =>
        applyUIAction(draft, { type: 'SET_ACTIVE_VIEWER_CONTROL', payload: control }),
      ),
    );
  }

  /**
   * Focuses a grid cell. The index is clamped into the current grid, so size
   * the grid before restoring a saved active cell — `setActiveCell(3)` against
   * a 1x1 grid selects cell 0, it is not remembered until the grid grows.
   */
  function setActiveCell(cellIndex: number): void {
    setUIState(
      produce((draft) => applyUIAction(draft, { type: 'SET_ACTIVE_CELL', payload: cellIndex })),
    );
  }

  function setSelectedAnnotation(id: AnnotationId | null): void {
    setUIState(
      produce((draft) => applyUIAction(draft, { type: 'SET_SELECTED_ANNOTATION', payload: id })),
    );
  }

  /**
   * Runs a write that changes which images the grid shows, and drops the
   * selection if it takes the last cell showing the selected annotation's
   * image away.
   */
  function changeGrid(write: () => void): void {
    const isShown = () => untrack(() => isSelectionShown(uiState, annotationState));
    const wasShown = isShown();
    write();
    if (wasShown && !isShown()) setSelectedAnnotation(null);
  }

  /**
   * Shows `imageId` in a cell. A cell given a different image starts at the
   * provider's `getInitialCellTransform(imageId)` (merged over
   * `DEFAULT_CELL_TRANSFORM`), or at the default without it, in the same store
   * write as the assignment.
   */
  function assignImageToCell(cellIndex: number, imageId: ImageId): void {
    const transform = initialTransformFor(imageId);
    changeGrid(() =>
      setUIState(
        produce((draft) =>
          applyUIAction(draft, {
            type: 'ASSIGN_IMAGE_TO_CELL',
            payload: { cellIndex, imageId, transform },
          }),
        ),
      ),
    );
  }

  function unassignImageFromCell(cellIndex: number): void {
    changeGrid(() =>
      setUIState(
        produce((draft) =>
          applyUIAction(draft, { type: 'UNASSIGN_IMAGE_FROM_CELL', payload: { cellIndex } }),
        ),
      ),
    );
  }

  /**
   * Resizes the grid. A shrink keeps the assignments of the cells it removes,
   * so an expand shows those images again; their view transforms are not kept,
   * so a restored cell starts at the provider's `getInitialCellTransform` for
   * its image (or the default), in the same store write as the resize.
   */
  function setGridDimensions(columns: number, rows: number): void {
    const initialTransforms = untrack(() => restoredCellTransforms());
    changeGrid(() =>
      setUIState(
        produce((draft) =>
          applyUIAction(draft, {
            type: 'SET_GRID_DIMENSIONS',
            payload: { columns, rows, initialTransforms },
          }),
        ),
      ),
    );
  }

  /**
   * The host's initial transform for each assigned cell outside the current
   * grid, the only cells a resize can bring back, or `undefined` when there is
   * none to pass.
   */
  function restoredCellTransforms(): Record<number, Partial<CellTransform>> | undefined {
    const cellCount = getGridCellCount(uiState);
    let result: Record<number, Partial<CellTransform>> | undefined;
    for (const [indexStr, imageId] of Object.entries(uiState.gridAssignments)) {
      const index = Number(indexStr);
      if (index < cellCount) continue;
      const transform = getInitialCellTransform(imageId);
      if (transform !== undefined) (result ??= {})[index] = transform;
    }
    return result;
  }

  function setContexts(contexts: AnnotationContext[]): void {
    writeContexts({ type: 'SET_CONTEXTS', payload: contexts });
  }

  function setActiveContext(contextId: AnnotationContextId | null): void {
    writeContexts({ type: 'SET_ACTIVE_CONTEXT', payload: contextId });
  }

  function setDisplayedContexts(contextIds: AnnotationContextId[]): void {
    writeContexts({ type: 'SET_DISPLAYED_CONTEXTS', payload: contextIds });
  }

  function loadAnnotations(byImage: Record<ImageId, Record<AnnotationId, OsdAnnotation>>): void {
    replaceAnnotations(() => {
      writeAnnotations({ type: 'LOAD_ANNOTATIONS', payload: byImage });
      // A selection naming nothing loaded would come alive again if a later
      // load brought its id back. After the load, not before: at a context's
      // limit the brush is enabled only by the selection.
      const selected = untrack(() => uiState.selectedAnnotationId);
      if (selected !== null && !Object.values(byImage).some((m) => Object.hasOwn(m, selected))) {
        setSelectedAnnotation(null);
      }
    });
  }

  function rotateActiveImageCW(): void {
    const cellIndex = uiState.activeCellIndex;
    setUIState(
      produce((draft) => applyUIAction(draft, { type: 'ROTATE_CW', payload: { cellIndex } })),
    );
  }

  function rotateActiveImageCCW(): void {
    const cellIndex = uiState.activeCellIndex;
    setUIState(
      produce((draft) => applyUIAction(draft, { type: 'ROTATE_CCW', payload: { cellIndex } })),
    );
  }

  function flipActiveImageH(): void {
    const cellIndex = uiState.activeCellIndex;
    setUIState(
      produce((draft) => applyUIAction(draft, { type: 'FLIP_H', payload: { cellIndex } })),
    );
  }

  function flipActiveImageV(): void {
    const cellIndex = uiState.activeCellIndex;
    setUIState(
      produce((draft) => applyUIAction(draft, { type: 'FLIP_V', payload: { cellIndex } })),
    );
  }

  function toggleActiveImageNegative(): void {
    const cellIndex = uiState.activeCellIndex;
    setUIState(
      produce((draft) => applyUIAction(draft, { type: 'TOGGLE_NEGATIVE', payload: { cellIndex } })),
    );
  }

  function increaseActiveImageExposure(): void {
    const cellIndex = uiState.activeCellIndex;
    setUIState(
      produce((draft) =>
        applyUIAction(draft, { type: 'INCREASE_EXPOSURE', payload: { cellIndex } }),
      ),
    );
  }

  function decreaseActiveImageExposure(): void {
    const cellIndex = uiState.activeCellIndex;
    setUIState(
      produce((draft) =>
        applyUIAction(draft, { type: 'DECREASE_EXPOSURE', payload: { cellIndex } }),
      ),
    );
  }

  function setActiveImageExposure(value: number): void {
    const cellIndex = uiState.activeCellIndex;
    setUIState(
      produce((draft) =>
        applyUIAction(draft, { type: 'SET_EXPOSURE', payload: { cellIndex, value } }),
      ),
    );
  }

  function increaseActiveImageContrast(): void {
    const cellIndex = uiState.activeCellIndex;
    setUIState(
      produce((draft) =>
        applyUIAction(draft, { type: 'INCREASE_CONTRAST', payload: { cellIndex } }),
      ),
    );
  }

  function decreaseActiveImageContrast(): void {
    const cellIndex = uiState.activeCellIndex;
    setUIState(
      produce((draft) =>
        applyUIAction(draft, { type: 'DECREASE_CONTRAST', payload: { cellIndex } }),
      ),
    );
  }

  function setActiveImageContrast(value: number): void {
    const cellIndex = uiState.activeCellIndex;
    setUIState(
      produce((draft) =>
        applyUIAction(draft, { type: 'SET_CONTRAST', payload: { cellIndex, value } }),
      ),
    );
  }

  /**
   * Sets any of a cell's transform fields absolutely, in one store write; the
   * fields left out keep their value. Rotation snaps to a multiple of 90 in
   * [0, 360), exposure and contrast clamp to [-1, 1], non-finite values are
   * ignored, and flip flags are stored as given (see the `SET_CELL_TRANSFORM`
   * action for which combinations render alike).
   */
  function setCellTransform(cellIndex: number, transform: Partial<CellTransform>): void {
    setUIState(
      produce((draft) =>
        applyUIAction(draft, { type: 'SET_CELL_TRANSFORM', payload: { cellIndex, transform } }),
      ),
    );
  }

  /** {@link setCellTransform} for the active cell. */
  function setActiveImageTransform(transform: Partial<CellTransform>): void {
    setCellTransform(uiState.activeCellIndex, transform);
  }

  /**
   * Returns the active cell to its initial view: the provider's
   * `getInitialCellTransform` for the cell's image (merged over
   * `DEFAULT_CELL_TRANSFORM`) when given, else the default. The view controls'
   * reset button and the reset shortcut both land here.
   */
  function resetActiveImageView(): void {
    const cellIndex = uiState.activeCellIndex;
    const imageId = uiState.gridAssignments[cellIndex];
    const transform = imageId !== undefined ? initialTransformFor(imageId) : undefined;
    setUIState(
      produce((draft) =>
        applyUIAction(draft, { type: 'RESET_VIEW', payload: { cellIndex, transform } }),
      ),
    );
  }

  return {
    addAnnotation,
    updateAnnotation,
    updateAnnotations,
    convertAnnotation,
    deleteAnnotation,
    setActiveTool,
    setBrushRadius,
    adjustBrushRadius,
    setBrushErasing,
    setActiveViewerControl,
    setActiveCell,
    setSelectedAnnotation,
    assignImageToCell,
    unassignImageFromCell,
    setGridDimensions,
    setContexts,
    setActiveContext,
    setDisplayedContexts,
    loadAnnotations,
    rotateActiveImageCW,
    rotateActiveImageCCW,
    flipActiveImageH,
    flipActiveImageV,
    toggleActiveImageNegative,
    increaseActiveImageExposure,
    decreaseActiveImageExposure,
    setActiveImageExposure,
    increaseActiveImageContrast,
    decreaseActiveImageContrast,
    setActiveImageContrast,
    setCellTransform,
    setActiveImageTransform,
    resetActiveImageView,
  };
}
