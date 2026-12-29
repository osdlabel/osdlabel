import { batch, createEffect, onCleanup, Show, untrack, type Component, type JSX } from 'solid-js';
import { AnnotatorProvider } from '../state/annotator-context.js';
import type {
  AnnotatorProviderProps,
  AnnotatorProviderWithStoreProps,
} from '../state/annotator-context.js';
import type { AnnotatorStore } from '../state/annotator-store.js';
import { useAnnotator } from '../state/annotator-context.js';
import Toolbar from './Toolbar.js';
import StatusBar from './StatusBar.js';
import GridView from './GridView.js';
import Filmstrip from './Filmstrip.js';
import GridControls from './GridControls.js';
import ContextSwitcher from './ContextSwitcher.js';
import { ViewControls } from './ViewControls.js';
import type { ImageSource } from '@osdlabel/viewer-api';
import type { AnnotationContext, AnnotationContextId } from '@osdlabel/annotation-context';

/**
 * The props of an `<Annotator>` that keeps its state to itself. For one given a
 * store the host created, see {@link AnnotatorWithStoreProps}.
 */
export interface AnnotatorProps extends Omit<AnnotatorProviderProps, 'children'> {
  /** Available images for annotation */
  readonly images: readonly ImageSource[];
  /**
   * Annotation contexts defining tool constraints. Read once, when the annotator
   * mounts, and the first is made active (unless a `store` of yours already
   * has one of them active, which stays): to change them later, call
   * `actions.setContexts`.
   *
   * A write into a context that is in a Solid store of yours is followed; one
   * that adds, removes or replaces a context is not.
   */
  readonly contexts: readonly AnnotationContext[];
  /** Context IDs whose annotations should be displayed (active context is always displayed) */
  readonly displayedContextIds?: readonly AnnotationContextId[] | undefined;
  /** Whether to show the filmstrip sidebar (default: true) */
  readonly showFilmstrip?: boolean | undefined;
  /** Whether to show the grid controls (default: false) */
  readonly showGridControls?: boolean | undefined;
  /** Whether to show the context switcher (default: false) */
  readonly showContextSwitcher?: boolean | undefined;
  /** Whether to show the view controls (default: true) */
  readonly showViewControls?: boolean | undefined;
  /** Whether to show the fullscreen toggle inside the view controls (default: true) */
  readonly showFullscreenControl?: boolean | undefined;
  /** Filmstrip position (default: 'left') */
  readonly filmstripPosition?: 'left' | 'right' | 'bottom' | undefined;
  /** Maximum grid dimensions */
  readonly maxGridSize?: { readonly columns: number; readonly rows: number } | undefined;
  /** Custom style for the root container */
  readonly style?: JSX.CSSProperties | undefined;
  /**
   * Whether to show the FPS counter (default: false). The counter lives in the
   * status bar, so this has no effect when `showStatusBar` is false.
   */
  readonly showFps?: boolean | undefined;
  /**
   * Whether to show the status bar below the viewer (default: true). When
   * false the bar is not rendered and the viewer takes its height. Keyboard
   * shortcuts and context cycling do not depend on it. The FPS counter is part
   * of the bar, so `showFps` has no effect while it is hidden.
   */
  readonly showStatusBar?: boolean | undefined;
  /**
   * The word for an annotation context in the stock UI, without the colon
   * (default: `'Context'`). Labels both the status bar (`Context: …`) and the
   * context switcher (`Context:`), for hosts whose own domain uses "context"
   * for something else. An empty string drops the label from both.
   */
  readonly contextLabel?: string | undefined;
  /** What the status bar shows when no context is active (default: `'No context'`). */
  readonly noContextLabel?: string | undefined;
  /** Other children of the provider. */
  readonly providerChildren?: JSX.Element | undefined;
}

/**
 * The props of an `<Annotator>` given a store the host created. Stricter than
 * the component, for a wrapper of your own: it refuses the options that belong to
 * the store, which the component would ignore with a warning.
 */
export interface AnnotatorWithStoreProps
  extends
    Omit<AnnotatorProps, 'initialAnnotations' | 'getInitialCellTransform'>,
    Pick<
      AnnotatorProviderWithStoreProps,
      'store' | 'initialAnnotations' | 'getInitialCellTransform'
    > {}

const AnnotatorInner: Component<Omit<AnnotatorProps, keyof AnnotatorProviderProps>> = (props) => {
  const { uiState, fullscreenTargetRef, activeImageId } = useAnnotator();

  onCleanup(() => {
    fullscreenTargetRef.element = null;
  });

  const filmstripPosition = () => props.filmstripPosition ?? 'left';
  const showFilmstrip = () => props.showFilmstrip !== false;
  const showGridControls = () => props.showGridControls === true;
  const showContextSwitcher = () => props.showContextSwitcher === true;
  const showViewControls = () => props.showViewControls !== false;
  const showStatusBar = () => props.showStatusBar !== false;
  const switcherLabel = () => {
    const label = props.contextLabel ?? 'Context';
    return label === '' ? undefined : `${label}:`;
  };
  const maxCols = () => props.maxGridSize?.columns ?? 4;
  const maxRows = () => props.maxGridSize?.rows ?? 4;

  const isHorizontalFilmstrip = () => filmstripPosition() === 'bottom';

  return (
    <div
      ref={(el) => {
        fullscreenTargetRef.element = el;
      }}
      data-testid="annotator-root"
      style={{
        display: 'flex',
        'flex-direction': 'column',
        width: '100%',
        height: '100%',
        // The root painted nothing of its own, so in fullscreen the black
        // ::backdrop showed through wherever the flex children did not reach.
        // Matches the toolbar bar so the annotator reads as one surface.
        background: '#1a1a1a',
        ...props.style,
      }}
    >
      <div
        style={{
          display: 'flex',
          // Wrap rather than overflow: the root does not scroll, so controls
          // pushed past its right edge were clipped and unreachable (#147).
          'flex-wrap': 'wrap',
          'align-items': 'center',
          gap: '4px 12px',
          background: '#1a1a1a',
          padding: '4px 8px',
        }}
      >
        <Toolbar />
        {/* Sits next to the tools rather than pinned to the right edge with
            `margin-left: auto`: its grid popover opens rightward from the
            button, so anchoring it at the edge clipped it whenever the
            annotator container was narrow. */}
        {showGridControls() && <GridControls maxColumns={maxCols()} maxRows={maxRows()} />}
        {showViewControls() && <ViewControls showFullscreenControl={props.showFullscreenControl} />}
        {showContextSwitcher() && <ContextSwitcher label={switcherLabel()} />}
      </div>
      <div
        style={{
          display: 'flex',
          'flex-direction': isHorizontalFilmstrip() ? 'column' : 'row',
          flex: '1',
          'min-height': '0',
        }}
      >
        {showFilmstrip() && filmstripPosition() === 'left' && (
          <Filmstrip images={props.images} position="left" />
        )}
        <div style={{ flex: '1', 'min-width': '0', 'min-height': '0' }}>
          <GridView
            columns={uiState.gridColumns}
            rows={uiState.gridRows}
            maxColumns={maxCols()}
            maxRows={maxRows()}
            images={props.images}
          />
        </div>
        {showFilmstrip() && filmstripPosition() === 'right' && (
          <Filmstrip images={props.images} position="right" />
        )}
        {showFilmstrip() && filmstripPosition() === 'bottom' && (
          <Filmstrip images={props.images} position="bottom" />
        )}
      </div>
      {showStatusBar() && (
        <StatusBar
          imageId={activeImageId()}
          showFps={props.showFps}
          contextLabel={props.contextLabel}
          noContextLabel={props.noContextLabel}
        />
      )}
    </div>
  );
};

const Annotator: Component<
  AnnotatorProps & {
    /** A store the host created; see {@link AnnotatorWithStoreProps}. */
    readonly store?: AnnotatorStore | undefined;
  }
> = (props) => {
  return (
    <AnnotatorProvider
      store={props.store}
      initialAnnotations={props.initialAnnotations}
      onAnnotationsChange={props.onAnnotationsChange}
      onConstraintChange={props.onConstraintChange}
      keyboardShortcuts={props.keyboardShortcuts}
      vertexEditLongPressMs={props.vertexEditLongPressMs}
      vertexEditMoveTolerancePx={props.vertexEditMoveTolerancePx}
      vertexMarkers={props.vertexMarkers}
      brushOptions={props.brushOptions}
      shouldSkipKeyboardShortcutPredicate={props.shouldSkipKeyboardShortcutPredicate}
      fullscreenTarget={props.fullscreenTarget}
      testMode={props.testMode}
      decorationProviders={props.decorationProviders}
      defaultPixelSpacing={props.defaultPixelSpacing}
      renderDomDecoration={props.renderDomDecoration}
      onAnnotationRenderError={props.onAnnotationRenderError}
      getInitialCellTransform={props.getInitialCellTransform}
    >
      <AnnotatorSetup
        contexts={props.contexts}
        displayedContextIds={props.displayedContextIds}
        ownedByHost={(props.store ?? undefined) !== undefined}
      />
      <AnnotatorInner
        images={props.images}
        contexts={props.contexts}
        showFilmstrip={props.showFilmstrip}
        showGridControls={props.showGridControls}
        showContextSwitcher={props.showContextSwitcher}
        showViewControls={props.showViewControls}
        showFullscreenControl={props.showFullscreenControl}
        filmstripPosition={props.filmstripPosition}
        maxGridSize={props.maxGridSize}
        style={props.style}
        showFps={props.showFps}
        showStatusBar={props.showStatusBar}
        contextLabel={props.contextLabel}
        noContextLabel={props.noContextLabel}
      />
      <Show when={props.providerChildren}>{props.providerChildren}</Show>
    </AnnotatorProvider>
  );
};

/** Initializes contexts inside the provider (runs once) */
const AnnotatorSetup: Component<{
  readonly contexts: readonly AnnotationContext[];
  readonly displayedContextIds?: readonly AnnotationContextId[] | undefined;
  /** The state is in a store the host created, and may be older than this mount. */
  readonly ownedByHost: boolean;
}> = (props) => {
  const { actions, contextState } = useAnnotator();
  const ownedByHost = untrack(() => props.ownedByHost);
  // In a store the host owns the active context stays while the new list has
  // one with its id; the annotator's own starts at the first.
  untrack(() => {
    const contexts = props.contexts;
    const kept = ownedByHost
      ? contexts.find((c) => c.id === contextState.activeContextId)
      : undefined;
    const next = kept ?? contexts[0];
    batch(() => {
      actions.setContexts([...contexts]);
      if (next !== undefined || ownedByHost) actions.setActiveContext(next?.id ?? null);
    });
  });

  // In a store the host owns, the displayed contexts stay until the host passes
  // some.
  let follows = !ownedByHost;
  createEffect(() => {
    const ids = props.displayedContextIds;
    if (ids !== undefined) follows = true;
    if (follows) actions.setDisplayedContexts(ids ? [...ids] : []);
  });

  return null;
};

export default Annotator;
