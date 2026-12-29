import { useState, useSyncExternalStore } from 'react';
import { createRoot } from 'react-dom/client';
import { Annotator, createAnnotatorStore } from '@osdlabel/react';
import {
  HOST_IMAGES,
  hostContexts,
  hostRectangle,
  readHostState,
} from '../../dev/src/host-store-harness.js';

/**
 * An `<Annotator>` on a store the page creates and owns, with a bar of the
 * page's own controls outside it (#229): a button that unmounts and remounts
 * the annotator, buttons that write to the store whether it is mounted or not,
 * and readouts of the store and of how often `onAnnotationsChange` was called.
 * The counterpart of `apps/dev/host-store.html`.
 */
function Host() {
  const [store] = useState(() => createAnnotatorStore());
  const { annotationState, uiState, contextState } = useSyncExternalStore(
    store.subscribe,
    store.getSnapshot,
  );
  const [mounted, setMounted] = useState(true);
  const [changes, setChanges] = useState(0);
  return (
    <div style={{ display: 'flex', flexDirection: 'column', width: '900px', height: '100%' }}>
      <div data-testid="host-bar">
        <button data-testid="host-toggle" onClick={() => setMounted((m) => !m)}>
          {mounted ? 'Unmount' : 'Mount'}
        </button>
        <button data-testid="host-add" onClick={() => store.actions.addAnnotation(hostRectangle())}>
          Add
        </button>
        <button data-testid="host-rotate" onClick={() => store.actions.rotateActiveImageCW()}>
          Rotate
        </button>
        <span data-testid="host-count">{store.getConstraintStatus().rectangle.currentCount}</span>
        <span data-testid="host-changes">{changes}</span>
        <pre data-testid="host-state" hidden>
          {readHostState(annotationState, uiState, contextState)}
        </pre>
      </div>
      {mounted && (
        <div style={{ flex: '1', minHeight: '0' }}>
          <Annotator
            store={store}
            images={HOST_IMAGES}
            contexts={hostContexts()}
            showGridControls
            showContextSwitcher
            onAnnotationsChange={() => setChanges((n) => n + 1)}
            testMode
          />
        </div>
      )}
    </div>
  );
}

const root = document.getElementById('app');
if (root) createRoot(root).render(<Host />);
