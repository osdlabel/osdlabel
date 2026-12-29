import { afterEach, describe, expect, it, vi } from 'vitest';
import { createComponent, createEffect, createRoot, untrack } from 'solid-js';
import { render } from 'solid-js/web';
import { createAnnotationId } from '@osdlabel/annotation';
import { createAnnotationContextId, type AnnotationContext } from '@osdlabel/annotation-context';
import { initFabricModule } from '@osdlabel/fabric-annotations';
import { createImageId } from '@osdlabel/viewer-api';
import { createAnnotationFromGeometry, type OsdAnnotation } from 'osdlabel';
import { createAnnotatorStore, type AnnotatorStore } from '../../../src/state/annotator-store.js';
import { useAnnotator } from '../../../src/state/annotator-context.js';
import Annotator from '../../../src/components/Annotator.js';
import { openViewers } from './stub-viewer.js';

/**
 * An annotator unmounted and mounted again on one store (#229), down to the
 * canvas: a real Fabric canvas with the stock `<Annotator>`, its grid, cells
 * and tools. What the store itself keeps is in `state/annotator-store.test`.
 * Mirrored for React in `packages/react/tests/unit/components/annotator-remount.test.tsx`.
 */
vi.mock('openseadragon', async () => (await import('./stub-viewer.js')).mockOpenSeadragon());
vi.mock('@osdlabel/osd-helper', async () => ({
  ...(await vi.importActual<typeof import('@osdlabel/osd-helper')>('@osdlabel/osd-helper')),
  // The stub viewer has no drawer to correct; `prepareViewer` has its own tests.
  prepareViewer: vi.fn(),
  openImage: vi.fn(),
}));

initFabricModule();

const imageId = createImageId('img-1');
const contextId = createAnnotationContextId('ctx-a');
const a1 = createAnnotationId('a1');
const images = [{ id: imageId, tileSource: 'x.png' }];
const contexts: AnnotationContext[] = [
  { id: contextId, label: 'A', tools: [{ type: 'rectangle' }, { type: 'segmentationBrush' }] },
];
const rect = (id: string, x = 100) =>
  createAnnotationFromGeometry(
    { type: 'rectangle', origin: { x, y: 100 }, width: 40, height: 40, rotation: 0 },
    { id: createAnnotationId(id), imageId, contextId, toolType: 'rectangle' },
  );

/** A store with the rectangle on image 1, which cell 0 shows. */
function createHostStore(tool: 'select' | 'rectangle' | 'segmentationBrush'): AnnotatorStore {
  const store = createAnnotatorStore();
  store.actions.addAnnotation(rect(a1));
  store.actions.assignImageToCell(0, imageId);
  store.actions.setActiveTool(tool);
  return store;
}
const selected = (store: AnnotatorStore) => store.uiState.selectedAnnotationId;
const stored = (store: AnnotatorStore) => Object.keys(store.annotationState.byImage[imageId] ?? {});

interface TestCanvas {
  getObjects(): { readonly id?: string }[];
  getActiveObject(): { readonly id?: string } | undefined;
  readonly upperCanvasEl: HTMLCanvasElement;
}
/** The canvas of cell 0, as `testMode` publishes it. */
function canvas(): TestCanvas {
  for (const el of document.querySelectorAll('[data-testid="grid-cell-0"] *')) {
    const { __osdOverlay } = el as Element & { __osdOverlay?: { readonly canvas: TestCanvas } };
    if (__osdOverlay) return __osdOverlay.canvas;
  }
  throw new Error('the cell has no overlay');
}
const drawn = () =>
  canvas()
    .getObjects()
    .flatMap((o) => o.id ?? []);
/** The annotation the canvas marks as selected. */
const marked = () => canvas().getActiveObject()?.id;

/** Lets the canvas rebuild, which is asynchronous. */
const settled = () => new Promise<void>((resolve) => setTimeout(resolve, 20));
function fire(
  type: 'pointerdown' | 'pointermove' | 'pointerup',
  x: number,
  shiftKey = false,
): void {
  canvas().upperCanvasEl.dispatchEvent(
    new MouseEvent(type, {
      clientX: x,
      shiftKey,
      clientY: 120,
      // The brush takes a move with no button down for a release it missed.
      buttons: type === 'pointerup' ? 0 : 1,
      bubbles: type !== 'pointerdown',
      cancelable: true,
    }),
  );
}
const press = (key: string) =>
  void window.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));

let dispose: (() => void) | undefined;
/** Mounts the stock annotator, its viewer open. Returns the unmount. */
async function mountAnnotator(
  store: AnnotatorStore,
  onAnnotationsChange?: (annotations: OsdAnnotation[]) => void,
): Promise<() => void> {
  const container = document.body.appendChild(document.createElement('div'));
  const unmount = render(
    () =>
      createComponent(Annotator, { images, contexts, store, onAnnotationsChange, testMode: true }),
    container,
  );
  dispose = () => {
    unmount();
    container.remove();
    dispose = undefined;
  };
  openViewers();
  await settled();
  return dispose;
}

describe('an annotator mounted again on the same store', () => {
  afterEach(() => dispose?.());

  it('keeps the selection in the store, though the new canvas marks nothing', async () => {
    const store = createHostStore('select');
    const unmount = await mountAnnotator(store);
    fire('pointerdown', 120);
    fire('pointerup', 120);
    expect(selected(store)).toBe(a1);
    expect(marked()).toBe(a1);

    unmount();
    // The select tool lets go of its object as it goes; the user deselected nothing.
    expect(selected(store)).toBe(a1);
    press('Delete');
    expect(stored(store)).toHaveLength(1);

    await mountAnnotator(store);
    expect(drawn()).toEqual([a1]);
    expect(selected(store)).toBe(a1);
    // Observed, not wanted: whether the selection is marked on a canvas built
    // anew, and what Delete does while it is not, is for #279 to decide, as after
    // a change of the grid. Until then Delete removes an annotation that nothing
    // shows as selected.
    expect(marked()).toBeUndefined();
    press('Delete');
    expect(stored(store)).toEqual([]);
  });

  it('marks nothing when the selected annotation was deleted meanwhile', async () => {
    const store = createHostStore('select');
    store.actions.setSelectedAnnotation(a1);
    (await mountAnnotator(store))();
    store.actions.deleteAnnotation(a1, imageId);
    await mountAnnotator(store);
    expect(drawn()).toEqual([]);
    expect(marked()).toBeUndefined();
  });

  it('keeps a tool the host chose before the first mount, which only the contexts enable', async () => {
    const store = createHostStore('rectangle');
    await mountAnnotator(store);
    expect(store.uiState.activeTool).toBe('rectangle');
  });

  it('draws what the host wrote while it was unmounted, and from outside while it is mounted', async () => {
    const store = createHostStore('select');
    (await mountAnnotator(store))();
    store.actions.addAnnotation(rect('a2'));
    await mountAnnotator(store);
    expect(drawn()).toEqual(['a1', 'a2']);
    store.actions.addAnnotation(rect('a3'));
    await settled();
    expect(drawn()).toEqual(['a1', 'a2', 'a3']);
  });

  it('drops a brush stroke still held as it unmounts', async () => {
    const store = createHostStore('segmentationBrush');
    const onAnnotationsChange = vi.fn();
    const unmount = await mountAnnotator(store, onAnnotationsChange);
    fire('pointerdown', 300);
    fire('pointermove', 360);
    unmount();
    expect(stored(store)).toEqual([a1]);
    expect(onAnnotationsChange).not.toHaveBeenCalled();

    // The same stroke, released, is kept: the one above did paint.
    await mountAnnotator(store, onAnnotationsChange);
    fire('pointerdown', 300);
    fire('pointermove', 360);
    fire('pointerup', 360);
    expect(stored(store)).toHaveLength(2);
    expect(onAnnotationsChange).toHaveBeenCalledTimes(1);
  });

  describe('with a drag still held as it unmounts', () => {
    const origins = (store: AnnotatorStore) =>
      Object.values(store.annotationState.byImage[imageId]!).map((a) =>
        a.geometry.type === 'rectangle' ? a.geometry.origin.x : undefined,
      );
    /** Both rectangles, with `ids` of them selected, dragged 30 to the right, the button down. */
    async function dragging(ids: 1 | 2) {
      const store = createHostStore('select');
      store.actions.addAnnotation(rect('a2', 300));
      const onAnnotationsChange = vi.fn();
      const unmount = await mountAnnotator(store, onAnnotationsChange);
      fire('pointerdown', 120);
      fire('pointerup', 120);
      if (ids === 2) {
        fire('pointerdown', 320, true);
        fire('pointerup', 320, true);
      }
      fire('pointerdown', 120);
      fire('pointermove', 130);
      fire('pointermove', 150);
      return { store, unmount, onAnnotationsChange };
    }

    it.each([1, 2] as const)('drops the edit of %i selected', async (ids) => {
      const { store, unmount, onAnnotationsChange } = await dragging(ids);
      unmount();
      await settled();
      expect(origins(store)).toEqual([100, 300]);
      expect(onAnnotationsChange).not.toHaveBeenCalled();
    });

    it.each([1, 2] as const)('keeps an edit of %i released just before', async (ids) => {
      const { store, unmount } = await dragging(ids);
      // The commit waits for a microtask, by when the annotator is gone.
      fire('pointerup', 150);
      expect(origins(store)).toEqual([100, 300]);
      unmount();
      await settled();
      expect(origins(store)).toEqual(ids === 2 ? [130, 330] : [130, 300]);
    });
  });

  it('tells the brush of a load the host makes, on the second annotator as on the first', async () => {
    // After a load only the release commits an open stroke, so that it is not
    // carried into the document just loaded. Without the load, the change of tool
    // would commit it.
    const store = createHostStore('segmentationBrush');
    (await mountAnnotator(store))();
    await mountAnnotator(store);
    fire('pointerdown', 300);
    fire('pointermove', 360);
    store.actions.loadAnnotations({});
    store.actions.setActiveTool('select');
    expect(stored(store)).toEqual([]);
  });
});

describe('an annotator without a store, unmounted', () => {
  afterEach(() => dispose?.());

  /** Mounts one whose child hands its context value out, as a host may capture it. */
  async function mountPrivate() {
    let captured: ReturnType<typeof useAnnotator> | undefined;
    const heard: (string | null)[] = [];
    const container = document.body.appendChild(document.createElement('div'));
    const unmount = render(
      () =>
        createComponent(Annotator, {
          images,
          contexts,
          testMode: true,
          get providerChildren() {
            return untrack(() => {
              captured = useAnnotator();
              captured.actions.addAnnotation(rect(a1));
              captured.actions.assignImageToCell(0, imageId);
              captured.actions.setActiveTool('select');
              return null;
            });
          },
        }),
      container,
    );
    const { uiState, annotationState } = captured!;
    const stop = createRoot((disposeRoot) => {
      createEffect(() => void heard.push(uiState.selectedAnnotationId));
      return disposeRoot;
    });
    dispose = () => {
      unmount();
      stop();
      container.remove();
      dispose = undefined;
    };
    openViewers();
    await settled();
    fire('pointerdown', 120);
    fire('pointerup', 120);
    expect(uiState.selectedAnnotationId).toBe(a1);
    heard.length = 0;
    return { uiState, annotationState, heard, unmount };
  }

  it('clears the selection, and says so to whoever follows it, as before #229', async () => {
    const { uiState, heard, unmount } = await mountPrivate();
    unmount();
    expect(uiState.selectedAnnotationId).toBeNull();
    expect(heard).toEqual([null]);
  });

  // This did change without a store: the edit used to be written, though
  // `onAnnotationsChange` was not told. React dropped it already.
  it('drops the edit of a drag still held, as with a store of the host', async () => {
    const { annotationState, unmount } = await mountPrivate();
    const before = JSON.stringify(annotationState);
    fire('pointerdown', 120);
    fire('pointermove', 130);
    fire('pointermove', 150);
    unmount();
    await settled();
    expect(JSON.stringify(annotationState)).toBe(before);
  });
});
