import type { AnnotationId } from '@osdlabel/annotation';
import type { AnnotationState, CellTransform, ImageId } from '@osdlabel/viewer-api';
import {
  createInitialAnnotationState,
  createInitialContextState,
  createInitialUIState,
  type OsdAnnotation,
  type OsdFields,
} from 'osdlabel';
import { castDraft, produce } from 'immer';
import { createActions } from './actions.js';
import {
  createAnnotatorStore as createStateStore,
  type AnnotatorStore as StateStore,
  type AnnotatorStoreReader,
} from './annotator-store.js';

/** Every write a host or a component can make. */
export type AnnotatorActions = ReturnType<typeof createActions>;

export interface CreateAnnotatorStoreOptions {
  /** Annotations the store starts with. Read once. */
  readonly initialAnnotations?: Record<ImageId, Record<AnnotationId, OsdAnnotation>> | undefined;
  /** The transform a cell starts at, and resets to. Called afresh by the actions. */
  readonly getInitialCellTransform?:
    | ((imageId: ImageId) => Partial<CellTransform> | undefined)
    | undefined;
}

declare const annotatorStoreBrand: unique symbol;

/** Annotator state a host creates and owns. Opaque: only `createAnnotatorStore` makes one. */
export interface AnnotatorStore extends AnnotatorStoreReader {
  readonly [annotatorStoreBrand]: 'react';
  /** The only way to write. */
  readonly actions: AnnotatorActions;
}

/** What the provider needs and a host must not see. */
export interface AnnotatorStoreInternals {
  readonly state: StateStore;
  readonly getInitialCellTransform: (imageId: ImageId) => Partial<CellTransform> | undefined;
  /** Providers mounted on this store now. */
  mounts: number;
}

const internalsOf = new WeakMap<object, AnnotatorStoreInternals>();

/** A class, as in Solid, so Immer and other draft or proxy libraries leave it alone. */
class ReactAnnotatorStore {
  constructor(fields: Omit<AnnotatorStore, typeof annotatorStoreBrand>) {
    Object.assign(this, fields);
    Object.freeze(this);
  }
}

/** The initial annotation state, holding `initialAnnotations` if any were given. */
function seedAnnotationState(
  initialAnnotations: CreateAnnotatorStoreOptions['initialAnnotations'],
): AnnotationState<OsdFields> {
  const initial = createInitialAnnotationState();
  if (!initialAnnotations) return initial;
  return produce(initial, (draft) => {
    for (const [imageId, annMap] of Object.entries(initialAnnotations)) {
      draft.byImage[imageId as ImageId] = castDraft({ ...annMap });
    }
    draft.changeCounter += 1;
  });
}

/** Creates annotator state outside any provider. */
export function createAnnotatorStore(options: CreateAnnotatorStoreOptions = {}): AnnotatorStore {
  const state = createStateStore({
    annotationState: seedAnnotationState(options.initialAnnotations),
    uiState: createInitialUIState(),
    contextState: createInitialContextState(),
  });
  const getInitialCellTransform = (imageId: ImageId) => options.getInitialCellTransform?.(imageId);
  const store = new ReactAnnotatorStore({
    getSnapshot: state.getSnapshot,
    subscribe: state.subscribe,
    getConstraintStatus: state.getConstraintStatus,
    actions: createActions(
      state.dispatchAnnotation,
      state.dispatchUI,
      state.dispatchContext,
      () => state.getSnapshot().contextState,
      () => state.getSnapshot().uiState,
      () => state.getSnapshot().annotationState,
      getInitialCellTransform,
    ),
  }) as unknown as AnnotatorStore;
  internalsOf.set(store, { state, getInitialCellTransform, mounts: 0 });
  return store;
}

/** The internals of a store this package made; throws for anything else. */
export function getAnnotatorStoreInternals(store: AnnotatorStore): AnnotatorStoreInternals {
  const internals = internalsOf.get(store);
  if (!internals) {
    throw new TypeError(
      'The `store` prop must be a store made by createAnnotatorStore() from this copy of @osdlabel/react. ' +
        'A store from @osdlabel/solid, a copy of a store, or a hand-made object does not work.',
    );
  }
  return internals;
}
