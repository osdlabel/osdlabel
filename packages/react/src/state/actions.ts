import type { Dispatch } from 'react';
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
  AnnotationPatch,
  AnnotationUpdate,
  OsdAnnotation,
  OsdFields,
  AnnotationAction,
  UIAction,
  ContextAction,
} from 'osdlabel';
import {
  validateAddAnnotation,
  computeConstraintStatus,
  processConvertCircleToRectangle,
  nextBrushRadius,
  getGridCellCount,
  DEFAULT_BRUSH_RADIUS,
} from 'osdlabel';
import { isSelectionShown } from 'osdlabel/annotator-lifecycle';

export function createActions(
  dispatchAnnotation: Dispatch<AnnotationAction>,
  dispatchUI: Dispatch<UIAction>,
  dispatchContext: Dispatch<ContextAction>,
  getContextState: () => ContextState,
  /**
   * Only `activeCellIndex` is required, as before #256. Without
   * `gridAssignments`, a reset cannot find the active cell's image and returns
   * it to the default; without `gridAssignments`, `gridColumns` and `gridRows`,
   * a resize passes no initial transforms for the cells it restores; without
   * `brushRadius`, the brush resize shortcuts step from `DEFAULT_BRUSH_RADIUS`;
   * without `selectedAnnotationId`, a load or a change of the grid leaves the
   * selection as it is.
   */
  getUIState: () => Pick<UIState, 'activeCellIndex'> &
    Partial<
      Pick<
        UIState,
        'gridAssignments' | 'gridColumns' | 'gridRows' | 'brushRadius' | 'selectedAnnotationId'
      >
    >,
  getAnnotationState: () => AnnotationState<OsdFields>,
  /**
   * The host's `getInitialCellTransform`, read on every call so a later prop
   * change takes effect. Returns `undefined` when the host gives none.
   */
  getInitialCellTransform: (imageId: ImageId) => Partial<CellTransform> | undefined = () =>
    undefined,
  /** Runs the write that replaces every annotation (`loadAnnotations`). */
  replaceAnnotations: (write: () => void) => void = (write) => write(),
) {
  function addAnnotation(annotation: Omit<OsdAnnotation, 'createdAt' | 'updatedAt'>): void {
    if (!validateAddAnnotation(annotation, getContextState())) return;
    dispatchAnnotation({ type: 'ADD_ANNOTATION', payload: annotation });
  }

  function updateAnnotation(id: AnnotationId, imageId: ImageId, patch: AnnotationPatch): void {
    dispatchAnnotation({ type: 'UPDATE_ANNOTATION', payload: { id, imageId, patch } });
  }

  /**
   * Updates several annotations on one image as one change: one store write,
   * so one rebuild of the canvas and one `onAnnotationsChange`. Ids the image
   * does not hold are skipped. A moved, scaled or rotated multi-selection is
   * committed this way.
   */
  function updateAnnotations(imageId: ImageId, updates: readonly AnnotationUpdate[]): void {
    dispatchAnnotation({ type: 'UPDATE_ANNOTATIONS', payload: { imageId, updates } });
  }

  /**
   * Converts a circle annotation to its bounding-box rectangle in place.
   * No-ops when the annotation is missing, is not a circle, or the active
   * context cannot hold another rectangle (constraint guard).
   */
  function convertAnnotation(id: AnnotationId, imageId: ImageId): void {
    const annotationState = getAnnotationState();
    const annotation = annotationState.byImage[imageId]?.[id];
    if (!annotation) return;
    const status = computeConstraintStatus(getContextState(), annotationState, imageId);
    if (!status.rectangle.enabled) return;
    const patch = processConvertCircleToRectangle(annotation);
    if (!patch) return;
    updateAnnotation(id, imageId, patch);
  }

  function deleteAnnotation(id: AnnotationId, imageId: ImageId): void {
    dispatchAnnotation({ type: 'DELETE_ANNOTATION', payload: { id, imageId } });
  }

  function setActiveTool(tool: ToolType | 'select' | null): void {
    dispatchUI({ type: 'SET_ACTIVE_TOOL', payload: tool });
  }

  function setBrushRadius(radius: number): void {
    dispatchUI({ type: 'SET_BRUSH_RADIUS', payload: radius });
  }

  /** Steps the brush radius proportionally; used by the resize shortcuts. */
  function adjustBrushRadius(direction: 1 | -1): void {
    setBrushRadius(nextBrushRadius(getUIState().brushRadius ?? DEFAULT_BRUSH_RADIUS, direction));
  }

  function setBrushErasing(erasing: boolean): void {
    dispatchUI({ type: 'SET_BRUSH_ERASING', payload: erasing });
  }

  function setActiveViewerControl(control: ViewerControlId | null): void {
    dispatchUI({ type: 'SET_ACTIVE_VIEWER_CONTROL', payload: control });
  }

  /**
   * Focuses a grid cell. The index is clamped into the current grid, so size
   * the grid before restoring a saved active cell — `setActiveCell(3)` against
   * a 1x1 grid selects cell 0, it is not remembered until the grid grows.
   */
  function setActiveCell(cellIndex: number): void {
    dispatchUI({ type: 'SET_ACTIVE_CELL', payload: cellIndex });
  }

  function setSelectedAnnotation(id: AnnotationId | null): void {
    dispatchUI({ type: 'SET_SELECTED_ANNOTATION', payload: id });
  }

  /**
   * Runs a write that changes which images the grid shows, and drops the
   * selection if it takes the last cell showing the selected annotation's
   * image away.
   */
  function changeGrid(write: () => void): void {
    const isShown = () => isSelectionShown(getUIState(), getAnnotationState());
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
    const transform = getInitialCellTransform(imageId);
    changeGrid(() =>
      dispatchUI({ type: 'ASSIGN_IMAGE_TO_CELL', payload: { cellIndex, imageId, transform } }),
    );
  }

  function unassignImageFromCell(cellIndex: number): void {
    changeGrid(() => dispatchUI({ type: 'UNASSIGN_IMAGE_FROM_CELL', payload: { cellIndex } }));
  }

  /**
   * Resizes the grid. A shrink keeps the assignments of the cells it removes,
   * so an expand shows those images again; their view transforms are not kept,
   * so a restored cell starts at the provider's `getInitialCellTransform` for
   * its image (or the default), in the same store write as the resize.
   */
  function setGridDimensions(columns: number, rows: number): void {
    const initialTransforms = restoredCellTransforms();
    changeGrid(() =>
      dispatchUI({ type: 'SET_GRID_DIMENSIONS', payload: { columns, rows, initialTransforms } }),
    );
  }

  /**
   * The host's initial transform for each assigned cell outside the current
   * grid, the only cells a resize can bring back, or `undefined` when there is
   * none to pass.
   */
  function restoredCellTransforms(): Record<number, Partial<CellTransform>> | undefined {
    const { gridAssignments, gridColumns, gridRows } = getUIState();
    if (!gridAssignments || gridColumns === undefined || gridRows === undefined) return undefined;
    const cellCount = getGridCellCount({ gridColumns, gridRows });
    let result: Record<number, Partial<CellTransform>> | undefined;
    for (const [indexStr, imageId] of Object.entries(gridAssignments)) {
      const index = Number(indexStr);
      if (index < cellCount) continue;
      const transform = getInitialCellTransform(imageId);
      if (transform !== undefined) (result ??= {})[index] = transform;
    }
    return result;
  }

  function setContexts(contexts: AnnotationContext[]): void {
    dispatchContext({ type: 'SET_CONTEXTS', payload: contexts });
  }

  function setActiveContext(contextId: AnnotationContextId | null): void {
    dispatchContext({ type: 'SET_ACTIVE_CONTEXT', payload: contextId });
  }

  function setDisplayedContexts(contextIds: AnnotationContextId[]): void {
    dispatchContext({ type: 'SET_DISPLAYED_CONTEXTS', payload: contextIds });
  }

  function loadAnnotations(byImage: Record<ImageId, Record<AnnotationId, OsdAnnotation>>): void {
    replaceAnnotations(() => {
      dispatchAnnotation({ type: 'LOAD_ANNOTATIONS', payload: byImage });
      // A selection naming nothing loaded would come alive again if a later
      // load brought its id back. After the load, not before: at a context's
      // limit the brush is enabled only by the selection.
      const selected = getUIState().selectedAnnotationId ?? null;
      if (selected !== null && !Object.values(byImage).some((m) => Object.hasOwn(m, selected))) {
        setSelectedAnnotation(null);
      }
    });
  }

  function rotateActiveImageCW(): void {
    dispatchUI({ type: 'ROTATE_CW', payload: { cellIndex: getUIState().activeCellIndex } });
  }

  function rotateActiveImageCCW(): void {
    dispatchUI({ type: 'ROTATE_CCW', payload: { cellIndex: getUIState().activeCellIndex } });
  }

  function flipActiveImageH(): void {
    dispatchUI({ type: 'FLIP_H', payload: { cellIndex: getUIState().activeCellIndex } });
  }

  function flipActiveImageV(): void {
    dispatchUI({ type: 'FLIP_V', payload: { cellIndex: getUIState().activeCellIndex } });
  }

  function toggleActiveImageNegative(): void {
    dispatchUI({ type: 'TOGGLE_NEGATIVE', payload: { cellIndex: getUIState().activeCellIndex } });
  }

  function increaseActiveImageExposure(): void {
    dispatchUI({ type: 'INCREASE_EXPOSURE', payload: { cellIndex: getUIState().activeCellIndex } });
  }

  function decreaseActiveImageExposure(): void {
    dispatchUI({ type: 'DECREASE_EXPOSURE', payload: { cellIndex: getUIState().activeCellIndex } });
  }

  function setActiveImageExposure(value: number): void {
    dispatchUI({
      type: 'SET_EXPOSURE',
      payload: { cellIndex: getUIState().activeCellIndex, value },
    });
  }

  function increaseActiveImageContrast(): void {
    dispatchUI({ type: 'INCREASE_CONTRAST', payload: { cellIndex: getUIState().activeCellIndex } });
  }

  function decreaseActiveImageContrast(): void {
    dispatchUI({ type: 'DECREASE_CONTRAST', payload: { cellIndex: getUIState().activeCellIndex } });
  }

  function setActiveImageContrast(value: number): void {
    dispatchUI({
      type: 'SET_CONTRAST',
      payload: { cellIndex: getUIState().activeCellIndex, value },
    });
  }

  /**
   * Sets any of a cell's transform fields absolutely, in one store write; the
   * fields left out keep their value. Rotation snaps to a multiple of 90 in
   * [0, 360), exposure and contrast clamp to [-1, 1], non-finite values are
   * ignored, and flip flags are stored as given (see the `SET_CELL_TRANSFORM`
   * action for which combinations render alike).
   */
  function setCellTransform(cellIndex: number, transform: Partial<CellTransform>): void {
    dispatchUI({ type: 'SET_CELL_TRANSFORM', payload: { cellIndex, transform } });
  }

  /** {@link setCellTransform} for the active cell. */
  function setActiveImageTransform(transform: Partial<CellTransform>): void {
    setCellTransform(getUIState().activeCellIndex, transform);
  }

  /**
   * Returns the active cell to its initial view: the provider's
   * `getInitialCellTransform` for the cell's image (merged over
   * `DEFAULT_CELL_TRANSFORM`) when given, else the default. The view controls'
   * reset button and the reset shortcut both land here.
   */
  function resetActiveImageView(): void {
    const { activeCellIndex: cellIndex, gridAssignments } = getUIState();
    const imageId = gridAssignments?.[cellIndex];
    const transform = imageId !== undefined ? getInitialCellTransform(imageId) : undefined;
    dispatchUI({ type: 'RESET_VIEW', payload: { cellIndex, transform } });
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
