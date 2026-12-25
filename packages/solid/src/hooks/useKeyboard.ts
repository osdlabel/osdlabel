import { onMount, onCleanup, type Accessor } from 'solid-js';
import { useAnnotator, type ActiveToolKeyHandlerRef } from '../state/annotator-context.js';
import { useConstraints } from './useConstraints.js';
import type { KeyboardShortcutMap } from '@osdlabel/viewer-api';
import {
  mapKeyEventToActions,
  shouldSkipKeyboardShortcut,
  MAX_GRID_SIZE,
  DEFAULT_KEYBOARD_SHORTCUTS,
} from 'osdlabel/core';
import { shouldSuppressEscapeKey } from 'osdlabel/fullscreen';
import type { AnnotationAction, ContextAction, UIAction } from 'osdlabel';

export { MAX_GRID_SIZE, DEFAULT_KEYBOARD_SHORTCUTS };

/**
 * @param shortcuts The key bindings, or a getter for them. A getter is read on
 *   every keypress, so the bindings can change while the listener stays put.
 */
export function useKeyboard(
  shortcuts: KeyboardShortcutMap | Accessor<KeyboardShortcutMap>,
  activeToolKeyHandlerRef: ActiveToolKeyHandlerRef,
  shouldSkipTargetPredicate?: (target: HTMLElement) => boolean,
) {
  const { actions, uiState, annotationState, contextState, activeImageId, constraintStatus } =
    useAnnotator();
  const { isToolEnabled: _isToolEnabled } = useConstraints();

  const handleKeyDown = (e: KeyboardEvent) => {
    // While the browser is displaying an element fullscreen it consumes Escape
    // to exit, and that cannot be prevented. Acting on it here too would make
    // one keypress do two unrelated things — see shouldSuppressEscapeKey. This
    // must come before the tool key handler so the polyline, freehand, and
    // vertex-editor Escape branches are covered as well.
    if (shouldSuppressEscapeKey(e.key)) return;

    // Leave the key to the focused element when it owns it: text entry owns
    // every key; a focused button, <summary> or <select> owns Enter and Space;
    // a link owns Enter (#189, #205). Then the host's own predicate.
    const target = e.target as HTMLElement;
    if (shouldSkipKeyboardShortcut(target, e.key) || shouldSkipTargetPredicate?.(target)) {
      return;
    }

    if (activeToolKeyHandlerRef.handler) {
      const consumed = activeToolKeyHandlerRef.handler(e);
      if (consumed) return;
    }

    const imageId = activeImageId();
    const selectedId = uiState.selectedAnnotationId;
    const mappedActions = mapKeyEventToActions(
      e.key,
      e.shiftKey,
      typeof shortcuts === 'function' ? shortcuts() : shortcuts,
      {
        activeTool: uiState.activeTool,
        activeCellIndex: uiState.activeCellIndex,
        gridColumns: uiState.gridColumns,
        gridRows: uiState.gridRows,
        selectedAnnotationId: selectedId,
        selectedAnnotationContextId:
          imageId !== undefined && selectedId !== null
            ? annotationState.byImage[imageId]?.[selectedId]?.contextId
            : undefined,
        activeImageId: imageId,
        contexts: contextState.contexts,
        activeContextId: contextState.activeContextId,
      },
      constraintStatus(),
    );

    for (const action of mappedActions) {
      dispatchAction(actions, action);
    }
  };

  // The cleanup is registered in here, not beside it: on a server `onMount`
  // never runs but `onCleanup` does, and there is no `window` to clean up.
  onMount(() => {
    window.addEventListener('keydown', handleKeyDown);
    onCleanup(() => window.removeEventListener('keydown', handleKeyDown));
  });
}

function dispatchAction(
  actions: ReturnType<typeof import('../state/actions.js').createActions>,
  action: UIAction | AnnotationAction | ContextAction,
): void {
  switch (action.type) {
    case 'SET_ACTIVE_CONTEXT':
      actions.setActiveContext(action.payload);
      break;
    case 'SET_ACTIVE_TOOL':
      actions.setActiveTool(action.payload);
      break;
    case 'SET_ACTIVE_CELL':
      actions.setActiveCell(action.payload);
      break;
    case 'SET_SELECTED_ANNOTATION':
      actions.setSelectedAnnotation(action.payload);
      break;
    case 'SET_GRID_DIMENSIONS':
      actions.setGridDimensions(action.payload.columns, action.payload.rows);
      break;
    case 'ROTATE_CW':
      actions.rotateActiveImageCW();
      break;
    case 'ROTATE_CCW':
      actions.rotateActiveImageCCW();
      break;
    case 'FLIP_H':
      actions.flipActiveImageH();
      break;
    case 'FLIP_V':
      actions.flipActiveImageV();
      break;
    case 'TOGGLE_NEGATIVE':
      actions.toggleActiveImageNegative();
      break;
    case 'INCREASE_EXPOSURE':
      actions.increaseActiveImageExposure();
      break;
    case 'DECREASE_EXPOSURE':
      actions.decreaseActiveImageExposure();
      break;
    case 'INCREASE_CONTRAST':
      actions.increaseActiveImageContrast();
      break;
    case 'DECREASE_CONTRAST':
      actions.decreaseActiveImageContrast();
      break;
    case 'RESET_VIEW':
      actions.resetActiveImageView();
      break;
    case 'DELETE_ANNOTATION':
      actions.deleteAnnotation(action.payload.id, action.payload.imageId);
      break;
    default:
      break;
  }
}
