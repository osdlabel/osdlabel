import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { batch, createComponent, untrack } from 'solid-js';
import { render } from 'solid-js/web';
import { createAnnotationId } from '@osdlabel/annotation';
import { createAnnotationContextId, type AnnotationContext } from '@osdlabel/annotation-context';
import { initFabricModule } from '@osdlabel/fabric-annotations';
import { createImageId } from '@osdlabel/viewer-api';
import { createAnnotationFromGeometry } from 'osdlabel';
import { AnnotatorProvider, useAnnotator } from '../../../src/state/annotator-context.js';
import GridView from '../../../src/components/GridView.js';
import { openViewers } from './stub-viewer.js';

/**
 * A change of the grid keeps the selection, whatever it does to the cell that
 * showed the annotation; the delete keys leave the annotation alone while no
 * cell shows it, and it is selected on the canvas again once one does. A real
 * Fabric canvas and the real provider, grid, cells and tools. Run for both
 * orders in which the state and the cells can be set up, since they decide the
 * order Solid runs the cells' effects in. Mirrored for React in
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
const otherContext = createAnnotationContextId('ctx-b');
const a1 = createAnnotationId('a1');
const a2 = createAnnotationId('a2');
const rect = (id: typeof a1) =>
  createAnnotationFromGeometry(
    { type: 'rectangle', origin: { x: 100, y: 100 }, width: 40, height: 40, rotation: 0 },
    { id, imageId: image1, contextId: context, toolType: 'rectangle' },
  );
/** A geometry well away from the rectangle at (100, 100). */
const farAway = (id: typeof a1) =>
  createAnnotationFromGeometry(
    { type: 'rectangle', origin: { x: 600, y: 400 }, width: 40, height: 40, rotation: 0 },
    { id, imageId: image1, contextId: context, toolType: 'rectangle' },
  );
const contexts: AnnotationContext[] = [context, otherContext].map((id) => ({
  id,
  label: id,
  tools: [{ type: 'rectangle' }, { type: 'segmentationBrush' }],
}));

let current: ReturnType<typeof useAnnotator> | undefined;
let dispose: (() => void) | undefined;
type Actions = ReturnType<typeof useAnnotator>['actions'];
const run = (fn: (actions: Actions) => void): void => fn(current!.actions);
const runInBatch = (fn: (actions: Actions) => void): void => batch(() => run(fn));
const selected = () => current!.uiState.selectedAnnotationId;
const stored = (imageId: typeof image1) =>
  Object.values(current!.annotationState.byImage[imageId] ?? {});

/** Mounts a grid of `columns` cells showing `shown`, with the rectangle on image 1. */
async function mountGrid(
  columns: number,
  shown: readonly (typeof image1)[],
  order: 'before' | 'after',
): Promise<void> {
  const setUp = () =>
    run((a) => {
      a.addAnnotation(rect(a1));
      a.setContexts(contexts);
      a.setActiveContext(context);
      a.setGridDimensions(columns, 1);
      shown.forEach((imageId, cell) => a.assignImageToCell(cell, imageId));
      a.setActiveTool('select');
    });
  const container = document.createElement('div');
  document.body.append(container);
  const unmount = render(
    () =>
      createComponent(AnnotatorProvider, {
        testMode: true,
        brushOptions: { maskStyle: { selectedFill: '#ff0000' } },
        get children() {
          // Untracked, as a component body is.
          return untrack(() => {
            const ctx = useAnnotator();
            current = ctx;
            if (order === 'before') setUp();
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
  if (order === 'after') setUp();
  openViewers();
  await settled();
}

interface TestOverlay {
  readonly canvas: {
    getObjects(): { readonly id?: string }[];
    setActiveObject(object: object): boolean;
    getActiveObject(): { readonly id?: string } | undefined;
    readonly upperCanvasEl: HTMLCanvasElement;
  };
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

/** The annotation a cell's canvas marks as selected. */
const onCanvas = (cell: number) => overlayOf(cell).canvas.getActiveObject()?.id;

const press = (key: string): void =>
  void window.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
const open = openViewers;

function selectByClick(cell: number): void {
  fire(cell, 'pointerdown', 120);
  fire(cell, 'pointerup', 120);
  expect(selected()).toBe(a1);
}

describe.each(['before', 'after'] as const)(
  'the selection when the grid changes, set up %s the cells mount',
  (order) => {
    beforeEach(() => {
      current = undefined;
    });
    afterEach(() => {
      dispose?.();
      dispose = undefined;
    });

    const mount = (columns: number, shown: readonly (typeof image1)[]) =>
      mountGrid(columns, shown, order);

    it('is kept while its only cell shows another image, and is on the canvas again after', async () => {
      await mount(1, [image1]);
      selectByClick(0);
      run((a) => a.assignImageToCell(0, image2));
      await settled();
      expect(selected()).toBe(a1);
      expect(onCanvas(0)).toBeUndefined();

      // Nothing shows the annotation, so the keys leave it, and the selection, alone.
      press('Delete');
      press('Backspace');
      expect(stored(image1)).toHaveLength(1);
      expect(selected()).toBe(a1);

      run((a) => a.assignImageToCell(0, image1));
      await settled();
      expect(selected()).toBe(a1);
      expect(onCanvas(0)).toBe(a1);
      press('Delete');
      expect(stored(image1)).toEqual([]);
      expect(selected()).toBeNull();
    });

    it('is on the canvas again when the image comes back at once', async () => {
      await mount(1, [image1]);
      selectByClick(0);
      run((a) => {
        a.assignImageToCell(0, image2);
        a.assignImageToCell(0, image1);
      });
      await settled();
      expect(selected()).toBe(a1);
      expect(onCanvas(0)).toBe(a1);
    });

    it('is kept, out of reach of Delete, while its cell is empty', async () => {
      await mount(1, [image1]);
      selectByClick(0);
      run((a) => a.unassignImageFromCell(0));
      await settled();
      press('Delete');
      expect(selected()).toBe(a1);
      expect(stored(image1)).toHaveLength(1);
      run((a) => a.assignImageToCell(0, image1));
      open();
      await settled();
      expect(selected()).toBe(a1);
      expect(onCanvas(0)).toBe(a1);
    });

    it('is kept, out of reach of Delete, while the grid is too small to show it', async () => {
      await mount(2, [image2, image1]);
      run((a) => a.setActiveCell(1));
      await settled();
      selectByClick(1);
      run((a) => a.setGridDimensions(1, 1));
      await settled();
      press('Delete');
      expect(selected()).toBe(a1);
      expect(stored(image1)).toHaveLength(1);
      run((a) => a.setGridDimensions(2, 1));
      open();
      await settled();
      expect(onCanvas(1)).toBeUndefined();
      run((a) => a.setActiveCell(1));
      await settled();
      expect(selected()).toBe(a1);
      expect(onCanvas(1)).toBe(a1);
    });

    it('is kept when two cells swap their images', async () => {
      await mount(2, [image1, image2]);
      selectByClick(0);
      run((a) => a.assignImageToCell(0, image2));
      run((a) => a.assignImageToCell(1, image1));
      await settled();
      expect(selected()).toBe(a1);
      // The other cell is not the active one, so its canvas marks nothing yet.
      expect(onCanvas(1)).toBeUndefined();
      run((a) => a.setActiveCell(1));
      await settled();
      expect(selected()).toBe(a1);
      expect(onCanvas(1)).toBe(a1);
    });

    it('is kept when two cells swap their images in one batch', async () => {
      await mount(2, [image1, image2]);
      selectByClick(0);
      runInBatch((a) => {
        a.assignImageToCell(0, image2);
        a.assignImageToCell(1, image1);
        a.setActiveCell(1);
      });
      await settled();
      expect(selected()).toBe(a1);
      expect(onCanvas(1)).toBe(a1);
    });

    it('is kept when its cell is maximised', async () => {
      await mount(2, [image2, image1]);
      run((a) => a.setActiveCell(1));
      await settled();
      selectByClick(1);
      run((a) => a.setGridDimensions(1, 1));
      run((a) => a.assignImageToCell(0, image1));
      await settled();
      expect(selected()).toBe(a1);
      expect(onCanvas(0)).toBe(a1);
    });

    it.each<[string, (a: Actions) => void]>([
      ['its cell gets another image', (a) => a.assignImageToCell(1, image2)],
      ['its cell is emptied', (a) => a.unassignImageFromCell(1)],
      ['the grid shrinks past its cell', (a) => a.setGridDimensions(1, 1)],
      ['another cell turns active', (a) => a.setActiveCell(0)],
    ])('is kept while another cell shows its image: %s', async (_name, change) => {
      await mount(2, [image1, image1]);
      run((a) => a.setActiveCell(1));
      await settled();
      selectByClick(1);
      run(change);
      expect(selected()).toBe(a1);
      run((a) => a.setActiveCell(0));
      await settled();
      expect(selected()).toBe(a1);
      expect(onCanvas(0)).toBe(a1);
    });

    it.each<[string, (typeof context)[]]>([
      ['read-only', [context, otherContext]],
      ['hidden', []],
    ])(
      'is kept, marked nowhere and out of reach of Delete, when it comes back %s',
      async (_name, displayed) => {
        await mount(1, [image1]);
        selectByClick(0);
        run((a) => a.assignImageToCell(0, image2));
        run((a) => {
          a.setDisplayedContexts(displayed);
          a.setActiveContext(otherContext);
        });
        await settled();
        expect(selected()).toBe(a1);
        run((a) => a.assignImageToCell(0, image1));
        await settled();
        expect(selected()).toBe(a1);
        expect(onCanvas(0)).toBeUndefined();
        press('Delete');
        expect(stored(image1)).toHaveLength(1);
        expect(selected()).toBe(a1);

        // Its own context active again, it can be edited, and shows it.
        run((a) => a.setActiveContext(context));
        await settled();
        expect(onCanvas(0)).toBe(a1);
      },
    );

    it('is kept when a host selects an annotation of another context as it shows its image', async () => {
      // A list of findings: go to the image, raise the labels of the one chosen.
      await mount(1, [image2]);
      run((a) => {
        a.setActiveContext(otherContext);
        a.setDisplayedContexts([context, otherContext]);
      });
      run((a) => {
        a.assignImageToCell(0, image1);
        a.setSelectedAnnotation(a1);
      });
      await settled();
      expect(selected()).toBe(a1);
      expect(onCanvas(0)).toBeUndefined();
    });

    it('is on the canvas again when the select tool is, without a change of the grid', async () => {
      await mount(1, [image1]);
      selectByClick(0);
      run((a) => a.setActiveTool('rectangle'));
      await settled();
      expect(selected()).toBe(a1);
      expect(onCanvas(0)).toBeUndefined();
      run((a) => a.setActiveTool('select'));
      await settled();
      expect(selected()).toBe(a1);
      expect(onCanvas(0)).toBe(a1);
    });

    it('is on the canvas again when the select tool is chosen after the image is back', async () => {
      await mount(1, [image1]);
      selectByClick(0);
      run((a) => a.setActiveTool('rectangle'));
      run((a) => a.assignImageToCell(0, image2));
      await settled();
      run((a) => a.assignImageToCell(0, image1));
      await settled();
      expect(onCanvas(0)).toBeUndefined();
      run((a) => a.setActiveTool('select'));
      await settled();
      expect(selected()).toBe(a1);
      expect(onCanvas(0)).toBe(a1);
    });

    it('survives the select tool being chosen by the write that rebuilds the canvas', async () => {
      // As when an annotation drawn at the limit turns its tool off.
      await mount(1, [image1]);
      selectByClick(0);
      run((a) => a.setActiveTool('rectangle'));
      await settled();
      runInBatch((a) => {
        a.addAnnotation(rect(a2));
        a.setActiveTool('select');
      });
      await settled();
      expect(selected()).toBe(a1);
      expect(onCanvas(0)).toBe(a1);
    });

    it('follows a selection the host makes before the objects are back', async () => {
      await mount(1, [image1]);
      selectByClick(0);
      run((a) => a.addAnnotation(rect(a2)));
      await settled();
      run((a) => a.setSelectedAnnotation(a1));
      run((a) => a.assignImageToCell(0, image2));
      run((a) => {
        a.assignImageToCell(0, image1);
        a.setSelectedAnnotation(a2);
      });
      await settled();
      expect(selected()).toBe(a2);
      expect(onCanvas(0)).toBe(a2);
    });

    it('is the mask of a stroke that a change of image commits', async () => {
      await mount(1, [image1]);
      run((a) => a.setActiveTool('segmentationBrush'));
      await settled();
      fire(0, 'pointerdown', 300);
      fire(0, 'pointermove', 340);
      run((a) => a.assignImageToCell(0, image2));
      await settled();
      const [, mask] = stored(image1);
      expect(mask?.geometry.type).toBe('mask');
      expect(selected()).toBe(mask!.id);
      press('Delete');
      expect(stored(image1)).toHaveLength(2);
    });

    describe('through rebuilds', () => {
      const mask = () => stored(image1).filter((a) => a.geometry.type === 'mask');
      /** One stroke of the brush from (x, 120), 40 px to the right. */
      const stroke = (x: number) => {
        fire(0, 'pointerdown', x);
        fire(0, 'pointermove', x + 40);
        fire(0, 'pointerup', x + 40);
      };
      /** Updates another annotation, which rebuilds the cell's canvas. */
      const updateOther = async (label: string) => {
        run((a) => a.updateAnnotation(a2, image1, { label }));
        await settled();
      };
      const setUp = async () => {
        await mount(1, [image1]);
        run((a) => a.addAnnotation(farAway(a2)));
        await settled();
      };

      it.each<[string, () => void | Promise<void>]>([
        ['a click', () => selectByClick(0)],
        ['the host', () => run((a) => a.setSelectedAnnotation(a1))],
        [
          'a click, then the rectangle tool and back',
          async () => {
            selectByClick(0);
            run((a) => a.setActiveTool('rectangle'));
            await settled();
            run((a) => a.setActiveTool('select'));
            await settled();
          },
        ],
      ])('outlives three of them when made by %s', async (_name, select) => {
        await setUp();
        await select();
        for (const label of ['one', 'two', 'three']) {
          await updateOther(label);
          expect(selected()).toBe(a1);
          expect(onCanvas(0)).toBe(a1);
        }
        press('Delete');
        expect(stored(image1).map((a) => a.id)).toEqual([a2]);
        expect(selected()).toBeNull();
      });

      it('outlives changes of the displayed contexts', async () => {
        await mount(1, [image1]);
        run((a) => a.setSelectedAnnotation(a1));
        for (const displayed of [[otherContext], [], [context, otherContext]]) {
          run((a) => a.setDisplayedContexts(displayed));
          await settled();
          expect(selected()).toBe(a1);
          expect(onCanvas(0)).toBe(a1);
        }
      });

      it('outlives another context, unmarked, and is marked again with its own', async () => {
        await mount(1, [image1]);
        run((a) => a.setDisplayedContexts([context, otherContext]));
        await settled();
        selectByClick(0);
        run((a) => a.setActiveTool('rectangle'));
        run((a) => a.setActiveTool('select'));
        await settled();
        run((a) => a.setActiveContext(otherContext));
        await settled();
        expect(selected()).toBe(a1);
        expect(onCanvas(0)).toBeUndefined();
        press('Delete');
        expect(stored(image1)).toHaveLength(1);
        run((a) => a.setActiveContext(context));
        await settled();
        expect(onCanvas(0)).toBe(a1);
      });

      it('lets the brush go on with the mask it made, after the host has updated it', async () => {
        await mount(1, [image1]);
        run((a) => a.setActiveTool('segmentationBrush'));
        await settled();
        stroke(300);
        await settled();
        const id = mask()[0]!.id;
        run((a) => a.setActiveTool('select'));
        await settled();
        expect(onCanvas(0)).toBe(id);
        run((a) => a.updateAnnotation(id, image1, { label: 'lesion' }));
        await settled();
        expect(selected()).toBe(id);
        run((a) => a.setActiveTool('segmentationBrush'));
        await settled();
        stroke(320);
        await settled();
        expect(mask().map((a) => a.id)).toEqual([id]);
      });

      it('outlives the swap to the selected tint that selecting a mask causes', async () => {
        await mount(1, [image1]);
        run((a) => a.setActiveTool('segmentationBrush'));
        await settled();
        stroke(300);
        run((a) => a.setSelectedAnnotation(null));
        run((a) => a.setActiveTool('select'));
        await settled();
        const id = mask()[0]!.id;
        // What a click on it does; jsdom has no pixels for Fabric to find it by.
        const object = overlayOf(0)
          .canvas.getObjects()
          .find((o) => o.id === id)!;
        overlayOf(0).canvas.setActiveObject(object);
        expect(selected()).toBe(id);
        const clicked = overlayOf(0).canvas.getActiveObject();
        await settled();
        // Drawn again in the other colour, and still the selected one.
        expect(selected()).toBe(id);
        expect(onCanvas(0)).toBe(id);
        expect(overlayOf(0).canvas.getActiveObject()).not.toBe(clicked);
      });

      it('is still ended by a press on empty canvas, between them and during one', async () => {
        await mount(1, [image1]);
        selectByClick(0);
        run((a) => a.updateAnnotation(a1, image1, { label: 'one' }));
        await settled();
        fire(0, 'pointerdown', 500);
        fire(0, 'pointerup', 500);
        expect(selected()).toBeNull();

        selectByClick(0);
        run((a) => a.updateAnnotation(a1, image1, { label: 'two' }));
        // The new objects are not there yet.
        expect(onCanvas(0)).toBeUndefined();
        fire(0, 'pointerdown', 500);
        fire(0, 'pointerup', 500);
        await settled();
        expect(selected()).toBeNull();
        expect(onCanvas(0)).toBeUndefined();
      });

      it('is cleared when the annotation is deleted by the host', async () => {
        await mount(1, [image1]);
        selectByClick(0);
        run((a) => a.deleteAnnotation(a1, image1));
        await settled();
        expect(selected()).toBeNull();
      });

      it('stays, visibly, after the user has moved the annotation', async () => {
        await mount(1, [image1]);
        selectByClick(0);
        fire(0, 'pointerdown', 120);
        fire(0, 'pointermove', 140);
        fire(0, 'pointermove', 160);
        fire(0, 'pointerup', 160);
        await settled();
        expect(stored(image1)[0]!.geometry).toMatchObject({ origin: { x: 140, y: 100 } });
        expect(selected()).toBe(a1);
        expect(onCanvas(0)).toBe(a1);
      });
    });
  },
);
