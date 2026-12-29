import type { ToolType, AnnotationId } from '@osdlabel/annotation';
import type { KeyboardShortcutMap, ImageId } from '@osdlabel/viewer-api';
import type {
  AnnotationContext,
  AnnotationContextId,
  ConstraintStatus,
} from '@osdlabel/annotation-context';
import type { UIAction, AnnotationAction, ContextAction } from './actions.js';
import { getGridCellCount } from './cell-assignment.js';
import { getCycledContextId } from './context-cycling.js';
import { canAddAnnotation } from './constraints.js';

export const DEFAULT_KEYBOARD_SHORTCUTS: KeyboardShortcutMap = {
  selectTool: 'v',
  rectangleTool: 'r',
  circleTool: 'c',
  lineTool: 'l',
  pointTool: 'p',
  polylineTool: 'd',
  freeHandPathTool: 'f',
  segmentationBrushTool: 'b',
  cancel: 'Escape',
  delete: 'Delete',
  deleteAlt: 'Backspace',
  gridCell1: '1',
  gridCell2: '2',
  gridCell3: '3',
  gridCell4: '4',
  gridCell5: '5',
  gridCell6: '6',
  gridCell7: '7',
  gridCell8: '8',
  gridCell9: '9',
  increaseGridColumns: '=',
  decreaseGridColumns: '-',
  increaseGridRows: ']',
  decreaseGridRows: '[',
  polylineFinish: 'Enter',
  polylineClose: 'c',
  polylineCancel: 'Escape',
  rotateCW: 'R',
  rotateCCW: 'L',
  flipHorizontal: 'H',
  flipVertical: 'V',
  resetView: ')',
  toggleNegative: 'N',
  increaseExposure: 'E',
  decreaseExposure: 'D',
  increaseContrast: 'C',
  decreaseContrast: 'X',
  newMask: 'n',
  increaseBrushRadius: ']',
  decreaseBrushRadius: '[',
  nextContext: '.',
  previousContext: ',',
} as const;

/** Maximum grid size */
export const MAX_GRID_SIZE = {
  columns: 4,
  rows: 4,
} as const;

/**
 * Input state needed to map a keyboard event to actions.
 */
export interface KeyboardMappingState {
  readonly activeTool: ToolType | 'select' | null;
  readonly activeCellIndex: number;
  readonly gridColumns: number;
  readonly gridRows: number;
  readonly selectedAnnotationId: AnnotationId | null;
  /**
   * The context the selected annotation belongs to. The delete shortcuts do
   * nothing when it is not `activeContextId`, since only the active context's
   * annotations may be changed. Omit it to delete whatever is selected.
   */
  readonly selectedAnnotationContextId?: AnnotationContextId | undefined;
  /**
   * Whether a cell shows the image the selected annotation is on. The delete
   * shortcuts do nothing when it is `false`. Omit it if that is not known.
   */
  readonly isSelectedAnnotationShown?: boolean | undefined;
  readonly activeImageId: ImageId | undefined;
  /**
   * Annotation contexts in configured order — the ring the context-cycling
   * shortcuts step through. Omit (or pass an empty array) to disable cycling.
   */
  readonly contexts?: readonly AnnotationContext[] | undefined;
  readonly activeContextId?: AnnotationContextId | null | undefined;
}

/**
 * Cell-selection shortcut names, in cell-index order: `GRID_CELL_SHORTCUTS[i]`
 * selects cell `i`.
 */
const GRID_CELL_SHORTCUTS = [
  'gridCell1',
  'gridCell2',
  'gridCell3',
  'gridCell4',
  'gridCell5',
  'gridCell6',
  'gridCell7',
  'gridCell8',
  'gridCell9',
] as const satisfies readonly (keyof KeyboardShortcutMap)[];

/** The cell a grid-cell shortcut key selects, or -1 if `key` is not one. */
function gridCellShortcutIndex(key: string, shortcuts: KeyboardShortcutMap): number {
  return GRID_CELL_SHORTCUTS.findIndex((name) => key === shortcuts[name]);
}

/**
 * Pure function that maps a keyboard event to zero or more actions.
 * Returns an empty array if the key doesn't match any shortcut, or if the
 * shortcut it matches has nothing to do in the current state.
 *
 * The caller is responsible for:
 * 1. Checking `shouldSkipKeyboardShortcut` (and any host predicate)
 * 2. Passing the event to activeToolKeyHandler first
 * 3. Dispatching the returned actions
 */
export function mapKeyEventToActions(
  key: string,
  shiftKey: boolean,
  shortcuts: KeyboardShortcutMap,
  state: KeyboardMappingState,
  constraintStatus: ConstraintStatus,
): readonly (UIAction | AnnotationAction | ContextAction)[] {
  const keyLower = key.toLowerCase();
  const actions: (UIAction | AnnotationAction | ContextAction)[] = [];
  const gridCellIndex = gridCellShortcutIndex(key, shortcuts);

  // View Transforms (Shift+Key)
  if (shiftKey && keyLower === shortcuts.rotateCW.toLowerCase()) {
    actions.push({ type: 'ROTATE_CW', payload: { cellIndex: state.activeCellIndex } });
  } else if (shiftKey && keyLower === shortcuts.rotateCCW.toLowerCase()) {
    actions.push({ type: 'ROTATE_CCW', payload: { cellIndex: state.activeCellIndex } });
  } else if (shiftKey && keyLower === shortcuts.flipHorizontal.toLowerCase()) {
    actions.push({ type: 'FLIP_H', payload: { cellIndex: state.activeCellIndex } });
  } else if (shiftKey && keyLower === shortcuts.flipVertical.toLowerCase()) {
    actions.push({ type: 'FLIP_V', payload: { cellIndex: state.activeCellIndex } });
  } else if (shiftKey && keyLower === shortcuts.toggleNegative.toLowerCase()) {
    actions.push({ type: 'TOGGLE_NEGATIVE', payload: { cellIndex: state.activeCellIndex } });
  } else if (shiftKey && keyLower === shortcuts.increaseExposure.toLowerCase()) {
    actions.push({ type: 'INCREASE_EXPOSURE', payload: { cellIndex: state.activeCellIndex } });
  } else if (shiftKey && keyLower === shortcuts.decreaseExposure.toLowerCase()) {
    actions.push({ type: 'DECREASE_EXPOSURE', payload: { cellIndex: state.activeCellIndex } });
  } else if (shiftKey && keyLower === shortcuts.increaseContrast.toLowerCase()) {
    actions.push({ type: 'INCREASE_CONTRAST', payload: { cellIndex: state.activeCellIndex } });
  } else if (shiftKey && keyLower === shortcuts.decreaseContrast.toLowerCase()) {
    actions.push({ type: 'DECREASE_CONTRAST', payload: { cellIndex: state.activeCellIndex } });
  } else if (key === shortcuts.resetView || (shiftKey && keyLower === '0')) {
    actions.push({ type: 'RESET_VIEW', payload: { cellIndex: state.activeCellIndex } });
  }

  // Tools
  else if (!shiftKey && keyLower === shortcuts.selectTool.toLowerCase()) {
    actions.push({ type: 'SET_ACTIVE_TOOL', payload: 'select' });
  } else if (!shiftKey && keyLower === shortcuts.rectangleTool.toLowerCase()) {
    if (constraintStatus.rectangle.enabled)
      actions.push({ type: 'SET_ACTIVE_TOOL', payload: 'rectangle' });
  } else if (!shiftKey && keyLower === shortcuts.circleTool.toLowerCase()) {
    if (constraintStatus.circle.enabled)
      actions.push({ type: 'SET_ACTIVE_TOOL', payload: 'circle' });
  } else if (!shiftKey && keyLower === shortcuts.lineTool.toLowerCase()) {
    if (constraintStatus.line.enabled) actions.push({ type: 'SET_ACTIVE_TOOL', payload: 'line' });
  } else if (!shiftKey && keyLower === shortcuts.pointTool.toLowerCase()) {
    if (constraintStatus.point.enabled) actions.push({ type: 'SET_ACTIVE_TOOL', payload: 'point' });
  } else if (!shiftKey && keyLower === shortcuts.polylineTool.toLowerCase()) {
    if (constraintStatus.polyline.enabled)
      actions.push({ type: 'SET_ACTIVE_TOOL', payload: 'polyline' });
  } else if (!shiftKey && keyLower === shortcuts.freeHandPathTool.toLowerCase()) {
    if (constraintStatus.freeHandPath.enabled)
      actions.push({ type: 'SET_ACTIVE_TOOL', payload: 'freeHandPath' });
  } else if (!shiftKey && keyLower === shortcuts.segmentationBrushTool.toLowerCase()) {
    if (constraintStatus.segmentationBrush.enabled)
      actions.push({ type: 'SET_ACTIVE_TOOL', payload: 'segmentationBrush' });
  }

  // New mask: only the brush has one, and it keeps the brush either way.
  // At the context's limit it does nothing, as the button is disabled there:
  // the selected mask is what keeps the brush enabled, and deselecting it
  // switched the brush off — the opposite of what the key is for.
  else if (
    !shiftKey &&
    state.activeTool === 'segmentationBrush' &&
    keyLower === shortcuts.newMask.toLowerCase()
  ) {
    if (
      state.selectedAnnotationId !== null &&
      canAddAnnotation(constraintStatus, 'segmentationBrush')
    ) {
      actions.push({ type: 'SET_SELECTED_ANNOTATION', payload: null });
    }
  }

  // Cancel / Escape
  else if (key === shortcuts.cancel) {
    if (state.selectedAnnotationId !== null) {
      actions.push({ type: 'SET_SELECTED_ANNOTATION', payload: null });
    } else {
      actions.push({ type: 'SET_ACTIVE_TOOL', payload: null });
    }
  }

  // Delete
  else if (key === shortcuts.delete || key === shortcuts.deleteAlt) {
    const readOnly =
      state.selectedAnnotationContextId !== undefined &&
      state.selectedAnnotationContextId !== state.activeContextId;
    const hidden = state.isSelectedAnnotationShown === false;
    if (state.selectedAnnotationId && state.activeImageId && !readOnly && !hidden) {
      actions.push({
        type: 'DELETE_ANNOTATION',
        payload: { id: state.selectedAnnotationId, imageId: state.activeImageId },
      });
      actions.push({ type: 'SET_SELECTED_ANNOTATION', payload: null });
    }
  }

  // Grid Cells. The digit names a fixed index, so on a smaller grid it can name
  // a cell that does not exist — hence the screen against the current grid.
  //
  // Screened, not clamped, deliberately the opposite of `SET_ACTIVE_CELL`: a
  // programmatic caller wants a usable index back, but jumping to cell 0
  // because the user pressed `9` is a surprise.
  else if (gridCellIndex >= 0) {
    if (gridCellIndex < getGridCellCount(state)) {
      actions.push({ type: 'SET_ACTIVE_CELL', payload: gridCellIndex });
    }
  }
  // Grid Columns
  else if (
    key === shortcuts.increaseGridColumns ||
    (shortcuts.increaseGridColumns === '=' && key === '+')
  ) {
    if (state.gridColumns < MAX_GRID_SIZE.columns) {
      actions.push({
        type: 'SET_GRID_DIMENSIONS',
        payload: { columns: state.gridColumns + 1, rows: state.gridRows },
      });
    }
  } else if (key === shortcuts.decreaseGridColumns) {
    if (state.gridColumns > 1) {
      actions.push({
        type: 'SET_GRID_DIMENSIONS',
        payload: { columns: state.gridColumns - 1, rows: state.gridRows },
      });
    }
  }

  // Grid Rows
  else if (key === shortcuts.increaseGridRows) {
    if (state.gridRows < MAX_GRID_SIZE.rows) {
      actions.push({
        type: 'SET_GRID_DIMENSIONS',
        payload: { columns: state.gridColumns, rows: state.gridRows + 1 },
      });
    }
  } else if (key === shortcuts.decreaseGridRows) {
    if (state.gridRows > 1) {
      actions.push({
        type: 'SET_GRID_DIMENSIONS',
        payload: { columns: state.gridColumns, rows: state.gridRows - 1 },
      });
    }
  }

  // Annotation context cycling. The shifted variants of the default `.` / `,`
  // bindings are accepted too, mirroring the `=` / `+` grid-column handling.
  else if (
    key === shortcuts.nextContext ||
    (shortcuts.nextContext === '.' && key === '>') ||
    key === shortcuts.previousContext ||
    (shortcuts.previousContext === ',' && key === '<')
  ) {
    const direction =
      key === shortcuts.nextContext || key === '>' ? ('next' as const) : ('previous' as const);
    const activeContextId = state.activeContextId ?? null;
    const nextContextId = getCycledContextId(
      state.contexts ?? [],
      activeContextId,
      direction,
      state.activeImageId,
    );
    // Skip the dispatch when the ring is empty or has a single entry — a
    // no-op write would still bust every downstream memo.
    // The active tool is deliberately left alone: `useAnnotationTool` already
    // re-checks `constraintStatus` at draw time, so a tool the new context
    // disallows is rejected there and shown disabled in the toolbar.
    if (nextContextId !== null && nextContextId !== activeContextId) {
      actions.push({ type: 'SET_ACTIVE_CONTEXT', payload: nextContextId });
    }
  }

  return actions;
}
