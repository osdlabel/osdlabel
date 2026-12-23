import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createComponent, untrack } from 'solid-js';
import { render } from 'solid-js/web';
import { ActiveSelection } from 'fabric';
import { createAnnotationId } from '@osdlabel/annotation';
import { createAnnotationContextId } from '@osdlabel/annotation-context';
import { initFabricModule } from '@osdlabel/fabric-annotations';
import type { FabricOverlay } from '@osdlabel/fabric-osd';
import { createImageId } from '@osdlabel/viewer-api';
import { createAnnotationFromGeometry } from 'osdlabel';
import {
  AnnotatorProvider,
  useAnnotator,
  type AnnotatorProviderProps,
} from '../../../src/state/annotator-context.js';
import ViewerCell from '../../../src/components/ViewerCell.js';

/**
 * An edit of a multi-selection selects the same annotations again as the
 * rebuild it causes adds their new objects (`reselectWhenAdded`), from inside
 * `object:added` and only if they are selectable. So each object must carry the
 * overlay's decision before it is added, not after. A real Fabric canvas and
 * the real provider, hook and overlay: a fake canvas fires no `object:added`.
 * Mirrored for React in
 * `packages/react/tests/unit/components/viewer-cell-reselect.test.tsx`.
 */

/**
 * An open OSD viewer as far as `FabricOverlay` needs one, at an identity view:
 * the overlay, its Fabric canvas and the canvas's events are the real ones.
 */
const openHandlers: (() => void)[] = [];
function createViewer(options: { readonly element: HTMLElement }): unknown {
  const size = { x: 800, y: 600 };
  const same = (p: { x: number; y: number }) => ({ x: p.x, y: p.y });
  return {
    canvas: options.element,
    viewport: {
      getContainerSize: () => size,
      getFlip: () => false,
      setFlip: vi.fn(),
      getRotation: () => 0,
      setRotation: vi.fn(),
      applyConstraints: vi.fn(),
      resize: vi.fn(),
      pointFromPixel: same,
      imageToViewerElementCoordinates: same,
      viewerElementToImageCoordinates: same,
    },
    drawer: { canvas: document.createElement('canvas') },
    world: { getItemCount: () => 0, getItemAt: () => undefined },
    isOpen: () => false,
    forceResize: vi.fn(),
    setMouseNavEnabled: vi.fn(),
    addHandler: (event: string, handler: () => void) => {
      if (event === 'open') openHandlers.push(handler);
    },
    removeHandler: vi.fn(),
    close: vi.fn(),
    destroy: vi.fn(),
  };
}

vi.mock('openseadragon', async () => {
  const actual = await vi.importActual<{ readonly default: object }>('openseadragon');
  // The constructor is replaced; the statics (`MouseTracker`, …) stay real.
  return {
    default: Object.assign(
      (options: { readonly element: HTMLElement }) => createViewer(options),
      actual.default,
    ),
  };
});

vi.mock('@osdlabel/osd-helper', async () => ({
  ...(await vi.importActual<typeof import('@osdlabel/osd-helper')>('@osdlabel/osd-helper')),
  // The stub viewer has no drawer to correct; `prepareViewer` has its own tests.
  prepareViewer: vi.fn(),
  openImage: vi.fn(),
}));

initFabricModule();

const imageId = createImageId('img-1');
const contextA = createAnnotationContextId('ctx-a');
const contextB = createAnnotationContextId('ctx-b');

/** A 40x40 rectangle annotation at (x, y). */
const rect = (id: string, contextId: typeof contextA, x: number, y: number) =>
  createAnnotationFromGeometry(
    { type: 'rectangle', origin: { x, y }, width: 40, height: 40, rotation: 0 },
    { id: createAnnotationId(id), imageId, contextId, toolType: 'rectangle' },
  );

let overlay: FabricOverlay | undefined;
let current: ReturnType<typeof useAnnotator> | undefined;
let dispose: (() => void) | undefined;
const annotator = () => current!;
const annotationsOf = () => annotator().annotationState.byImage[imageId]!;

async function mountCell(
  props: Pick<AnnotatorProviderProps, 'onAnnotationsChange'> = {},
): Promise<void> {
  // In the document: Fabric measures its canvas against it.
  const container = document.createElement('div');
  document.body.append(container);
  const unmount = render(
    () =>
      createComponent(AnnotatorProvider, {
        ...props,
        get children() {
          // Untracked, as a component body is.
          return untrack(() => {
            const ctx = useAnnotator();
            current = ctx;
            for (const annotation of [
              rect('a1', contextA, 100, 100),
              rect('a2', contextA, 200, 100),
              rect('b1', contextB, 400, 300),
            ]) {
              ctx.actions.addAnnotation(annotation);
            }
            ctx.actions.assignImageToCell(0, imageId);
            ctx.actions.setContexts([
              { id: contextA, label: 'A', tools: [{ type: 'rectangle' }] },
              { id: contextB, label: 'B', tools: [{ type: 'rectangle' }] },
            ]);
            ctx.actions.setActiveContext(contextA);
            ctx.actions.setDisplayedContexts([contextA, contextB]);
            ctx.actions.setActiveTool('select');
            return createComponent(ViewerCell, {
              imageSource: { id: imageId, tileSource: 'x.png' },
              isActive: true,
              cellIndex: 0,
              onActivate: () => {},
              onOverlayReady: (ov) => {
                overlay = ov;
              },
            });
          });
        },
      }),
    container,
  );
  dispose = () => {
    unmount();
    container.remove();
  };
  openHandlers[0]!();
  await vi.waitFor(() => expect(overlay!.canvas.getObjects()).toHaveLength(3));
}

type XY = { readonly x: number; readonly y: number };

/** Presses at `from`, moves to `to` and releases, as `FabricOverlay` forwards it to Fabric. */
async function drag(from: XY, to: XY): Promise<void> {
  const fire = (type: 'pointerdown' | 'pointermove' | 'pointerup', at: XY) =>
    overlay!.canvas.upperCanvasEl.dispatchEvent(
      new MouseEvent(type, {
        clientX: at.x,
        clientY: at.y,
        bubbles: type !== 'pointerdown',
        cancelable: true,
      }),
    );
  fire('pointerdown', from);
  fire('pointermove', { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 });
  fire('pointermove', to);
  fire('pointerup', to);
  // The commit waits for a microtask.
  await Promise.resolve();
}

const rectObject = (id: string) => overlay!.canvas.getObjects().find((o) => o.id === id);
const origins = () => {
  const stored = annotationsOf();
  return ['a1', 'a2'].map((id) => {
    const geometry = stored[createAnnotationId(id)]!.geometry;
    if (geometry.type !== 'rectangle') throw new Error('expected a rectangle');
    return geometry.origin;
  });
};
/** Ids Fabric has selected, and whether as one group. */
const selection = () => ({
  ids: overlay!.canvas.getActiveObjects().map((o) => o.id),
  group: overlay!.canvas.getActiveObject() instanceof ActiveSelection,
});

/**
 * Drag-boxes context A's two rectangles and drags them by (30, 20), then waits
 * for the rebuild the commit causes.
 */
async function moveBothOfA(): Promise<void> {
  await drag({ x: 60, y: 60 }, { x: 280, y: 180 });
  expect(selection()).toEqual({ ids: ['a1', 'a2'], group: true });
  const before = rectObject('a1');
  await drag({ x: 120, y: 120 }, { x: 150, y: 140 });
  expect(origins()).toEqual([
    { x: 130, y: 120 },
    { x: 230, y: 120 },
  ]);
  // The rebuild has landed: new objects, the other context's included.
  await vi.waitFor(() => {
    expect(rectObject('a1')).toBeDefined();
    expect(rectObject('a1')).not.toBe(before);
    expect(rectObject('b1')).toBeDefined();
  });
}

describe('ViewerCell and the selection a multi-selection edit restores', () => {
  beforeEach(() => {
    openHandlers.length = 0;
    overlay = undefined;
  });
  afterEach(() => {
    dispose?.();
    dispose = undefined;
  });

  it('selects the same annotations again after an edit, and they can be moved again', async () => {
    await mountCell();
    await moveBothOfA();
    expect(selection()).toEqual({ ids: ['a1', 'a2'], group: true });

    await drag({ x: 150, y: 140 }, { x: 160, y: 150 });
    expect(origins()).toEqual([
      { x: 140, y: 130 },
      { x: 240, y: 130 },
    ]);
  });

  it('does not select them again once their context is no longer the active one', async () => {
    // The host moves on to context B when it hears of the edit, before the
    // rebuild has brought the edited shapes back. They come back read-only:
    // `object:added` listeners must find them so, or the restored selection
    // is a draggable group of shapes outside the active context.
    await mountCell({ onAnnotationsChange: () => annotator().actions.setActiveContext(contextB) });
    await moveBothOfA();
    expect(annotator().contextState.activeContextId).toBe(contextB);
    expect(rectObject('a1')).toMatchObject({ _readOnly: true, selectable: false, evented: false });
    expect(rectObject('b1')).toMatchObject({ _readOnly: false, selectable: true, evented: true });
    expect(selection()).toEqual({ ids: [], group: false });

    await drag({ x: 150, y: 140 }, { x: 180, y: 170 });
    expect(origins()).toEqual([
      { x: 130, y: 120 },
      { x: 230, y: 120 },
    ]);
  });
});
