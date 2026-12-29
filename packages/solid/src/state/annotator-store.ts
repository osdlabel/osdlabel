import { getListener, untrack, type Accessor } from 'solid-js';
import { produce, unwrap } from 'solid-js/store';
import type { AnnotationId } from '@osdlabel/annotation';
import type { AnnotationState, CellTransform, ImageId, UIState } from '@osdlabel/viewer-api';
import type { ConstraintStatus, ContextState } from '@osdlabel/annotation-context';
import type { OsdAnnotation, OsdFields } from 'osdlabel';
import { computeConstraintStatus } from 'osdlabel/core';
import { createAnnotatorLifecycle, type AnnotatorLifecycle } from 'osdlabel/annotator-lifecycle';
import { writeAnnotations } from 'osdlabel/state-writes';
import { createAnnotationStore } from './annotation-store.js';
import { createUIStore } from './ui-store.js';
import { createContextStore } from './context-store.js';
import { createActions } from './actions.js';
import { writeOptions } from './store-raw.js';

/**
 * Every write a host or a component can make: `useAnnotator().actions`, and
 * `actions` of a store made with {@link createAnnotatorStore}.
 */
export type AnnotatorActions = ReturnType<typeof createActions>;

/** Options of {@link createAnnotatorStore}. */
export interface CreateAnnotatorStoreOptions {
  /**
   * Annotations the store starts with. Read once, when the store is created. A
   * copy is kept; the object stays yours.
   */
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
 * keeps its state when the annotator unmounts. It holds no computation, so it
 * needs no owner and there is nothing to dispose of.
 *
 * The three states are Solid stores: read one in a component or an effect to
 * follow it. Code outside any component follows it in a root of its own:
 *
 * ```ts
 * const stop = createRoot((dispose) => {
 *   createEffect(() => badge.textContent = String(store.annotationState.changeCounter));
 *   return dispose;
 * });
 * ```
 *
 * Opaque: only `createAnnotatorStore` makes one. A copy, a hand-made object or
 * a store of the React binding is refused with a `TypeError`.
 */
export interface AnnotatorStore {
  /** @internal */
  readonly [annotatorStoreBrand]: 'solid';
  readonly annotationState: AnnotationState<OsdFields>;
  readonly uiState: UIState;
  readonly contextState: ContextState;
  /**
   * The constraint status as of the latest write. Read in a tracking scope, it
   * follows everything the status is computed from, so the scope also runs again
   * for writes that leave the status as it was, such as a new label or another
   * selection. The status is then the same object as before.
   *
   * Computed on each read: outside `useAnnotator()`, whose status is a memo, share
   * one `createMemo(store.constraintStatus)`, which also keeps those runs away.
   */
  readonly constraintStatus: Accessor<ConstraintStatus>;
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

/**
 * A class, not a literal, so `createStore({ annotator: store })` leaves it
 * alone: Solid wraps plain objects in a proxy, which `internalsOf` would not
 * know.
 */
class SolidAnnotatorStore {
  constructor(fields: Omit<AnnotatorStore, typeof annotatorStoreBrand>) {
    Object.assign(this, fields);
    Object.freeze(this);
  }
}

/**
 * The active image's constraint status, computed on every read, in the reader's
 * own tracking scope.
 *
 * Not cached on the state's identities or its `changeCounter`: contexts a
 * host passes from a Solid store of its own share its signals, so the host can
 * change a tool's limit, say, with no action called. Only the
 * computation itself reads everything it depends on. And not a memo: made
 * outside a component one would need a root, and someone to dispose of it, or it
 * would stop updating with the component it was first read in.
 */
function createConstraintReader(
  contextState: ContextState,
  annotationState: AnnotationState<OsdFields>,
  uiState: UIState,
): Accessor<ConstraintStatus> {
  let last: ConstraintStatus | undefined;
  return () => {
    // With nobody to subscribe, read the plain objects behind the stores, which
    // is far cheaper. All three or none: under a pending transition a store still
    // answers with the values from before it, and the plain objects do not.
    const tracked = getListener() !== null;
    const ui = tracked ? uiState : unwrap(uiState);
    const next = computeConstraintStatus(
      tracked ? contextState : unwrap(contextState),
      tracked ? annotationState : unwrap(annotationState),
      ui.gridAssignments[ui.activeCellIndex],
      ui.selectedAnnotationId,
    );
    // The same object for the same answer, for a host that compares or keys on it.
    if (last === undefined || !isSameStatus(last, next)) last = next;
    return last;
  };
}

function isSameStatus(a: ConstraintStatus, b: ConstraintStatus): boolean {
  return (Object.keys(b) as (keyof ConstraintStatus)[]).every(
    (type) =>
      a[type].enabled === b[type].enabled &&
      a[type].currentCount === b[type].currentCount &&
      a[type].maxCount === b[type].maxCount,
  );
}

/**
 * Creates the state of an annotator, for a host to own and pass as `store`.
 *
 * Use it to load or save annotations from outside the annotator, to keep the
 * state while the annotator is unmounted, or to test host logic with no viewer:
 * it needs no DOM, imported from `@osdlabel/solid/state`.
 *
 * Create one per mount or per request, for example in a component's body, not
 * in the `store` prop itself and not in a module a server shares between
 * requests.
 *
 * ```tsx
 * const store = createAnnotatorStore({ initialAnnotations });
 * return (
 *   <>
 *     <button onClick={() => save(serialize(store.annotationState))}>Save</button>
 *     <Annotator store={store} images={images} contexts={contexts} />
 *   </>
 * );
 * ```
 */
export function createAnnotatorStore(options: CreateAnnotatorStoreOptions = {}): AnnotatorStore {
  const { initialAnnotations } = options;
  const getInitialCellTransform = options.getInitialCellTransform ?? (() => undefined);
  const { state: annotationState, setState: setAnnotationState } = createAnnotationStore();
  const { state: uiState, setState: setUIState } = createUIStore();
  const { state: contextState, setState: setContextState } = createContextStore();
  const replacement: AnnotatorStoreInternals['replacement'] = createAnnotatorLifecycle();

  if (initialAnnotations) {
    // A copy, as `loadAnnotations` makes. Untracked: made in a memo or an effect,
    // the store is not to be made again because the host's own store of
    // annotations changed.
    untrack(() =>
      setAnnotationState(
        produce((draft) =>
          writeAnnotations(
            draft,
            { type: 'LOAD_ANNOTATIONS', payload: initialAnnotations },
            writeOptions(annotationState),
          ),
        ),
      ),
    );
  }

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
      // Untracked: the brush reads its target back from the store in here, and
      // a host may load from an effect of its own.
      (write) => untrack(() => replacement.replaceAnnotations(write)),
    ),
  }) as unknown as AnnotatorStore;
  internalsOf.set(store, { getInitialCellTransform, replacement, mounts: 0 });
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
      'osdlabel: `store` must be the object createAnnotatorStore() from @osdlabel/solid returned. ' +
        'A store from @osdlabel/react or from another copy of @osdlabel/solid, a copy of a store ' +
        'and a hand-made object do not work.',
    );
  }
  return internals;
}
