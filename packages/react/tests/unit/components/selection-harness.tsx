import { act } from 'react';
import { Rect } from 'fabric';
import { createAnnotationId, type AnnotationId } from '@osdlabel/annotation';
import { createAnnotationContextId, type AnnotationContext } from '@osdlabel/annotation-context';
import { initFabricModule } from '@osdlabel/fabric-annotations';
import { createImageId } from '@osdlabel/viewer-api';
import { createAnnotationFromGeometry, type OsdAnnotation } from 'osdlabel';
import { useAnnotator } from '../../../src/state/annotator-context.js';
import GridView from '../../../src/components/GridView.js';
import {
  renderAnnotator,
  type AnnotatorActions,
  type AnnotatorHarness,
} from '../render-annotator.js';
import { unmountAll } from '../mount.js';
import { openViewers } from './stub-viewer.js';

/**
 * The real provider, cell, tools and Fabric canvas for the selection tests, with
 * OSD stubbed. Solid has one with the same exports.
 */

initFabricModule();

export const image1 = createImageId('img-1');
export const image2 = createImageId('img-2');
export const image3 = createImageId('img-3');
const images = [
  { id: image1, tileSource: 'x.png' },
  { id: image2, tileSource: 'y.png' },
  { id: image3, tileSource: 'z.png' },
];
export const context = createAnnotationContextId('ctx-a');
export const otherContext = createAnnotationContextId('ctx-b');
const contexts: AnnotationContext[] = [context, otherContext].map((id) => ({
  id,
  label: id,
  tools: [{ type: 'rectangle' }, { type: 'polyline' }, { type: 'segmentationBrush' }],
}));

/** A 40x40 rectangle with its corner at (x, 100). */
export const rect = (id: string, x: number) =>
  createAnnotationFromGeometry(
    { type: 'rectangle', origin: { x, y: 100 }, width: 40, height: 40, rotation: 0 },
    { id: createAnnotationId(id), imageId: image1, contextId: context, toolType: 'rectangle' },
  );
export const polygon = (id: string, x: number) =>
  createAnnotationFromGeometry(
    {
      type: 'polygon',
      points: [
        { x, y: 100 },
        { x: x + 80, y: 100 },
        { x: x + 80, y: 180 },
        { x, y: 180 },
      ],
    },
    { id: createAnnotationId(id), imageId: image1, contextId: context, toolType: 'polyline' },
  );

interface TestCanvas {
  getActiveObject(): { readonly id?: string } | undefined;
  getActiveObjects(): { readonly id?: string }[];
  getObjects(): { readonly id?: string; readonly controls: object }[];
  setActiveObject(object: object): boolean;
  add(object: object): number;
  readonly upperCanvasEl: HTMLCanvasElement;
}

export type Actions = AnnotatorActions;
let harness: AnnotatorHarness | undefined;
let hostSelect: Actions['setSelectedAnnotation'];
let writes: (AnnotationId | null)[] = [];
const state = () => harness!.current.store.getSnapshot();

/** Calls actions as a host does, whose selecting is not counted in {@link selectionWrites}. */
export const run = (fn: (actions: Actions) => void): void =>
  harness!.run((actions) => fn({ ...actions, setSelectedAnnotation: hostSelect }));
/** One `run` is one batch in React. */
export const runInBatch = run;
export const selected = () => state().uiState.selectedAnnotationId;
export const activeTool = () => state().uiState.activeTool;
export const stored = (): OsdAnnotation[] =>
  Object.values(state().annotationState.byImage[image1] ?? {});
/** What the tools and the keyboard have written to the selection since the last call. */
export const selectionWrites = () => writes.splice(0);

function Grid() {
  const { uiState } = useAnnotator();
  return (
    <GridView columns={uiState.gridColumns} rows={1} maxColumns={2} maxRows={1} images={images} />
  );
}

/** Mounts one cell showing image 1 with `annotations` on it, and the select tool on. */
export async function mountCell(annotations: Parameters<Actions['addAnnotation']>[0][]) {
  harness = renderAnnotator(
    {
      testMode: true,
      vertexEditLongPressMs: 20,
      brushOptions: { maskStyle: { selectedFill: '#ff0000' } },
    },
    <Grid />,
  );
  const { actions } = harness.current;
  hostSelect = actions.setSelectedAnnotation;
  actions.setSelectedAnnotation = (id) => {
    writes.push(id);
    hostSelect(id);
  };
  run((a) => {
    for (const annotation of annotations) a.addAnnotation(annotation);
    a.setContexts(contexts);
    a.setActiveContext(context);
    a.assignImageToCell(0, image1);
    a.setActiveTool('select');
  });
  act(() => openViewers());
  await settled();
  writes = [];
}

export const unmountCell = unmountAll;

/** Lets the canvases rebuild, which is asynchronous. */
export const settled = (ms = 20) =>
  act(() => new Promise<void>((resolve) => setTimeout(resolve, ms)));
/** Runs what dispatches an event, letting it take effect. */
const dispatch = (fn: () => void): void => act(fn);

/** The cell's canvas, as `testMode` publishes it. */
export function canvas(): TestCanvas {
  for (const el of document.querySelectorAll('[data-testid="grid-cell-0"] *')) {
    const { __osdOverlay } = el as Element & { __osdOverlay?: { readonly canvas: TestCanvas } };
    if (__osdOverlay) return __osdOverlay.canvas;
  }
  throw new Error('the cell has no overlay');
}
/** The annotations the canvas has selected. */
export const marked = () =>
  canvas()
    .getActiveObjects()
    .map((o) => o.id);

export const press = (key: string): void =>
  dispatch(() => void window.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true })));

export function fire(
  type: 'pointerdown' | 'pointermove' | 'pointerup',
  x: number,
  y = 120,
  init: MouseEventInit = {},
): void {
  dispatch(
    () =>
      void canvas().upperCanvasEl.dispatchEvent(
        new MouseEvent(type, {
          clientX: x,
          clientY: y,
          bubbles: type !== 'pointerdown',
          cancelable: true,
          ...init,
        }),
      ),
  );
}
export function click(x: number, y?: number, init?: MouseEventInit): void {
  fire('pointerdown', x, y, init);
  fire('pointerup', x, y, init);
}
/** Empty in every test: nothing is drawn below y = 300. */
export const clickEmpty = (): void => click(700, 500);
/** One stroke of the brush, 40 px to the right. */
export function stroke(x: number): void {
  fire('pointerdown', x);
  fire('pointermove', x + 40);
  fire('pointerup', x + 40);
}
/** Selects as a click on an object does; jsdom has no pixels to find a mask by. */
export function clickObject(id: string): void {
  const object = canvas()
    .getObjects()
    .find((o) => o.id === id)!;
  dispatch(() => void canvas().setActiveObject(object));
}
/** Adds an object that is no annotation, as a host may: 40x40 at (x, 100). */
export function addForeignObject(x: number): object {
  const object = new Rect({ left: x + 20, top: 120, width: 40, height: 40 });
  dispatch(() => void canvas().add(object));
  return object;
}
