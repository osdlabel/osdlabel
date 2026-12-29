import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createComponent, untrack } from 'solid-js';
import { render } from 'solid-js/web';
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
import { openViewers } from './stub-viewer.js';

/**
 * Vertex-edit mode and a change of the active context (#271): the shape being
 * edited is read-only from then on, so no key may change or delete it. A real
 * Fabric canvas and the real provider, hook, tools and overlay. Mirrored for
 * React in `packages/react/tests/unit/components/viewer-cell-vertex-edit.test.tsx`.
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
const contextA = createAnnotationContextId('ctx-a');
const contextB = createAnnotationContextId('ctx-b');
const polygonId = createAnnotationId('a1');
const polygon = createAnnotationFromGeometry(
  {
    type: 'polygon',
    points: [
      { x: 100, y: 100 },
      { x: 200, y: 100 },
      { x: 200, y: 200 },
      { x: 100, y: 200 },
    ],
  },
  { id: polygonId, imageId, contextId: contextA, toolType: 'polyline' },
);

let overlay: FabricOverlay | undefined;
let current: ReturnType<typeof useAnnotator> | undefined;
let dispose: (() => void) | undefined;
const annotator = () => current!;
/** Runs `fn` against the actions, as a host would. */
const run = (fn: (actions: ReturnType<typeof useAnnotator>['actions']) => void): void =>
  fn(annotator().actions);
/** How many points the stored polygon has, or `undefined` once it is deleted. */
const pointCount = (): number | undefined => {
  const geometry = annotator().annotationState.byImage[imageId]?.[polygonId]?.geometry;
  return geometry?.type === 'polygon' ? geometry.points.length : undefined;
};
const polygonObject = () => overlay!.canvas.getObjects().find((o) => o.id === polygonId);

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
        vertexEditLongPressMs: 20,
        get children() {
          // Untracked, as a component body is.
          return untrack(() => {
            const ctx = useAnnotator();
            current = ctx;
            ctx.actions.addAnnotation(polygon);
            ctx.actions.assignImageToCell(0, imageId);
            ctx.actions.setContexts([
              { id: contextA, label: 'A', tools: [{ type: 'polyline' }] },
              { id: contextB, label: 'B', tools: [{ type: 'polyline' }] },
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
  openViewers();
  await vi.waitFor(() => expect(polygonObject()).toBeDefined());
}

type XY = { readonly x: number; readonly y: number };

function fire(type: 'pointerdown' | 'pointermove' | 'pointerup', at: XY): void {
  overlay!.canvas.upperCanvasEl.dispatchEvent(
    new MouseEvent(type, {
      clientX: at.x,
      clientY: at.y,
      bubbles: type !== 'pointerdown',
      cancelable: true,
    }),
  );
}

/** Enters vertex-edit mode with a long press on the polygon's body. */
async function longPress(): Promise<void> {
  fire('pointerdown', { x: 130, y: 160 });
  await vi.waitFor(() => expect(polygonObject()!.controls).toHaveProperty('p0'));
  fire('pointerup', { x: 130, y: 160 });
}

/** Presses and releases the third vertex, which makes it the Delete target. */
async function pressVertex(): Promise<void> {
  fire('pointerdown', { x: 200, y: 200 });
  fire('pointerup', { x: 200, y: 200 });
}

/** Drags the third vertex outwards; the commit waits for a microtask. */
async function dragVertex(): Promise<void> {
  fire('pointerdown', { x: 200, y: 200 });
  fire('pointermove', { x: 220, y: 220 });
  fire('pointermove', { x: 230, y: 230 });
  fire('pointerup', { x: 230, y: 230 });
  await Promise.resolve();
}

/** Presses Delete, twice: once for the editor, once more for whatever is behind it. */
async function pressDelete(): Promise<void> {
  for (let i = 0; i < 2; i++) {
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true }));
    await Promise.resolve();
  }
}

/** Waits until the polygon is back on the canvas as a read-only object. */
const rebuiltReadOnly = () =>
  vi.waitFor(() => expect(polygonObject()).toMatchObject({ _readOnly: true }));

describe('ViewerCell and vertex editing when the active context changes', () => {
  beforeEach(() => {
    overlay = undefined;
  });
  afterEach(() => {
    dispose?.();
    dispose = undefined;
  });

  it('deletes the pressed vertex while the context stays active', async () => {
    await mountCell();
    await longPress();
    await pressVertex();
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true }));
    await vi.waitFor(() => expect(pointCount()).toBe(3));
  });

  it('goes on editing the rebuilt polygon after an edit in the active context', async () => {
    await mountCell();
    await longPress();
    const before = polygonObject();
    await dragVertex();
    await vi.waitFor(() => {
      expect(polygonObject()).toBeDefined();
      expect(polygonObject()).not.toBe(before);
    });
    expect(polygonObject()!.controls).toHaveProperty('p0');
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true }));
    await vi.waitFor(() => expect(pointCount()).toBe(3));
  });

  it('leaves the polygon alone when onAnnotationsChange changes the context', async () => {
    await mountCell({ onAnnotationsChange: () => annotator().actions.setActiveContext(contextB) });
    await longPress();
    await dragVertex();
    await rebuiltReadOnly();
    expect(polygonObject()!.controls).not.toHaveProperty('p0');
    expect(overlay!.canvas.getActiveObject()).toBeUndefined();
    await pressDelete();
    expect(pointCount()).toBe(4);
  });

  it('leaves the polygon alone when the context changes with nothing being dragged', async () => {
    await mountCell();
    await longPress();
    await pressVertex();
    run((a) => a.setActiveContext(contextB));
    await rebuiltReadOnly();
    await pressDelete();
    expect(pointCount()).toBe(4);
  });

  it('leaves the polygon alone when the key comes before the rebuild has landed', async () => {
    await mountCell();
    await longPress();
    await pressVertex();
    run((a) => a.setActiveContext(contextB));
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true }));
    await rebuiltReadOnly();
    await pressDelete();
    expect(pointCount()).toBe(4);
  });

  it('leaves the polygon alone when its context is no longer displayed either', async () => {
    await mountCell();
    await longPress();
    await pressVertex();
    run((a) => {
      a.setDisplayedContexts([]);
      a.setActiveContext(contextB);
    });
    await vi.waitFor(() => expect(polygonObject()).toBeUndefined());
    await pressDelete();
    expect(pointCount()).toBe(4);
  });

  it('leaves the polygon alone when the context changes during the long press', async () => {
    await mountCell();
    fire('pointerdown', { x: 130, y: 160 });
    run((a) => a.setActiveContext(contextB));
    await rebuiltReadOnly();
    // Past the long-press delay.
    await new Promise((resolve) => setTimeout(resolve, 40));
    fire('pointerup', { x: 130, y: 160 });
    expect(overlay!.canvas.getActiveObject()).toBeUndefined();
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await pressDelete();
    expect(pointCount()).toBe(4);
  });

  it('leaves the polygon alone with a drawing tool, whose selection outlives the editing', async () => {
    // Selected with the select tool, then edited with the polyline tool, which
    // does not track Fabric's selection: `selectedAnnotationId` still names the
    // polygon when the host's own Delete handling gets the key.
    await mountCell();
    fire('pointerdown', { x: 130, y: 160 });
    fire('pointerup', { x: 130, y: 160 });
    run((a) => {
      a.setActiveTool('polyline');
      a.setSelectedAnnotation(polygonId);
    });
    await longPress();
    await pressVertex();
    run((a) => a.setActiveContext(contextB));
    await rebuiltReadOnly();
    await pressDelete();
    expect(pointCount()).toBe(4);
  });
});
