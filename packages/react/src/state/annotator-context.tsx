import {
  createContext,
  useContext,
  useInsertionEffect,
  useMemo,
  useEffect,
  useRef,
  useCallback,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import type { AnnotationId } from '@osdlabel/annotation';
import type {
  CellTransform,
  ImageId,
  AnnotationState,
  KeyboardShortcutMap,
  PixelSpacing,
  UIState,
} from '@osdlabel/viewer-api';
import { getAllAnnotationsFlat } from '@osdlabel/viewer-api';
import type { ConstraintStatus, ContextState } from '@osdlabel/annotation-context';
import type { DecorationProvider, DomDecoration } from '@osdlabel/decoration';
import type {
  AnnotationRenderFailure,
  BrushOptions,
  MaskStyle,
  OsdAnnotation,
  OsdFields,
  VertexEditConfig,
  VertexMarkerOptions,
} from 'osdlabel';
import {
  DEFAULT_KEYBOARD_SHORTCUTS,
  resolveInitialCellTransform,
  majorityCoarsen,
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
import { selectActiveImageId, type AnnotatorStoreReader } from './state-store.js';
import type { AnnotatorLifecycle } from 'osdlabel/annotator-lifecycle';
import { LifecycleContext } from './lifecycle-context.js';
import { useKeyboard } from '../hooks/useKeyboard.js';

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
 * const setRootRef = useCallback(
 *   (el: HTMLDivElement | null) => {
 *     fullscreenTargetRef.element = el;
 *   },
 *   [fullscreenTargetRef],
 * );
 *
 * <div ref={setRootRef}>
 *   <Toolbar />
 *   <ViewControls />
 * </div>
 * ```
 *
 * The `useCallback` matters: an inline ref callback is a new function every
 * render, which React detaches and reattaches each time.
 *
 * Left unclaimed, and with no `fullscreenTarget` prop set, the toggle falls
 * back to the document element.
 *
 * A plain mutable slot rather than state: the target is imperative DOM
 * identity, read once per click, and nothing should re-render when it changes.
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
  constraintStatus: ConstraintStatus;
  actions: AnnotatorActions;
  /**
   * The store behind the state above. `annotationState`, `uiState`,
   * `contextState` and `constraintStatus` are what the tree last rendered;
   * `store.getSnapshot()` and `store.getConstraintStatus()` include every
   * write made since, so an event handler that issues an action and then reads
   * state sees its own write, as it would in Solid (#217). Stable for the
   * provider's lifetime.
   */
  store: AnnotatorStoreReader;
  activeToolKeyHandlerRef: ActiveToolKeyHandlerRef;
  fullscreenTargetRef: FullscreenTargetRef;
  fullscreenTarget: HTMLElement | (() => HTMLElement | null) | null | undefined;
  shortcuts: KeyboardShortcutMap;
  vertexEditConfig: VertexEditConfig;
  vertexMarkerOptions: VertexMarkerOptions;
  brushOptions: BrushOptions;
  activeImageId: ImageId | undefined;
  testMode: boolean;
  decorationProviders: readonly DecorationProvider<OsdFields>[];
  defaultPixelSpacing: PixelSpacing | undefined;
  renderDomDecoration: ((decoration: DomDecoration) => ReactNode) | undefined;
  /** Reports an annotation the canvas had to skip; see `onAnnotationRenderError`. */
  reportAnnotationRenderError: (failure: AnnotationRenderFailure) => void;
  /**
   * What `actions.resetActiveImageView` would return the active cell to: the
   * provider's `getInitialCellTransform` for the cell's image, resolved by
   * `resolveInitialCellTransform` exactly as the reducer resolves it, or
   * `DEFAULT_CELL_TRANSFORM` without the prop or without an image. The view
   * controls offer a reset only while the cell differs from it, field by field.
   * Resolved on every provider render; memoised by value, so a new but equal
   * result keeps the same object.
   */
  activeInitialCellTransform: CellTransform;
}

const AnnotatorContext = createContext<AnnotatorContextValue | null>(null);

/**
 * The props of an `<AnnotatorProvider>` that keeps its state to itself. For one
 * given a store the host created, see {@link AnnotatorProviderWithStoreProps}.
 */
export interface AnnotatorProviderProps {
  readonly children: ReactNode;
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
   * image in the active cell. It is made in an effect of the mounting itself, so
   * a synchronous render that flushes effects (`flushSync`, `act`) includes it,
   * and its status has what children set up in their mount effects. What they set
   * up later, a microtask after mounting for one, is a change of its own.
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
   * Compared field-by-field, so an inline object literal is safe to pass. A
   * genuine value change still rebuilds the active tool (as `vertexEdit*` does),
   * which discards an in-progress path — so drive these from constants or
   * settled state, not from a value that animates while the user draws.
   */
  readonly vertexMarkers?: VertexMarkerOptions | undefined;
  /**
   * Settings for the segmentation brush — the mask pixel cap and what to do
   * when a stroke exceeds it. See {@link BrushOptions}.
   */
  readonly brushOptions?: BrushOptions | undefined;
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
   * (via a React portal, so the tree shares this provider's context). Receives
   * the `DomDecoration` and returns the React node to mount.
   */
  readonly renderDomDecoration?: ((decoration: DomDecoration) => ReactNode) | undefined;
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
   * `setGridDimensions` for the cells an expand restores) call the latest
   * function afresh each time, so an inline function is fine and changing it
   * rebuilds nothing. The reset button's visibility is resolved when the
   * provider renders, so it follows a change to the host's stored data only
   * when that change re-renders the provider, as data held in React state
   * does. Data in a plain `Map` or ref is picked up on the provider's next
   * render, such as the next change to the active cell's transform.
   *
   * It must be pure and cheap, since it runs on every provider render, and
   * must not throw.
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
   * at mount: a different store later is ignored, with a warning, so give the
   * component a new `key` to switch. Mount one annotator on a store at a time.
   */
  readonly store: AnnotatorStore;
  /** Belongs to the store: pass it to {@link createAnnotatorStore}. */
  readonly initialAnnotations?: undefined;
  /** Belongs to the store: pass it to {@link createAnnotatorStore}. */
  readonly getInitialCellTransform?: undefined;
}

/**
 * Warns, once each, about uses of a host's store that TypeScript cannot catch
 * or that a plain JavaScript host can get past it.
 */
function useStoreWarnings(
  internals: AnnotatorStoreInternals,
  {
    ignoredProps,
    storeChanged,
  }: { readonly ignoredProps: boolean; readonly storeChanged: boolean },
): void {
  // Refs, since StrictMode and a revealed `<Activity>` run effects again.
  const warnedIgnored = useRef(false);
  useEffect(() => {
    if (!ignoredProps || warnedIgnored.current) return;
    warnedIgnored.current = true;
    console.warn(
      'osdlabel: the annotator ignores `initialAnnotations` and `getInitialCellTransform` ' +
        'when it is given a `store`. Pass them to createAnnotatorStore() instead.',
    );
  }, [ignoredProps]);
  const warnedChanged = useRef(false);
  useEffect(() => {
    if (!storeChanged || warnedChanged.current) return;
    warnedChanged.current = true;
    console.warn(
      'osdlabel: the annotator ignores a `store` that changes after mounting. Create the store ' +
        'once, outside render, and change the `key` to switch to another.',
    );
  }, [storeChanged]);
  useEffect(() => {
    internals.mounts += 1;
    if (internals.mounts > 1) {
      // Later, in case the other is on its way out.
      setTimeout(() => {
        if (internals.mounts > 1) {
          console.warn(
            'osdlabel: one store is mounted in two annotators at once. They share one selection, ' +
              'grid and tool, and each handles every keyboard shortcut. Give each its own store.',
          );
        }
      });
    }
    return () => {
      internals.mounts -= 1;
    };
  }, [internals]);
}

export function AnnotatorProvider({
  children,
  store: storeProp,
  initialAnnotations,
  onAnnotationsChange,
  onConstraintChange,
  keyboardShortcuts,
  vertexEditLongPressMs,
  vertexEditMoveTolerancePx,
  vertexMarkers,
  brushOptions: brushOptionsProp,
  shouldSkipKeyboardShortcutPredicate,
  fullscreenTarget,
  testMode = false,
  decorationProviders,
  defaultPixelSpacing,
  renderDomDecoration,
  onAnnotationRenderError,
  getInitialCellTransform,
}: AnnotatorProviderProps & {
  /** A store the host created; see {@link AnnotatorProviderWithStoreProps}. */
  readonly store?: AnnotatorStore | undefined;
}) {
  // The state lives in a store outside React, so every dispatch is applied
  // immediately and the action getters read it back within the same batch
  // (#217). `useReducer` would defer each reducer to the next render, leaving
  // a second action in the same handler reading the pre-batch state.
  //
  // Without a `store` prop, the store is the provider's own. Mirrored into a ref
  // on every render, so its `actions` read the latest `getInitialCellTransform`
  // without being rebuilt when an inline function changes identity.
  const getInitialCellTransformRef = useRef(getInitialCellTransform);
  getInitialCellTransformRef.current = getInitialCellTransform;
  const [{ given, owned, internals }] = useState(() => {
    const given = storeProp ?? undefined;
    const owned: AnnotatorStore =
      given ??
      createAnnotatorStore({
        initialAnnotations,
        getInitialCellTransform: (imageId) => getInitialCellTransformRef.current?.(imageId),
      });
    return { given, owned, internals: getAnnotatorStoreInternals(owned) };
  });
  // What the context hands out: read-only by type, so components write through
  // `actions`.
  const reader: AnnotatorStoreReader = owned;
  const { actions } = owned;
  const store = internals.state;
  const snapshot = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
  const { annotationState, uiState, contextState } = snapshot;

  useStoreWarnings(internals, {
    ignoredProps:
      given !== undefined && (initialAnnotations ?? getInitialCellTransform) !== undefined,
    storeChanged: (storeProp ?? undefined) !== given,
  });

  // Marked before any tool under the provider is cleaned up when it unmounts.
  // An insertion effect because React cleans those up as it removes the tree,
  // ahead of every passive effect, and at no other time: StrictMode's rehearsal
  // and an `<Activity>` being hidden, after either of which the provider goes
  // on, run layout and passive cleanups but not these.
  //
  // Before React 19.2 one removal skips them: that of a provider whose
  // `<Suspense>` boundary is showing its fallback. An open stroke is then
  // committed to the store, which matters if the host owns it, and a brush
  // callback such as `onCoarsen` can run. `onAnnotationsChange` does not.
  //
  // `unmounting` is the provider's own; the rest belongs to the store.
  const [lifecycle] = useState((): AnnotatorLifecycle & { readonly ownedByHost: boolean } => ({
    ...internals.replacement,
    unmounting: false,
    ownedByHost: given !== undefined,
  }));
  useInsertionEffect(() => {
    lifecycle.unmounting = false;
    return () => {
      lifecycle.unmounting = true;
    };
  }, [lifecycle]);

  const activeImageId = selectActiveImageId(uiState);
  // Derived from the rendered snapshot, so it always matches the state handed
  // out beside it. The store memoises it on the identities of its inputs: an
  // unrelated UI update returns the same object, which the onConstraintChange
  // effect below and useAnnotationTool's auto-switch effect rely on.
  const constraintStatus = store.selectConstraintStatus(snapshot);

  const activeToolKeyHandlerRef = useRef<ActiveToolKeyHandlerRef>({ handler: null }).current;
  const fullscreenTargetRef = useRef<FullscreenTargetRef>({ element: null }).current;
  // Keyed by value, not identity: the documented usage is an inline literal
  // (`keyboardShortcuts={{ rectangleTool: 'b' }}`), and a new map on every host
  // render rebuilt the active tool — discarding an in-progress polyline — and
  // re-subscribed the keyboard listener. Every value is a string, so the JSON
  // form is an exact key.
  const keyboardShortcutsKey = JSON.stringify(keyboardShortcuts ?? {});
  const mergedShortcuts = useMemo<KeyboardShortcutMap>(
    () => ({ ...DEFAULT_KEYBOARD_SHORTCUTS, ...keyboardShortcuts }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [keyboardShortcutsKey],
  );
  const vertexEditConfig = useMemo<VertexEditConfig>(
    () => ({
      longPressMs: vertexEditLongPressMs ?? DEFAULT_VERTEX_EDIT_LONG_PRESS_MS,
      moveTolerancePx: vertexEditMoveTolerancePx ?? DEFAULT_VERTEX_EDIT_MOVE_TOLERANCE_PX,
    }),
    [vertexEditLongPressMs, vertexEditMoveTolerancePx],
  );
  // Depend on the individual fields, not the object identity, so callers can
  // pass an inline literal without recreating the active tool on every render.
  // Keep this list in sync with VertexMarkerOptions when fields are added.
  const vertexMarkerOptions = useMemo<VertexMarkerOptions>(
    () => ({ ...vertexMarkers }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      vertexMarkers?.enabled,
      vertexMarkers?.radius,
      vertexMarkers?.firstRadius,
      vertexMarkers?.color,
      vertexMarkers?.firstColor,
    ],
  );
  // Stable identity, so an inline `brushOptions={{ ... }}` from the host does
  // not bust the context value on every render and re-render every consumer.
  //
  // Memoising on the callback could never achieve that: a fresh arrow function
  // each render *is* the unstable identity, so it was the memo's own dependency
  // that kept invalidating it. The callback goes through a ref instead and only
  // the primitive participates.
  const maxCells = brushOptionsProp?.maxCells;
  const maxCanvasPixels = brushOptionsProp?.maxCanvasPixels;
  const selectedFill = brushOptionsProp?.maskStyle?.selectedFill;
  const unselectedOpacity = brushOptionsProp?.maskStyle?.unselectedOpacity;
  const onCapacityExceededRef = useRef(brushOptionsProp?.onCapacityExceeded);
  onCapacityExceededRef.current = brushOptionsProp?.onCapacityExceeded;
  // The strategy and the coarsening callback go through refs as well: a host
  // passing either inline would otherwise bust the value on every render.
  const coarsenRef = useRef(brushOptionsProp?.coarsen);
  coarsenRef.current = brushOptionsProp?.coarsen;
  const onCoarsenRef = useRef(brushOptionsProp?.onCoarsen);
  onCoarsenRef.current = brushOptionsProp?.onCoarsen;
  // Its own memo, so a `maxCells` change does not hand `ViewerCell`'s
  // selection effect a new `maskStyle` and make it re-decode the selected mask.
  const maskStyle = useMemo<MaskStyle>(
    () => ({ selectedFill, unselectedOpacity }),
    [selectedFill, unselectedOpacity],
  );
  const brushOptions = useMemo<BrushOptions>(
    () => ({
      maxCells,
      maskStyle,
      maxCanvasPixels,
      onCapacityExceeded: (error) => onCapacityExceededRef.current?.(error),
      coarsen: (source) => (coarsenRef.current ?? majorityCoarsen)(source),
      onCoarsen: (event) => onCoarsenRef.current?.(event),
    }),
    [maxCells, maskStyle, maxCanvasPixels],
  );

  // Fire onAnnotationsChange when annotations change. Compared with the last
  // counter reported (at first, the one mounted with), not skipped by a
  // first-render flag: StrictMode and a revealed `<Activity>` run effects again
  // with nothing changed. Read from the store, not from this render: a child's
  // mount effect may already have written, and the rendered state would then be
  // reported after a newer one.
  const reportedChangeCounterRef = useRef(annotationState.changeCounter);
  useEffect(() => {
    const latest = store.getSnapshot().annotationState;
    if (latest.changeCounter === reportedChangeCounterRef.current) return;
    reportedChangeCounterRef.current = latest.changeCounter;
    onAnnotationsChange?.(getAllAnnotationsFlat(latest));
  }, [annotationState.changeCounter]); // eslint-disable-line react-hooks/exhaustive-deps

  // Fire onConstraintChange once after mounting, then when the status changes.
  //
  // The first call belongs to the render that `mounted` causes, by which time
  // children's mount effects have run, so what they set up is part of it. Not
  // in the first effect run, which StrictMode rehearses.
  //
  // Read from the store, whose status may be newer than the rendered one, and
  // compared by value: the status is a new object after every annotation or
  // context write, and effects run again when an `<Activity>` is revealed.
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    setMounted(true);
  }, []);
  const reportedConstraintStatusRef = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (!mounted) return;
    const status = store.getConstraintStatus();
    const next = JSON.stringify(status);
    if (next === reportedConstraintStatusRef.current) return;
    reportedConstraintStatusRef.current = next;
    onConstraintChange?.(status);
  }, [mounted, constraintStatus]); // eslint-disable-line react-hooks/exhaustive-deps

  const getAnnotationContextId = useCallback(
    (id: AnnotationId, imageId: ImageId) =>
      store.getSnapshot().annotationState.byImage[imageId]?.[id]?.contextId,
    [store],
  );

  // Keyboard handler
  useKeyboard(
    mergedShortcuts,
    activeToolKeyHandlerRef,
    actions,
    uiState,
    contextState,
    activeImageId,
    constraintStatus,
    shouldSkipKeyboardShortcutPredicate,
    getAnnotationContextId,
  );

  const stableDecorationProviders = useMemo(() => decorationProviders ?? [], [decorationProviders]);

  // A stable reporter that reads the latest handler, so an inline
  // `onAnnotationRenderError` does not change the context value (and with it
  // re-run every ViewerCell's annotation rebuild) on each host render.
  const onAnnotationRenderErrorRef = useRef(onAnnotationRenderError);
  onAnnotationRenderErrorRef.current = onAnnotationRenderError;
  const reportAnnotationRenderError = useCallback(
    (failure: AnnotationRenderFailure) =>
      (onAnnotationRenderErrorRef.current ?? warnAnnotationRenderError)(failure),
    [],
  );

  // Resolved on every render, so it follows the active image and the latest
  // prop. Memoised on the fields rather than the prop's identity, so an inline
  // `getInitialCellTransform` returning an equal value leaves the context value
  // (and every consumer) alone, while a real change re-renders the consumers
  // even when the host's children are the same elements.
  const resolvedInitial = resolveInitialCellTransform(
    activeImageId !== undefined ? internals.getInitialCellTransform(activeImageId) : undefined,
  );
  const activeInitialCellTransform = useMemo<CellTransform>(
    () => resolvedInitial,
    // eslint-disable-next-line react-hooks/exhaustive-deps -- keyed on the fields, not the object, which is new every render
    [
      resolvedInitial.rotation,
      resolvedInitial.flippedH,
      resolvedInitial.flippedV,
      resolvedInitial.exposure,
      resolvedInitial.contrast,
      resolvedInitial.inverted,
    ],
  );

  const value = useMemo<AnnotatorContextValue>(
    () => ({
      annotationState,
      uiState,
      contextState,
      constraintStatus,
      actions,
      store: reader,
      activeToolKeyHandlerRef,
      fullscreenTargetRef,
      fullscreenTarget,
      shortcuts: mergedShortcuts,
      vertexEditConfig,
      vertexMarkerOptions,
      brushOptions,
      activeImageId,
      testMode,
      decorationProviders: stableDecorationProviders,
      defaultPixelSpacing,
      renderDomDecoration,
      reportAnnotationRenderError,
      activeInitialCellTransform,
    }),
    [
      annotationState,
      uiState,
      contextState,
      constraintStatus,
      actions,
      reader,
      activeToolKeyHandlerRef,
      fullscreenTargetRef,
      fullscreenTarget,
      mergedShortcuts,
      vertexEditConfig,
      vertexMarkerOptions,
      brushOptions,
      activeImageId,
      testMode,
      stableDecorationProviders,
      defaultPixelSpacing,
      renderDomDecoration,
      reportAnnotationRenderError,
      activeInitialCellTransform,
    ],
  );

  return (
    <AnnotatorContext.Provider value={value}>
      <LifecycleContext.Provider value={lifecycle}>{children}</LifecycleContext.Provider>
    </AnnotatorContext.Provider>
  );
}

export function useAnnotator() {
  const context = useContext(AnnotatorContext);
  if (!context) {
    throw new Error('useAnnotator must be used within an AnnotatorProvider');
  }
  return context;
}
