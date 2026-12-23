// Re-export everything from osdlabel (framework-agnostic shared code)
export * from 'osdlabel';

// State
export { annotationReducer, uiReducer, contextReducer } from './state/reducer.js';
export { createActions } from './state/actions.js';
export { AnnotatorProvider, useAnnotator } from './state/annotator-context.js';
export type { AnnotatorStoreReader, AnnotatorSnapshot } from './state/annotator-store.js';
export type {
  AnnotatorProviderProps,
  ActiveToolKeyHandlerRef,
  FullscreenTargetRef,
} from './state/annotator-context.js';

// Components
export { default as Annotator } from './components/Annotator.js';
export type { AnnotatorProps } from './components/Annotator.js';
export { default as ViewerCell } from './components/ViewerCell.js';
export { default as Toolbar } from './components/Toolbar.js';
export { default as StatusBar } from './components/StatusBar.js';
export { default as ContextSwitcher } from './components/ContextSwitcher.js';
export { default as GridView } from './components/GridView.js';
export { default as Filmstrip } from './components/Filmstrip.js';
export { default as GridControls } from './components/GridControls.js';
export { ViewControls } from './components/ViewControls.js';
export { default as FpsCounter } from './components/FpsCounter.js';

// Hooks
export { useConstraints } from './hooks/useConstraints.js';
export { useFullscreen } from './hooks/useFullscreen.js';
export type { UseFullscreenResult } from './hooks/useFullscreen.js';
export { useKeyboard } from './hooks/useKeyboard.js';

export { createAnnotatorStore } from './state/host-store.js';
export type {
  AnnotatorActions,
  AnnotatorStore,
  CreateAnnotatorStoreOptions,
} from './state/host-store.js';
export type { AnnotatorProviderWithStoreProps } from './state/annotator-context.js';
export type { AnnotatorWithStoreProps } from './components/Annotator.js';
