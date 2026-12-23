import { untrack, type Accessor } from 'solid-js';
import { produce, type SetStoreFunction } from 'solid-js/store';
import type { AnnotationId } from '@osdlabel/annotation';
import type { AnnotationState, CellTransform, ImageId, UIState } from '@osdlabel/viewer-api';
import type { ConstraintStatus, ContextState } from '@osdlabel/annotation-context';
import { computeConstraintStatus, type OsdAnnotation, type OsdFields } from 'osdlabel';
import { createAnnotationStore } from './annotation-store.js';
import { createUIStore } from './ui-store.js';
import { createContextStore } from './context-store.js';
import { createActions } from './actions.js';

/** Every write a host or a component can make. */
export type AnnotatorActions = ReturnType<typeof createActions>;

export interface CreateAnnotatorStoreOptions {
  /** Annotations the store starts with. Read once. */
  readonly initialAnnotations?: Record<ImageId, Record<AnnotationId, OsdAnnotation>> | undefined;
  /** The transform a cell starts at, and resets to. Called afresh, untracked, by the actions. */
  readonly getInitialCellTransform?:
    | ((imageId: ImageId) => Partial<CellTransform> | undefined)
    | undefined;
}

declare const annotatorStoreBrand: unique symbol;

/**
 * Annotator state a host creates and owns. Opaque: only `createAnnotatorStore`
 * makes one. It owns no computation, so there is nothing to dispose.
 */
export interface AnnotatorStore {
  readonly [annotatorStoreBrand]: 'solid';
  readonly annotationState: AnnotationState<OsdFields>;
  readonly uiState: UIState;
  readonly contextState: ContextState;
  /** Derived on read; tracked when read inside a tracking scope. */
  readonly constraintStatus: Accessor<ConstraintStatus>;
  /** The only way to write. */
  readonly actions: AnnotatorActions;
}

/** What the provider needs and a host must not see. */
export interface AnnotatorStoreInternals {
  readonly getInitialCellTransform: (imageId: ImageId) => Partial<CellTransform> | undefined;
  /** Providers mounted on this store now. */
  mounts: number;
}

const internalsOf = new WeakMap<object, AnnotatorStoreInternals>();

/**
 * A class, not a literal, so `createStore({ annotator: store })` leaves it
 * alone: Solid wraps plain objects in a proxy, which the WeakMap would not know.
 */
class SolidAnnotatorStore {
  constructor(fields: Omit<AnnotatorStore, typeof annotatorStoreBrand>) {
    Object.assign(this, fields);
    Object.freeze(this);
  }
}

/** The active image's constraint status, keyed on everything it can depend on. */
export function createConstraintReader(
  contextState: ContextState,
  annotationState: AnnotationState<OsdFields>,
  uiState: UIState,
): Accessor<ConstraintStatus> {
  let key: readonly unknown[] | undefined;
  let status: ConstraintStatus | undefined;
  return () => {
    // Read before the comparison, so a caller's tracking scope subscribes to
    // them whether or not the cache answers. `changeCounter` moves on every
    // annotation write, so it stands for the whole annotation tree.
    const imageId = uiState.gridAssignments[uiState.activeCellIndex];
    const selected = uiState.selectedAnnotationId;
    const next = [
      contextState.contexts,
      contextState.activeContextId,
      annotationState.changeCounter,
      imageId,
      selected,
    ];
    if (status !== undefined && key !== undefined && next.every((v, i) => v === key![i])) {
      return status;
    }
    status = untrack(() =>
      computeConstraintStatus(contextState, annotationState, imageId, selected),
    );
    key = next;
    return status;
  };
}

function seed(
  setState: SetStoreFunction<AnnotationState<OsdFields>>,
  initial: NonNullable<CreateAnnotatorStoreOptions['initialAnnotations']>,
): void {
  setState(
    produce((state) => {
      for (const [imageId, annMap] of Object.entries(initial)) {
        state.byImage[imageId as ImageId] = { ...annMap };
      }
      state.changeCounter += 1;
    }),
  );
}

/** Creates annotator state outside any provider. Works at any scope, with or without an owner. */
export function createAnnotatorStore(options: CreateAnnotatorStoreOptions = {}): AnnotatorStore {
  const { state: annotationState, setState: setAnnotationState } = createAnnotationStore();
  const { state: uiState, setState: setUIState } = createUIStore();
  const { state: contextState, setState: setContextState } = createContextStore();
  const getInitialCellTransform = (imageId: ImageId) => options.getInitialCellTransform?.(imageId);

  if (options.initialAnnotations) seed(setAnnotationState, options.initialAnnotations);

  const store = new SolidAnnotatorStore({
    annotationState,
    uiState,
    contextState,
    constraintStatus: createConstraintReader(contextState, annotationState, uiState),
    actions: createActions(
      setAnnotationState,
      setUIState,
      setContextState,
      contextState,
      uiState,
      annotationState,
      getInitialCellTransform,
    ),
  }) as unknown as AnnotatorStore;
  internalsOf.set(store, { getInitialCellTransform, mounts: 0 });
  return store;
}

/** The internals of a store this package made; throws for anything else. */
export function getAnnotatorStoreInternals(store: AnnotatorStore): AnnotatorStoreInternals {
  const internals = internalsOf.get(store);
  if (!internals) {
    throw new TypeError(
      'The `store` prop must be a store made by createAnnotatorStore() from this copy of @osdlabel/solid. ' +
        'A store from @osdlabel/react, a copy of a store, or a hand-made object does not work.',
    );
  }
  return internals;
}
