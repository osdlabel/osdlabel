import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createComponent, untrack } from 'solid-js';
import { render } from 'solid-js/web';
import { createAnnotationId } from '@osdlabel/annotation';
import { createAnnotationContextId } from '@osdlabel/annotation-context';
import { initFabricModule } from '@osdlabel/fabric-annotations';
import { createImageId } from '@osdlabel/viewer-api';
import { createAnnotationFromGeometry } from 'osdlabel';
import { AnnotatorProvider, useAnnotator } from '../../../src/state/annotator-context.js';
import GridView from '../../../src/components/GridView.js';
import { openViewers } from './stub-viewer.js';

/**
 * What a change of the grid does to the selection: it is dropped once no cell
 * shows its image any more, and kept while one does. A real Fabric canvas and
 * the real provider, grid, cells and tools, since what each binding did here
 * came from the order its effects ran in. Mirrored for React in
 * `packages/react/tests/unit/components/grid-selection.test.tsx`.
 */
vi.mock('openseadragon', async () => (await import('./stub-viewer.js')).mockOpenSeadragon());
vi.mock('@osdlabel/osd-helper', async () => ({
  ...(await vi.importActual<typeof import('@osdlabel/osd-helper')>('@osdlabel/osd-helper')),
  // The stub viewer has no drawer to correct; `prepareViewer` has its own tests.
  prepareViewer: vi.fn(),
  openImage: vi.fn(),
}));

initFabricModule();

const image1 = createImageId('img-1');
const image2 = createImageId('img-2');
const images = [
  { id: image1, tileSource: 'x.png' },
  { id: image2, tileSource: 'y.png' },
];
const context = createAnnotationContextId('ctx-a');
const a1 = createAnnotationId('a1');
const annotation = createAnnotationFromGeometry(
  { type: 'rectangle', origin: { x: 100, y: 100 }, width: 40, height: 40, rotation: 0 },
  { id: a1, imageId: image1, contextId: context, toolType: 'rectangle' },
);
const contexts = [
  {
    id: context,
    label: 'A',
    tools: [{ type: 'rectangle' }, { type: 'segmentationBrush' }] as const,
  },
];

let current: ReturnType<typeof useAnnotator> | undefined;
let dispose: (() => void) | undefined;
type Actions = ReturnType<typeof useAnnotator>['actions'];
const run = (fn: (actions: Actions) => void): void => fn(current!.actions);
const selected = () => current!.uiState.selectedAnnotationId;
const stored = (imageId: typeof image1) =>
  Object.values(current!.annotationState.byImage[imageId] ?? {});

/** Mounts a grid of `columns` cells showing `shown`, with the rectangle on image 1. */
async function mountGrid(columns: number, shown: readonly (typeof image1)[]): Promise<void> {
  const container = document.createElement('div');
  document.body.append(container);
  const unmount = render(
    () =>
      createComponent(AnnotatorProvider, {
        testMode: true,
        get children() {
          // Untracked, as a component body is.
          return untrack(() => {
            const ctx = useAnnotator();
            current = ctx;
            // Before the cells mount: with this order of effects, the canvas was
            // cleared while the old tool still listened, which dropped the selection.
            run((a) => {
              a.addAnnotation(annotation);
              a.setContexts(contexts.map((c) => ({ ...c, tools: [...c.tools] })));
              a.setActiveContext(context);
              a.setGridDimensions(columns, 1);
              shown.forEach((imageId, cell) => a.assignImageToCell(cell, imageId));
              a.setActiveTool('select');
            });
            return createComponent(GridView, {
              get columns() {
                return ctx.uiState.gridColumns;
              },
              rows: 1,
              maxColumns: 2,
              maxRows: 1,
              images,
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
  await settled();
}

interface TestOverlay {
  readonly canvas: { getObjects(): unknown[]; readonly upperCanvasEl: HTMLCanvasElement };
}
/** The overlay of a cell, as `testMode` publishes it. */
function overlayOf(cell: number): TestOverlay {
  const root = document.querySelector(`[data-testid="grid-cell-${cell}"]`)!;
  for (const el of root.querySelectorAll('*')) {
    const { __osdOverlay } = el as Element & { __osdOverlay?: TestOverlay };
    if (__osdOverlay) return __osdOverlay;
  }
  throw new Error(`cell ${cell} has no overlay`);
}

/** Lets the canvases rebuild, which is asynchronous. */
const settled = () => new Promise<void>((resolve) => setTimeout(resolve, 20));

function fire(cell: number, type: 'pointerdown' | 'pointermove' | 'pointerup', x: number): void {
  overlayOf(cell).canvas.upperCanvasEl.dispatchEvent(
    new MouseEvent(type, {
      clientX: x,
      clientY: 120,
      bubbles: type !== 'pointerdown',
      cancelable: true,
    }),
  );
}

function selectByClick(cell: number): void {
  fire(cell, 'pointerdown', 120);
  fire(cell, 'pointerup', 120);
  expect(selected()).toBe(a1);
}

describe('the selection when the grid changes', () => {
  beforeEach(() => {
    current = undefined;
  });
  afterEach(() => {
    dispose?.();
    dispose = undefined;
  });

  it('is dropped when the only cell showing its image gets another, and stays so on return', async () => {
    await mountGrid(1, [image1]);
    selectByClick(0);
    run((a) => a.assignImageToCell(0, image2));
    expect(selected()).toBeNull();
    await settled();
    run((a) => a.assignImageToCell(0, image1));
    await settled();
    expect(selected()).toBeNull();
  });

  it('is dropped when that cell is emptied', async () => {
    await mountGrid(1, [image1]);
    selectByClick(0);
    run((a) => a.unassignImageFromCell(0));
    expect(selected()).toBeNull();
  });

  it('is dropped when the grid shrinks past that cell', async () => {
    await mountGrid(2, [image2, image1]);
    run((a) => a.setActiveCell(1));
    await settled();
    selectByClick(1);
    run((a) => a.setGridDimensions(1, 1));
    expect(selected()).toBeNull();
  });

  it.each<[string, (a: Actions) => void]>([
    ['its cell gets another image', (a) => a.assignImageToCell(1, image2)],
    ['its cell is emptied', (a) => a.unassignImageFromCell(1)],
    ['the grid shrinks past its cell', (a) => a.setGridDimensions(1, 1)],
  ])('is kept while another cell shows its image: %s', async (_name, change) => {
    await mountGrid(2, [image1, image1]);
    run((a) => a.setActiveCell(1));
    await settled();
    selectByClick(1);
    run(change);
    expect(selected()).toBe(a1);
    await settled();
    expect(selected()).toBe(a1);
  });

  it('is kept when set by a host and its image is still shown', async () => {
    await mountGrid(2, [image1, image2]);
    run((a) => {
      a.setActiveTool(null);
      a.setSelectedAnnotation(a1);
      a.assignImageToCell(1, image1);
    });
    expect(selected()).toBe(a1);
    run((a) => {
      a.assignImageToCell(1, image2);
      a.assignImageToCell(0, image2);
    });
    expect(selected()).toBeNull();
  });

  it('is kept when a host selects before it shows the image', async () => {
    await mountGrid(1, [image2]);
    run((a) => {
      a.setActiveTool(null);
      a.setSelectedAnnotation(a1);
      a.setGridDimensions(2, 1);
      a.assignImageToCell(1, image1);
    });
    expect(selected()).toBe(a1);
  });

  it('does not come back with the stroke a change of image commits', async () => {
    await mountGrid(1, [image1]);
    run((a) => a.setActiveTool('segmentationBrush'));
    await settled();
    fire(0, 'pointerdown', 300);
    fire(0, 'pointermove', 340);
    run((a) => a.assignImageToCell(0, image2));
    await settled();
    expect(stored(image1).map((a) => a.geometry.type)).toEqual(['rectangle', 'mask']);
    expect(selected()).toBeNull();
  });
});
