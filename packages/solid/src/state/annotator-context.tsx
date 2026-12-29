import {
  createContext,
  useContext,
  createEffect,
  createMemo,
  createRenderEffect,
  onCleanup,
  on,
  untrack,
  type JSX,
  type Accessor,
} from 'solid-js';
import type { AnnotationId } from '@osdlabel/annotation';
import type { CellTransform, ImageId, PixelSpacing } from '@osdlabel/viewer-api';
import type { AnnotationState, KeyboardShortcutMap, UIState } from '@osdlabel/viewer-api';
import { getAllAnnotationsFlat } from '@osdlabel/viewer-api';
import type { ConstraintStatus, ContextState } from '@osdlabel/annotation-context';
import type { DecorationProvider, DomDecoration } from '@osdlabel/decoration';
import type {
  AnnotationRenderFailure,
  BrushOptions,
  OsdAnnotation,
  OsdFields,
  VertexEditConfig,
  VertexMarkerOptions,
} from 'osdlabel';
import {
  DEFAULT_KEYBOARD_SHORTCUTS,
  isSameCellTransform,
  resolveInitialCellTransform,
  warnAnnotationRenderError,
} from 'osdlabel/core';
import {
  DEFAULT_VERTEX_EDIT_LONG_PRESS_MS,
  DEFAULT_VERTEX_EDIT_MOVE_TOLERANCE_PX,
} from '@osdlabel/fabric-annotations';
import {
  createAnnotatorStore,
  getAnnotatorStoreInternals,
  type AnnotatorActions,
  type AnnotatorStore,
  type AnnotatorStoreInternals,
} from './annotator-store.js';
import { createConstraintStatus } from './context-store.js';
import { useKeyboard } from '../hooks/useKeyboard.js';
import type { AnnotatorLifecycle } from 'osdlabel/annotator-lifecycle';
import { LifecycleContext } from './lifecycle-context.js';
import { shallowEqual } from './shallow-equal.js';

export interface ActiveToolKeyHandlerRef {
  handler: ((event: KeyboardEvent) => boolean) | null;
}

/**
 * Mutable slot holding the element the fullscreen toggle targets.
 *
 * `<Annotator>` claims this with its own root. A host composing its own layout
 * claims it the same way, on the element wrapping the annotator UI:
 *
 * ```tsx
 * const { fullscreenTargetRef } = useAnnotator();
 *
 * <div ref={(el) => (fullscreenTargetRef.element = el)}>
 *   <Toolbar />
 *   <ViewControls />
 * </div>
 * ```
 *
 * Left unclaimed, and with no `fullscreenTarget` prop set, the toggle falls
 * back to the document element.
 *
 * A plain mutable slot rather than reactive state: the target is imperative DOM
 * identity, read once per click, and nothing re-renders when it changes.
 * Mirrors {@link ActiveToolKeyHandlerRef}.
 */
export interface FullscreenTargetRef {
  element: HTMLElement | null;
}

/**
 * What {@link useAnnotator} returns. Inlined into the API reference rather
 * than exported, so it adds no name to the public API; name it in host code as
 * `ReturnType<typeof useAnnotator>`.
 *
 * @inline
 */
interface AnnotatorContextValue {
  annotationState: AnnotationState<OsdFields>;
  uiState: UIState;
  contextState: ContextState;
  constraintStatus: Accessor<ConstraintStatus>;
  actions: AnnotatorActions;
  activeToolKeyHandlerRef: ActiveToolKeyHandlerRef;
  fullscreenTargetRef: FullscreenTargetRef;
  fullscreenTarget: HTMLElement | (() => HTMLElement | null) | null | undefined;
  shortcuts: KeyboardShortcutMap;
  vertexEditConfig: VertexEditConfig;
  vertexMarkerOptions: VertexMarkerOptions;
  brushOptions: BrushOptions;
  activeImageId: Accessor<ImageId | undefined>;
  testMode: boolean;
  decorationProviders: readonly DecorationProvider<OsdFields>[];
  defaultPixelSpacing: PixelSpacing | undefined;
  renderDomDecoration: ((decoration: DomDecoration) => JSX.Element) | undefined;
  /** Reports an annotation the canvas had to skip; see `onAnnotationRenderError`. */
  reportAnnotationRenderError: (failure: AnnotationRenderFailure) => void;
  /**
   * What `actions.resetActiveImageView` would return the active cell to: the
   * provider's `getInitialCellTransform` for the cell's image, resolved by
   * `resolveInitialCellTransform` exactly as the reducer resolves it, or
   * `DEFAULT_CELL_TRANSFORM` without the prop or without an image. The view
   * controls offer a reset only while the cell differs from it, field by field.
   *
   * A getter that calls the host function on every read, so it is current
   * whenever it is read. Read inside a tracking scope, it tracks the active
   * image, the prop, and any signal or store the host function reads. A read
   * equal by value to the previous one returns the same object.
   *
   * Do not destructure it: read it as `useAnnotator().activeInitialCellTransform`
   * inside a tracking scope, or it is read once.
   */
  activeInitialCellTransform: CellTransform;
}

const KeyboardHandler = (props: {
  shortcuts: Accessor<KeyboardShortcutMap>;
  activeToolKeyHandlerRef: ActiveToolKeyHandlerRef;
  shouldSkipTargetPredicate?: ((target: HTMLElement) => boolean) | undefined;
}) => {
  useKeyboard(props.shortcuts, props.activeToolKeyHandlerRef, props.shouldSkipTargetPredicate);
  return null;
};

/**
 * Warns, once each, about uses of a host's store that TypeScript cannot catch
 * or that a plain JavaScript host can get past it.
 */
function warnAboutStore(
  props: Parameters<typeof AnnotatorProvider>[0],
  given: AnnotatorStore | undefined,
  internals: AnnotatorStoreInternals,
): void {
  if (
    given !== undefined &&
    untrack(() => props.initialAnnotations ?? props.getInitialCellTransform) !== undefined
  ) {
    console.warn(
      'osdlabel: the annotator ignores `initialAnnotations` and `getInitialCellTransform` ' +
        'when it is given a `store`. Pass them to createAnnotatorStore() instead.',
    );
  }
  let warnedChanged = false;
  createEffect(() => {
    if (warnedChanged) return;
    if ((props.store ?? undefined) === given) return;
    warnedChanged = true;
    console.warn(
      'osdlabel: the annotator ignores a `store` that changes after mounting. Create the store ' +
        'once, in a variable rather than in the `store` prop itself, and mount another ' +
        'annotator to switch to another.',
    );
  });
  createEffect(() => {
    internals.mounts += 1;
    onCleanup(() => {
      internals.mounts -= 1;
    });
    if (internals.mounts < 2) return;
    // Later, in case the other is on its way out.
    setTimeout(() => {
      if (internals.mounts > 1) {
        console.warn(
          'osdlabel: one store is mounted in two annotators at once. They share one selection, ' +
            'grid and tool, and each handles every keyboard shortcut. Give each its own store.',
        );
      }
    });
  });
}

const AnnotatorContext = createContext<AnnotatorContextValue>();

/**
 * The props of an `<AnnotatorProvider>` that keeps its state to itself. For one
 * given a store the host created, see {@link AnnotatorProviderWithStoreProps}.
 */
export interface AnnotatorProviderProps {
  readonly children: JSX.Element;
  /** Pre-existing annotations to load on mount */
  readonly initialAnnotations?: Record<ImageId, Record<AnnotationId, OsdAnnotation>> | undefined;
  /**
   * Called when annotation state changes (after initial mount).
   *
   * Not told which document the annotations belong to, so do not read a value
   * that moves (`currentDocId`) in here. A brush stroke still open when a cell
   * gets another image is committed then, to the image it was painted on: a
   * host that points itself at the next document, reassigns the image and only
   * then loads would be called with the old document's annotations while
   * already on the next one. Either mount one annotator per document (a `key`
   * in React, a keyed `<Show>` in Solid) and capture its id at mount, or call
   * `actions.loadAnnotations` before reassigning images.
   */
  readonly onAnnotationsChange?: ((annotations: OsdAnnotation[]) => void) | undefined;
  /**
   * Called once after the annotator has mounted, with the constraint status at
   * that point, and from then on each time the status changes: a tool becomes
   * enabled or disabled, or its count or limit changes.
   *
   * The first call always comes, even if no tool is enabled yet, as with no
   * image in the active cell. It is made in a microtask, so its status includes
   * what children set up as they mount, or in a microtask they queue then. An
   * annotator removed before that is not reported.
   *
   * A write that leaves the status as it was, such as moving an annotation, is
   * not reported; use `onAnnotationsChange` for that.
   */
  readonly onConstraintChange?: ((status: ConstraintStatus) => void) | undefined;
  readonly keyboardShortcuts?: Partial<KeyboardShortcutMap> | undefined;
  /**
   * Long-press duration (ms) to enter polygon/polyline vertex-edit mode.
   * Defaults to {@link DEFAULT_VERTEX_EDIT_LONG_PRESS_MS}.
   */
  readonly vertexEditLongPressMs?: number | undefined;
  /**
   * Pointer travel (screen px) that cancels the vertex-edit long-press.
   * Defaults to {@link DEFAULT_VERTEX_EDIT_MOVE_TOLERANCE_PX}.
   */
  readonly vertexEditMoveTolerancePx?: number | undefined;
  /**
   * Appearance of the vertex markers drawn while a polyline is in progress.
   * Radii and colours default to values derived from the tool's resolved style;
   * pass `{ enabled: false }` to draw no markers.
   *
   * Compared field-by-field, so a re-created object with the same values is
   * ignored. A genuine value change rebuilds the active tool (as `vertexEdit*`
   * and `keyboardShortcuts` do), which discards an in-progress path — so drive
   * these from constants or settled state, not from a value that animates while
   * the user draws.
   */
  readonly vertexMarkers?: VertexMarkerOptions | undefined;
  /**
   * Settings for the segmentation brush — the mask pixel cap and what to do
   * when a stroke exceeds it. See {@link BrushOptions}.
   */
  readonly brushOptions?: BrushOptions | undefined;
  /** Optional callback to suppress keyboard shortcuts for specific targets */
  readonly shouldSkipKeyboardShortcutPredicate?: ((target: HTMLElement) => boolean) | undefined;
  /**
   * Element to display fullscreen when the view controls' fullscreen button is
   * pressed, overriding the `<Annotator>` root. Pass a getter when the element
   * is created after the provider mounts.
   *
   * The element **must contain the annotator's own UI**: anything rendered
   * outside the fullscreen element is invisible while fullscreen, including the
   * button that exits it. Escape and the browser's own affordance still work,
   * and `useFullscreen` still reports the state, so a host that deliberately
   * targets something else can render its own exit control.
   */
  readonly fullscreenTarget?: HTMLElement | (() => HTMLElement | null) | null | undefined;
  /** When true, exposes internal instances on DOM elements for E2E test access */
  readonly testMode?: boolean | undefined;
  /**
   * Decoration providers — pure functions that derive text/line decorations
   * from the visible annotations and pixel-spacing. Composed in array order.
   */
  readonly decorationProviders?: readonly DecorationProvider<OsdFields>[] | undefined;
  /**
   * Fallback pixel spacing used when an `ImageSource` does not specify its own.
   */
  readonly defaultPixelSpacing?: PixelSpacing | undefined;
  /**
   * Renders the content for a DOM decoration into its positioned root element
   * (via a Solid portal, so the tree shares this provider's context). Receives
   * the `DomDecoration` and returns the element to mount.
   */
  readonly renderDomDecoration?: ((decoration: DomDecoration) => JSX.Element) | undefined;
  /**
   * Called when a stored annotation cannot be rendered on the canvas, for
   * example because its `rawAnnotationData` is malformed or names a Fabric
   * class that is not registered. The annotation is skipped and stays in
   * state; every other annotation on the image still renders. Defaults to a
   * `console.warn` naming the annotation.
   */
  readonly onAnnotationRenderError?: ((failure: AnnotationRenderFailure) => void) | undefined;
  /**
   * The transform a cell starts at when it is given `imageId`, for a host that
   * stores each image's orientation (or tone) as data. The result is merged
   * over `DEFAULT_CELL_TRANSFORM` and normalized as `setCellTransform`
   * normalizes; `undefined` means the default.
   *
   * Applied in the same store write as the assignment, whether it comes from
   * the filmstrip or from `actions.assignImageToCell`, so the image never shows
   * a frame at the default orientation. Reassigning the image a cell already
   * shows changes nothing, as without this prop.
   *
   * The view controls' reset button and the reset shortcut
   * (`actions.resetActiveImageView`) return the cell to this transform rather
   * than to the default, and the button is shown only while the cell differs
   * from it, compared field by field.
   *
   * The actions (`assignImageToCell`, `resetActiveImageView`, and
   * `setGridDimensions` for the cells an expand restores) call it afresh each
   * time, untracked. The reset button's visibility follows a change to the
   * host's stored data only when the change is reactive: when the function
   * reads a signal or store the host writes. Data in a plain `Map` or object is
   * picked up on the next change to the active cell's transform or image.
   *
   * It must be pure and cheap, since it can run on every such read, and must
   * not throw.
   */
  readonly getInitialCellTransform?:
    | ((imageId: ImageId) => Partial<CellTransform> | undefined)
    | undefined;
}

/**
 * The props of an `<AnnotatorProvider>` given a store the host created. Stricter
 * than the component, for a wrapper of your own: it refuses the options that
 * belong to the store, which the component would ignore with a warning.
 */
export interface AnnotatorProviderWithStoreProps extends Omit<
  AnnotatorProviderProps,
  'initialAnnotations' | 'getInitialCellTransform'
> {
  /**
   * The state to show and edit, from {@link createAnnotatorStore}. Read once,
   * at mount: a different store later is ignored, with a warning, so mount
   * another annotator to switch, with a keyed `<Show>` for one. Mount one
   * annotator on a store at a time.
   */
  readonly store: AnnotatorStore;
  /** Belongs to the store: pass it to {@link createAnnotatorStore}. */
  readonly initialAnnotations?: undefined;
  /** Belongs to the store: pass it to {@link createAnnotatorStore}. */
  readonly getInitialCellTransform?: undefined;
}

export function AnnotatorProvider(
  props: AnnotatorProviderProps & {
    /** A store the host created; see {@link AnnotatorProviderWithStoreProps}. */
    readonly store?: AnnotatorStore | undefined;
  },
) {
  // Read once: `store={createAnnotatorStore()}` compiles to a getter that makes
  // another store on every read.
  const given = untrack(() => props.store) ?? undefined;
  const store: AnnotatorStore =
    given ??
    createAnnotatorStore({
      initialAnnotations: untrack(() => props.initialAnnotations),
      getInitialCellTransform: (imageId) => props.getInitialCellTransform?.(imageId),
    });
  const internals = getAnnotatorStoreInternals(store);

  // Whatever unmounts the annotator, the tools under it must find it marked
  // before they are cleaned up. A component has no owner of its own in Solid's
  // production build, so its `onCleanup` runs with the host's, after the
  // children in an ordinary update and before them in a transition. But the
  // computations it creates are always cleaned up in order: last to first in
  // an ordinary update or a root's disposal, first to last when a transition
  // lands. So one marker is created before everything else here and another
  // after everything else, and one of the two always comes before the children.
  //
  // One case escapes: a cell removed in a transition still pending when a
  // second one removes the annotator. Solid cleans the cell up on its own,
  // ahead of both markers, so its open stroke is committed to the store, which
  // matters if the host owns it, and a brush callback such as `onCoarsen` can
  // run. `onAnnotationsChange` does not.
  //
  // `unmounting` is the provider's own; the rest belongs to the store.
  const lifecycle: AnnotatorLifecycle & { readonly ownedByHost: boolean } = {
    ...internals.replacement,
    unmounting: false,
    ownedByHost: given !== undefined,
  };
  const markUnmounting = () =>
    onCleanup(() => {
      lifecycle.unmounting = true;
    });
  createRenderEffect(markUnmounting);

  const { annotationState, uiState, contextState, actions } = store;
  const activeImageId = () => uiState.gridAssignments[uiState.activeCellIndex];
  // A memo for this tree, where the store's own accessor computes on each read.
  const constraintStatus = createConstraintStatus(
    contextState,
    annotationState,
    activeImageId,
    () => uiState.selectedAnnotationId,
  );

  warnAboutStore(props, given, internals);

  const activeToolKeyHandlerRef: ActiveToolKeyHandlerRef = { handler: null };
  const fullscreenTargetRef: FullscreenTargetRef = { element: null };
  // Follow later changes to `keyboardShortcuts`, `vertexEdit*` and
  // `vertexMarkers`, as React's provider does (#219). Each is compared by value,
  // so a re-created but equal object notifies nobody and does not rebuild the
  // active tool, which would discard an in-progress path.
  const mergedShortcuts = createMemo(
    (): KeyboardShortcutMap => ({ ...DEFAULT_KEYBOARD_SHORTCUTS, ...props.keyboardShortcuts }),
    undefined,
    { equals: shallowEqual },
  );
  const vertexEditConfig = createMemo(
    (): VertexEditConfig => ({
      longPressMs: props.vertexEditLongPressMs ?? DEFAULT_VERTEX_EDIT_LONG_PRESS_MS,
      moveTolerancePx: props.vertexEditMoveTolerancePx ?? DEFAULT_VERTEX_EDIT_MOVE_TOLERANCE_PX,
    }),
    undefined,
    { equals: shallowEqual },
  );
  const vertexMarkerOptions = createMemo(
    (): VertexMarkerOptions => ({ ...props.vertexMarkers }),
    undefined,
    { equals: shallowEqual },
  );
  // Getters rather than a captured snapshot: the object's identity is fixed, so
  // consumers can hold it, while a host that swaps its `brushOptions` prop is
  // still observed. Reading a getter inside an effect tracks it, so the tool is
  // rebuilt when a setting genuinely changes — and never merely because the
  // host re-rendered.
  const brushOptions: BrushOptions = {
    get maxCells() {
      return props.brushOptions?.maxCells;
    },
    get onCapacityExceeded() {
      return props.brushOptions?.onCapacityExceeded;
    },
    get maskStyle() {
      return props.brushOptions?.maskStyle;
    },
    get maxCanvasPixels() {
      return props.brushOptions?.maxCanvasPixels;
    },
    get coarsen() {
      return props.brushOptions?.coarsen;
    },
    get onCoarsen() {
      return props.brushOptions?.onCoarsen;
    },
  };

  // Resolved on every read rather than memoised. A memo would re-run only when
  // something it tracked changed, so a host whose stored transforms live in a
  // plain `Map` would leave it stale for good after writing a user's turn back;
  // read on demand, it is stale at most until the next read, and the view
  // controls re-read it on every change to the cell's transform. Reactive host
  // data (a signal or store read by the function) is tracked by the reader as
  // well. The last result is kept so an equal read returns the same object.
  let lastInitialCellTransform: CellTransform | undefined;
  const activeInitialCellTransform = (): CellTransform => {
    const imageId = activeImageId();
    const next = resolveInitialCellTransform(
      imageId !== undefined ? internals.getInitialCellTransform(imageId) : undefined,
    );
    if (lastInitialCellTransform && isSameCellTransform(lastInitialCellTransform, next)) {
      return lastInitialCellTransform;
    }
    lastInitialCellTransform = next;
    return next;
  };

  // Fire onAnnotationsChange when annotations change (defer: skip initial mount)
  createEffect(
    on(
      () => annotationState.changeCounter,
      () => {
        // A write made while the tree is torn down stays between the store and
        // its owner.
        if (!lifecycle.unmounting && props.onAnnotationsChange) {
          const allAnnotations = getAllAnnotationsFlat(annotationState);
          props.onAnnotationsChange(allAnnotations);
        }
      },
      { defer: true },
    ),
  );

  const value: AnnotatorContextValue = {
    annotationState,
    uiState,
    contextState,
    constraintStatus,
    actions,
    activeToolKeyHandlerRef,
    fullscreenTargetRef,
    fullscreenTarget: props.fullscreenTarget,
    // Getters, so a read inside an effect tracks the memo and the type stays a
    // plain value for hosts that read the context.
    get shortcuts() {
      return mergedShortcuts();
    },
    get vertexEditConfig() {
      return vertexEditConfig();
    },
    get vertexMarkerOptions() {
      return vertexMarkerOptions();
    },
    brushOptions,
    activeImageId,
    testMode: props.testMode ?? false,
    decorationProviders: props.decorationProviders ?? [],
    defaultPixelSpacing: props.defaultPixelSpacing,
    renderDomDecoration: props.renderDomDecoration,
    // Reads the prop when called, so a host can swap its handler at any time.
    reportAnnotationRenderError: (failure) =>
      (props.onAnnotationRenderError ?? warnAnnotationRenderError)(failure),
    get activeInitialCellTransform() {
      return activeInitialCellTransform();
    },
  };

  const view = (
    <AnnotatorContext.Provider value={value}>
      <LifecycleContext.Provider value={lifecycle}>
        <KeyboardHandler
          shortcuts={mergedShortcuts}
          activeToolKeyHandlerRef={activeToolKeyHandlerRef}
          shouldSkipTargetPredicate={props.shouldSkipKeyboardShortcutPredicate}
        />
        {props.children}
      </LifecycleContext.Provider>
    </AnnotatorContext.Provider>
  );

  // Fire onConstraintChange once after mounting, then when the status changes.
  //
  // The first call waits for a microtask, queued after any that children queue
  // in their bodies or `onMount`s: these effects are created after the children,
  // so they run last. So what children set up then is part of it, and not a
  // second call. Compared by value from then on, since the memo gives a new
  // object after every annotation or context write.
  let reportedConstraintStatus: string | undefined;
  createEffect(() => {
    let cancelled = false;
    onCleanup(() => {
      cancelled = true;
    });
    queueMicrotask(() => {
      if (cancelled) return;
      const status = untrack(constraintStatus);
      reportedConstraintStatus = JSON.stringify(status);
      props.onConstraintChange?.(status);
    });
  });
  createEffect(
    on(constraintStatus, (status) => {
      if (reportedConstraintStatus === undefined) return;
      const next = JSON.stringify(status);
      if (next === reportedConstraintStatus) return;
      reportedConstraintStatus = next;
      props.onConstraintChange?.(status);
    }),
  );

  // The second marker; see the top.
  createRenderEffect(markUnmounting);
  return view;
}

export function useAnnotator() {
  const context = useContext(AnnotatorContext);
  if (!context) {
    throw new Error('useAnnotator must be used within an AnnotatorProvider');
  }
  return context;
}
