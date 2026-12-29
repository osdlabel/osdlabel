import { useCallback, useEffect, useRef, type ReactNode, type CSSProperties } from 'react';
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
  readonly style?: CSSProperties | undefined;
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
  readonly providerChildren?: ReactNode | undefined;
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

function AnnotatorSetup({
  contexts,
  displayedContextIds,
  ownedByHost,
}: {
  readonly contexts: readonly AnnotationContext[];
  readonly displayedContextIds?: readonly AnnotationContextId[] | undefined;
  /** The state is in a store the host created, and may be older than this mount. */
  readonly ownedByHost: boolean;
}) {
  const { actions, store } = useAnnotator();

  // Initialize contexts on mount. In a store the host owns the active context
  // stays while the new list has one with its id; the annotator's own starts at
  // the first.
  useEffect(() => {
    const { activeContextId } = store.getSnapshot().contextState;
    const kept = ownedByHost ? contexts.find((c) => c.id === activeContextId) : undefined;
    const next = kept ?? contexts[0];
    actions.setContexts([...contexts]);
    if (next !== undefined || ownedByHost) actions.setActiveContext(next?.id ?? null);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps -- mount-only: contexts are initial config, not reactive props

  // Sync displayed context IDs. In a store the host owns, they stay until the
  // host passes some.
  const follows = useRef(!ownedByHost);
  useEffect(() => {
    if (displayedContextIds !== undefined) follows.current = true;
    if (!follows.current) return;
    actions.setDisplayedContexts(displayedContextIds ? [...displayedContextIds] : []);
  }, [displayedContextIds]); // eslint-disable-line react-hooks/exhaustive-deps -- actions is stable (it belongs to the store)

  return null;
}

function AnnotatorInner({
  images,
  showFilmstrip: showFilmstripProp,
  showGridControls: showGridControlsProp,
  showContextSwitcher: showContextSwitcherProp,
  showViewControls: showViewControlsProp,
  showFullscreenControl,
  filmstripPosition: filmstripPositionProp,
  maxGridSize,
  style,
  showFps,
  showStatusBar: showStatusBarProp,
  contextLabel = 'Context',
  noContextLabel,
}: Omit<AnnotatorProps, keyof AnnotatorProviderProps>) {
  const { uiState, fullscreenTargetRef, activeImageId } = useAnnotator();

  // React calls a ref callback with null on unmount, so no explicit cleanup.
  const setRootRef = useCallback(
    (el: HTMLDivElement | null) => {
      fullscreenTargetRef.element = el;
    },
    [fullscreenTargetRef],
  );

  const filmstripPosition = filmstripPositionProp ?? 'left';
  const showFilmstrip = showFilmstripProp !== false;
  const showGridControls = showGridControlsProp === true;
  const showContextSwitcher = showContextSwitcherProp === true;
  const showViewControls = showViewControlsProp !== false;
  const showStatusBar = showStatusBarProp !== false;
  const switcherLabel = contextLabel === '' ? undefined : `${contextLabel}:`;
  const maxCols = maxGridSize?.columns ?? 4;
  const maxRows = maxGridSize?.rows ?? 4;
  const isHorizontalFilmstrip = filmstripPosition === 'bottom';

  return (
    <div
      ref={setRootRef}
      data-testid="annotator-root"
      style={{
        display: 'flex',
        flexDirection: 'column',
        width: '100%',
        height: '100%',
        // The root painted nothing of its own, so in fullscreen the black
        // ::backdrop showed through wherever the flex children did not reach.
        // Matches the toolbar bar so the annotator reads as one surface.
        background: '#1a1a1a',
        ...style,
      }}
    >
      <div
        style={{
          display: 'flex',
          // Wrap rather than overflow: the root does not scroll, so controls
          // pushed past its right edge were clipped and unreachable (#147).
          flexWrap: 'wrap',
          alignItems: 'center',
          gap: '4px 12px',
          background: '#1a1a1a',
          padding: '4px 8px',
        }}
      >
        <Toolbar />
        {/* Sits next to the tools rather than pinned to the right edge with
            `marginLeft: auto`: its grid popover opens rightward from the
            button, so anchoring it at the edge clipped it whenever the
            annotator container was narrow. */}
        {showGridControls && <GridControls maxColumns={maxCols} maxRows={maxRows} />}
        {showViewControls && <ViewControls showFullscreenControl={showFullscreenControl} />}
        {showContextSwitcher && <ContextSwitcher label={switcherLabel} />}
      </div>
      <div
        style={{
          display: 'flex',
          flexDirection: isHorizontalFilmstrip ? 'column' : 'row',
          flex: '1',
          minHeight: '0',
        }}
      >
        {showFilmstrip && filmstripPosition === 'left' && (
          <Filmstrip images={images} position="left" />
        )}
        <div style={{ flex: '1', minWidth: '0', minHeight: '0' }}>
          <GridView
            columns={uiState.gridColumns}
            rows={uiState.gridRows}
            maxColumns={maxCols}
            maxRows={maxRows}
            images={images}
          />
        </div>
        {showFilmstrip && filmstripPosition === 'right' && (
          <Filmstrip images={images} position="right" />
        )}
        {showFilmstrip && filmstripPosition === 'bottom' && (
          <Filmstrip images={images} position="bottom" />
        )}
      </div>
      {showStatusBar && (
        <StatusBar
          imageId={activeImageId}
          showFps={showFps}
          contextLabel={contextLabel}
          noContextLabel={noContextLabel}
        />
      )}
    </div>
  );
}

export default function Annotator({
  images,
  contexts,
  displayedContextIds,
  showFilmstrip,
  showGridControls,
  showContextSwitcher,
  showViewControls,
  showFullscreenControl,
  filmstripPosition,
  maxGridSize,
  style,
  showFps,
  showStatusBar,
  contextLabel,
  noContextLabel,
  providerChildren,
  ...providerProps
}: AnnotatorProps & {
  /** A store the host created; see {@link AnnotatorWithStoreProps}. */
  readonly store?: AnnotatorStore | undefined;
}) {
  return (
    <AnnotatorProvider {...providerProps}>
      <AnnotatorSetup
        contexts={contexts}
        displayedContextIds={displayedContextIds}
        ownedByHost={(providerProps.store ?? undefined) !== undefined}
      />
      <AnnotatorInner
        images={images}
        contexts={contexts}
        showFilmstrip={showFilmstrip}
        showGridControls={showGridControls}
        showContextSwitcher={showContextSwitcher}
        showViewControls={showViewControls}
        showFullscreenControl={showFullscreenControl}
        filmstripPosition={filmstripPosition}
        maxGridSize={maxGridSize}
        style={style}
        showFps={showFps}
        showStatusBar={showStatusBar}
        contextLabel={contextLabel}
        noContextLabel={noContextLabel}
      />
      {providerChildren}
    </AnnotatorProvider>
  );
}
