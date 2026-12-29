import { createSignal, Show } from 'solid-js';
import { render } from 'solid-js/web';
import { Annotator, createAnnotatorStore } from '@osdlabel/solid';
import { HOST_IMAGES, hostContexts, hostRectangle, readHostState } from './host-store-harness.js';

/**
 * An `<Annotator>` on a store the page creates and owns, with a bar of the
 * page's own controls outside it (#229): a button that unmounts and remounts
 * the annotator, buttons that write to the store whether it is mounted or not,
 * and readouts of the store and of how often `onAnnotationsChange` was called.
 * `apps/dev-react` serves the same page.
 */
function Host() {
  const store = createAnnotatorStore();
  const [mounted, setMounted] = createSignal(true);
  const [changes, setChanges] = createSignal(0);
  return (
    <div style={{ display: 'flex', 'flex-direction': 'column', width: '900px', height: '100%' }}>
      <div data-testid="host-bar">
        <button data-testid="host-toggle" onClick={() => setMounted((m) => !m)}>
          {mounted() ? 'Unmount' : 'Mount'}
        </button>
        <button data-testid="host-add" onClick={() => store.actions.addAnnotation(hostRectangle())}>
          Add
        </button>
        <button data-testid="host-rotate" onClick={() => store.actions.rotateActiveImageCW()}>
          Rotate
        </button>
        <span data-testid="host-count">{store.constraintStatus().rectangle.currentCount}</span>
        <span data-testid="host-changes">{changes()}</span>
        <pre data-testid="host-state" hidden>
          {readHostState(store.annotationState, store.uiState, store.contextState)}
        </pre>
      </div>
      <Show when={mounted()}>
        <div style={{ flex: '1', 'min-height': '0' }}>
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
      </Show>
    </div>
  );
}

const root = document.getElementById('app');
if (root) render(() => <Host />, root);
