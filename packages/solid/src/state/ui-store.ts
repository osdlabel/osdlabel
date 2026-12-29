import { createStore } from 'solid-js/store';
import type { UIState } from '@osdlabel/viewer-api';
import { createInitialUIState } from 'osdlabel/core';

/**
 * @deprecated Use `createAnnotatorStore`, which makes one store with all of an annotator's
 *   state and its actions, and which `<Annotator store={…}>` accepts.
 */
export function createUIStore() {
  const [state, setState] = createStore<UIState>(createInitialUIState());
  return { state, setState };
}
