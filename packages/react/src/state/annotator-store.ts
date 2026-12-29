import type { AnnotationId } from '@osdlabel/annotation';
import type { AnnotationState, CellTransform, ImageId } from '@osdlabel/viewer-api';
import type { OsdAnnotation, OsdFields } from 'osdlabel';
import {
  createInitialAnnotationState,
  createInitialContextState,
  createInitialUIState,
} from 'osdlabel/core';
import { createAnnotatorLifecycle, type AnnotatorLifecycle } from 'osdlabel/annotator-lifecycle';
import { castDraft, produce } from 'immer';
import { createActions } from './actions.js';
import { createStateStore, type AnnotatorStoreReader, type StateStore } from './state-store.js';

/**
 * Every write a host or a component can make: `useAnnotator().actions`, and
 * `actions` of a store made with {@link createAnnotatorStore}.
 */
export type AnnotatorActions = ReturnType<typeof createActions>;

/** Options of {@link createAnnotatorStore}. */
export interface CreateAnnotatorStoreOptions {
  /** Annotations the store starts with. Read once, when the store is created. */
  readonly initialAnnotations?: Record<ImageId, Record<AnnotationId, OsdAnnotation>> | undefined;
  /**
   * The transform a cell starts at when it is given an image, and the one a
   * view reset returns it to; see
   * `getInitialCellTransform` of `AnnotatorProviderProps`. The store takes it
   * instead of the annotator, because its actions need it with no annotator
   * mounted too. The function is fixed for the store's life; what it returns
   * may change, since it is called afresh each time.
   */
  readonly getInitialCellTransform?:
    | ((imageId: ImageId) => Partial<CellTransform> | undefined)
    | undefined;
}

declare const annotatorStoreBrand: unique symbol;

/**
 * Annotator state that the host creates and owns, with
 * {@link createAnnotatorStore}, and hands to `<Annotator store={…}>` or
 * `<AnnotatorProvider store={…}>`.
 *
 * It can be read and written with or without an annotator showing it, and
 * keeps its state when the annotator unmounts. There is nothing to dispose of.
 *
 * Opaque: only `createAnnotatorStore` makes one. A copy, a hand-made object or
 * a store of the Solid binding is refused with a `TypeError`.
 */
export interface AnnotatorStore extends AnnotatorStoreReader {
  /** @internal */
  readonly [annotatorStoreBrand]: 'react';
  /**
   * The only way to write. The same object as `useAnnotator().actions` under a
   * provider given this store.
   */
  readonly actions: AnnotatorActions;
}

/**
 * What the provider needs of a store and a host must not see.
 *
 * @internal
 */
export interface AnnotatorStoreInternals {
  readonly state: StateStore;
  readonly getInitialCellTransform: (imageId: ImageId) => Partial<CellTransform> | undefined;
  /**
   * Tells the tools of whichever provider shows the store that `loadAnnotations`
   * is replacing its annotations. The store's, since a host may load with none.
   */
  readonly replacement: Pick<AnnotatorLifecycle, 'onAnnotationsReplace' | 'replaceAnnotations'>;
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

/**
 * Creates the state of an annotator, for a host to own and pass as `store`.
 *
 * Use it to load or save annotations from outside the annotator, to keep the
 * state while the annotator is unmounted, or to test host logic with no viewer:
 * it needs no DOM, imported from `@osdlabel/react/state`.
 *
 * Create one per mount or per request, for example in a `useState`
 * initializer, not in render and not in a module a server shares between
 * requests.
 *
 * ```tsx
 * const [store] = useState(() => createAnnotatorStore({ initialAnnotations }));
 * return (
 *   <>
 *     <button onClick={() => save(serialize(store.getSnapshot().annotationState))}>Save</button>
 *     <Annotator store={store} images={images} contexts={contexts} />
 *   </>
 * );
 * ```
 */
export function createAnnotatorStore(options: CreateAnnotatorStoreOptions = {}): AnnotatorStore {
  const { initialAnnotations } = options;
  const getInitialCellTransform = options.getInitialCellTransform ?? (() => undefined);
  const state = createStateStore({
    annotationState: seedAnnotationState(initialAnnotations),
    uiState: createInitialUIState(),
    contextState: createInitialContextState(),
  });
  const replacement: AnnotatorStoreInternals['replacement'] = createAnnotatorLifecycle();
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
      replacement.replaceAnnotations,
    ),
  }) as unknown as AnnotatorStore;
  internalsOf.set(store, { state, getInitialCellTransform, replacement, mounts: 0 });
  return store;
}

/**
 * The internals of a store this package made; throws for anything else.
 *
 * @internal
 */
export function getAnnotatorStoreInternals(store: AnnotatorStore): AnnotatorStoreInternals {
  const internals = internalsOf.get(store);
  if (!internals) {
    throw new TypeError(
      'osdlabel: `store` must be the object createAnnotatorStore() from @osdlabel/react returned. ' +
        'A store from @osdlabel/solid or from another copy of @osdlabel/react, a copy of a store ' +
        'and a hand-made object do not work.',
    );
  }
  return internals;
}
