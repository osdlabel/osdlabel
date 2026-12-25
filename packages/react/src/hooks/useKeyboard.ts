import { useEffect, useCallback } from 'react';
import type { AnnotationId } from '@osdlabel/annotation';
import type { KeyboardShortcutMap, ImageId, UIState } from '@osdlabel/viewer-api';
import type {
  AnnotationContextId,
  ConstraintStatus,
  ContextState,
} from '@osdlabel/annotation-context';
import {
  mapKeyEventToActions,
  shouldSkipKeyboardShortcut,
  DEFAULT_KEYBOARD_SHORTCUTS,
  MAX_GRID_SIZE,
} from 'osdlabel/core';
import { shouldSuppressEscapeKey } from 'osdlabel/fullscreen';
import type { AnnotationAction, ContextAction, UIAction } from 'osdlabel';
import type { ActiveToolKeyHandlerRef } from '../state/annotator-context.js';
import type { createActions } from '../state/actions.js';

export { MAX_GRID_SIZE, DEFAULT_KEYBOARD_SHORTCUTS };

/**
 * @param getAnnotationContextId The context an annotation belongs to. Given it,
 *   the delete shortcuts leave a selected annotation of another context than
 *   the active one alone, as the provider's own keyboard handling does. Must be
 *   stable: a new function subscribes the listener again.
 */
export function useKeyboard(
  shortcuts: KeyboardShortcutMap,
  activeToolKeyHandlerRef: ActiveToolKeyHandlerRef,
  actions: ReturnType<typeof createActions>,
  uiState: UIState,
  contextState: ContextState,
  activeImageId: ImageId | undefined,
  constraintStatus: ConstraintStatus,
  shouldSkipTargetPredicate?: (target: HTMLElement) => boolean,
  getAnnotationContextId?: (id: AnnotationId, imageId: ImageId) => AnnotationContextId | undefined,
) {
  const handleKeyDown = useCallback(
    (e: KeyboardEvent) => {
      // While the browser is displaying an element fullscreen it consumes
      // Escape to exit, and that cannot be prevented. Acting on it here too
      // would make one keypress do two unrelated things — see
      // shouldSuppressEscapeKey. This must come before the tool key handler so
      // the polyline, freehand, and vertex-editor Escape branches are covered
      // as well.
      if (shouldSuppressEscapeKey(e.key)) return;

      // Leave the key to the focused element when it owns it: text entry owns
      // every key; a focused button, <summary> or <select> owns Enter and
      // Space; a link owns Enter (#189, #205). Then the host's own predicate.
      const target = e.target as HTMLElement;
      if (shouldSkipKeyboardShortcut(target, e.key) || shouldSkipTargetPredicate?.(target)) {
        return;
      }

      if (activeToolKeyHandlerRef.handler) {
        const consumed = activeToolKeyHandlerRef.handler(e);
        if (consumed) return;
      }

      const mappedActions = mapKeyEventToActions(
        e.key,
        e.shiftKey,
        shortcuts,
        {
          activeTool: uiState.activeTool,
          activeCellIndex: uiState.activeCellIndex,
          gridColumns: uiState.gridColumns,
          gridRows: uiState.gridRows,
          selectedAnnotationId: uiState.selectedAnnotationId,
          selectedAnnotationContextId:
            activeImageId !== undefined && uiState.selectedAnnotationId !== null
              ? getAnnotationContextId?.(uiState.selectedAnnotationId, activeImageId)
              : undefined,
          activeImageId,
          contexts: contextState.contexts,
          activeContextId: contextState.activeContextId,
        },
        constraintStatus,
      );

      for (const action of mappedActions) {
        dispatchAction(actions, action);
      }
    },
    [
      shortcuts,
      activeToolKeyHandlerRef,
      actions,
      uiState,
      // Depend on the two fields actually read rather than the whole
      // contextState, so a `displayedContextIds` change doesn't resubscribe.
      contextState.contexts,
      contextState.activeContextId,
      activeImageId,
      constraintStatus,
      shouldSkipTargetPredicate,
      getAnnotationContextId,
    ],
  );

  useEffect(() => {
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [handleKeyDown]);
}

function dispatchAction(
  actions: ReturnType<typeof createActions>,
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
