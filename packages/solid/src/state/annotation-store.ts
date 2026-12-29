import { createStore } from 'solid-js/store';
import type { AnnotationState } from '@osdlabel/viewer-api';
import type { OsdFields } from 'osdlabel';
import { createInitialAnnotationState } from 'osdlabel/core';

/**
 * @deprecated Use `createAnnotatorStore`, which makes one store with all of an annotator's
 *   state and its actions, and which `<Annotator store={…}>` accepts.
 */
export function createAnnotationStore() {
  const [state, setState] = createStore<AnnotationState<OsdFields>>(createInitialAnnotationState());
  return { state, setState };
}
