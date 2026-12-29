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
const image2 = createImageId('img-2');
const images = [
  { id: imageId, tileSource: 'x.png' },
  { id: image2, tileSource: 'y.png' },
];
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
  getObjects(): { readonly id?: string; readonly opacity: number }[];
  getActiveObject(): { readonly id?: string } | undefined;
  readonly upperCanvasEl: HTMLCanvasElement;
}
/** The canvas of a cell, as `testMode` publishes it. */
function canvas(cell = 0): TestCanvas {
  for (const el of document.querySelectorAll(`[data-testid="grid-cell-${cell}"] *`)) {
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
const marked = (cell = 0) => canvas(cell).getActiveObject()?.id;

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

  it('marks the selection on the new canvas, and Delete removes what it marks', async () => {
    const store = createHostStore('select');
    const unmount = await mountAnnotator(store);
    fire('pointerdown', 120);
    fire('pointerup', 120);
    expect(selected(store)).toBe(a1);
    expect(marked()).toBe(a1);

    unmount();
    expect(selected(store)).toBe(a1);
    press('Delete');
    expect(stored(store)).toHaveLength(1);

    await mountAnnotator(store);
    expect(drawn()).toEqual([a1]);
    expect(selected(store)).toBe(a1);
    expect(marked()).toBe(a1);
    press('Delete');
    expect(stored(store)).toEqual([]);
    expect(selected(store)).toBeNull();
    await settled();
    expect(drawn()).toEqual([]);
  });

  it('marks what the host selects from outside, mounted or not', async () => {
    const store = createHostStore('select');
    store.actions.addAnnotation(rect('a2', 300));
    const unmount = await mountAnnotator(store);
    store.actions.setSelectedAnnotation(createAnnotationId('a2'));
    expect(marked()).toBe('a2');
    store.actions.setSelectedAnnotation(null);
    expect(marked()).toBeUndefined();

    unmount();
    store.actions.setSelectedAnnotation(a1);
    await mountAnnotator(store);
    expect(marked()).toBe(a1);
    press('Delete');
    expect(stored(store)).toEqual(['a2']);
  });

  it('keeps a selection whose annotation was deleted while unmounted, naming nothing', async () => {
    // The new canvas never showed it, and cannot tell it from one the host is yet
    // to add, which #279 leaves alone too.
    const store = createHostStore('select');
    store.actions.setSelectedAnnotation(a1);
    (await mountAnnotator(store))();
    store.actions.deleteAnnotation(a1, imageId);
    store.actions.addAnnotation(rect('a2', 300));
    await mountAnnotator(store);
    expect(drawn()).toEqual(['a2']);
    expect(selected(store)).toBe(a1);
    expect(marked()).toBeUndefined();
    // Nor does Delete find anything to delete.
    press('Delete');
    expect(stored(store)).toEqual(['a2']);

    store.actions.setSelectedAnnotation(a1);
    store.actions.addAnnotation(rect(a1));
    await settled();
    expect(marked()).toBe(a1);
  });

  it('marks the selection in the active cell of two, once it shows the image', async () => {
    const store = createHostStore('select');
    store.actions.setGridDimensions(2, 1);
    store.actions.assignImageToCell(1, image2);
    store.actions.setActiveCell(1);
    store.actions.setSelectedAnnotation(a1);
    (await mountAnnotator(store))();
    await mountAnnotator(store);
    expect([marked(0), marked(1)]).toEqual([undefined, undefined]);
    store.actions.setActiveCell(0);
    await settled();
    expect([marked(0), marked(1)]).toEqual([a1, undefined]);
    store.actions.assignImageToCell(1, imageId);
    store.actions.setActiveCell(1);
    await settled();
    expect([marked(0), marked(1)]).toEqual([undefined, a1]);
  });

  describe('with another tool than the select tool on, as without an unmount', () => {
    it('a drawing tool: nothing is marked until the select tool is, and Delete still deletes', async () => {
      const store = createHostStore('rectangle');
      store.actions.setSelectedAnnotation(a1);
      (await mountAnnotator(store))();
      await mountAnnotator(store);
      expect(selected(store)).toBe(a1);
      expect(marked()).toBeUndefined();
      press('v');
      await settled();
      expect(marked()).toBe(a1);
      store.actions.setActiveTool('rectangle');
      expect(marked()).toBeUndefined();
      press('Delete');
      expect(stored(store)).toEqual([]);
    });

    it('the brush: the next stroke goes on with the selected mask, the others being dimmed', async () => {
      const store = createHostStore('segmentationBrush');
      const unmount = await mountAnnotator(store);
      const stroke = (x: number) => {
        fire('pointerdown', x);
        fire('pointermove', x + 40);
        fire('pointerup', x + 40);
      };
      stroke(300);
      const first = selected(store)!;
      store.actions.setSelectedAnnotation(null);
      stroke(500);
      const second = selected(store)!;
      expect(stored(store)).toEqual([a1, first, second]);
      store.actions.setSelectedAnnotation(first);
      unmount();

      await mountAnnotator(store);
      const opacity = (id: string) =>
        canvas()
          .getObjects()
          .find((o) => o.id === id)?.opacity;
      expect([opacity(first), opacity(second)]).toEqual([1, 0.4]);
      const width = () => {
        const { geometry } = store.annotationState.byImage[imageId]![first]!;
        return geometry.type === 'mask' ? geometry.width : 0;
      };
      const before = width();
      stroke(650);
      expect(stored(store)).toEqual([a1, first, second]);
      expect(width()).toBeGreaterThan(before);
    });
  });

  it.each<[string, 'select' | 'rectangle' | 'segmentationBrush', () => void]>([
    ['one marked', 'select', () => (fire('pointerdown', 120), fire('pointerup', 120))],
    [
      'two marked',
      'select',
      () => {
        fire('pointerdown', 120);
        fire('pointerup', 120);
        fire('pointerdown', 320, true);
        fire('pointerup', 320, true);
      },
    ],
    ['one held', 'select', () => fire('pointerdown', 120)],
    ['a drawing tool on it', 'rectangle', () => (fire('pointerdown', 120), fire('pointerup', 120))],
    [
      'a stroke open',
      'segmentationBrush',
      () => (fire('pointerdown', 300), fire('pointermove', 360)),
    ],
  ])('writes nothing to the selection as it unmounts: %s', async (_name, tool, setUp) => {
    const store = createHostStore(tool);
    store.actions.addAnnotation(rect('a2', 300));
    const unmount = await mountAnnotator(store);
    setUp();
    const before = selected(store);
    const heard: (string | null)[] = [];
    const stop = createRoot((disposeRoot) => {
      createEffect(() => void heard.push(selected(store)));
      return disposeRoot;
    });
    heard.length = 0;
    unmount();
    await settled();
    expect(selected(store)).toBe(before);
    expect(heard).toEqual([]);
    stop();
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

  it('keeps the selection, and writes nothing to it, as with a store of the host', async () => {
    const { uiState, heard, unmount } = await mountPrivate();
    unmount();
    expect(uiState.selectedAnnotationId).toBe(a1);
    expect(heard).toEqual([]);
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
