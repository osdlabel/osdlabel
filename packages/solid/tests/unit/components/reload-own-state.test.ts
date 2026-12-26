import { it, expect, vi, afterEach } from 'vitest';
import { createComponent, untrack } from 'solid-js';
import { render } from 'solid-js/web';
import { createAnnotationId } from '@osdlabel/annotation';
import { createAnnotationContextId } from '@osdlabel/annotation-context';
import { createFabricObjectFromRawData, initFabricModule } from '@osdlabel/fabric-annotations';
import { createImageId } from '@osdlabel/viewer-api';
import {
  BoundedDenseMaskBuffer,
  createAnnotationFromGeometry,
  createMaskAnnotation,
  stampCircle,
} from 'osdlabel';
import { AnnotatorProvider, useAnnotator } from '../../../src/state/annotator-context.js';
import GridView from '../../../src/components/GridView.js';
import { openViewers } from './stub-viewer.js';

/**
 * A host that merges a remote change by loading the current annotations back
 * with one of them replaced: only the cell showing that one rebuilds, and no
 * mask is decoded again. The real provider, grid and cells. Mirrored for React
 * in `packages/react/tests/unit/components/reload-own-state.test.tsx`.
 */
vi.mock('openseadragon', async () => (await import('./stub-viewer.js')).mockOpenSeadragon());
vi.mock('@osdlabel/osd-helper', async () => ({
  ...(await vi.importActual<typeof import('@osdlabel/osd-helper')>('@osdlabel/osd-helper')),
  // The stub viewer has no drawer to correct; `prepareViewer` has its own tests.
  prepareViewer: vi.fn(),
  openImage: vi.fn(),
}));
vi.mock('@osdlabel/fabric-annotations', async () => {
  const actual = await vi.importActual<typeof import('@osdlabel/fabric-annotations')>(
    '@osdlabel/fabric-annotations',
  );
  return {
    ...actual,
    createFabricObjectFromRawData: vi.fn(actual.createFabricObjectFromRawData),
  };
});

initFabricModule();

const image1 = createImageId('img-1');
const image2 = createImageId('img-2');
const contextId = createAnnotationContextId('ctx-a');
const mask = (id: string, imageId: typeof image1) => {
  const buffer = new BoundedDenseMaskBuffer({ imageWidth: 100, imageHeight: 100 });
  stampCircle(buffer, 50, 50, 9, 1);
  return createMaskAnnotation(buffer.snapshot(), {
    id: createAnnotationId(id),
    imageId,
    contextId,
  });
};
const rect = (id: string, imageId: typeof image1) =>
  createAnnotationFromGeometry(
    { type: 'rectangle', origin: { x: 100, y: 100 }, width: 40, height: 40, rotation: 0 },
    { id: createAnnotationId(id), imageId, contextId, toolType: 'rectangle' },
  );
const r1 = createAnnotationId('r1');

/** How often each annotation's object has been built. */
const builds = () => {
  const counts: Record<string, number> = {};
  for (const [a] of vi.mocked(createFabricObjectFromRawData).mock.calls) {
    counts[a.id] = (counts[a.id] ?? 0) + 1;
  }
  return counts;
};

let dispose: (() => void) | undefined;
afterEach(() => {
  dispose?.();
  dispose = undefined;
});

it('rebuilds only the changed image, and decodes no mask again', async () => {
  const container = document.createElement('div');
  document.body.append(container);
  let current: ReturnType<typeof useAnnotator> | undefined;
  const unmount = render(
    () =>
      createComponent(AnnotatorProvider, {
        get children() {
          // Untracked, as a component body is.
          return untrack(() => {
            const ctx = useAnnotator();
            current = ctx;
            return createComponent(GridView, {
              columns: 2,
              rows: 1,
              maxColumns: 2,
              maxRows: 1,
              images: [
                { id: image1, tileSource: 'x.png' },
                { id: image2, tileSource: 'y.png' },
              ],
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
  const { actions, annotationState } = current!;
  actions.setGridDimensions(2, 1);
  for (const a of [
    mask('m1', image1),
    rect('r1', image1),
    mask('m2', image2),
    rect('r2', image2),
  ]) {
    actions.addAnnotation(a);
  }
  actions.assignImageToCell(0, image1);
  actions.assignImageToCell(1, image2);
  openViewers();
  const settled = () => new Promise<void>((resolve) => setTimeout(resolve, 30));
  await settled();
  expect(builds()).toEqual({ m1: 1, r1: 1, m2: 1, r2: 1 });

  const { byImage } = annotationState;
  actions.loadAnnotations({
    ...byImage,
    [image1]: { ...byImage[image1], [r1]: { ...byImage[image1]![r1]!, label: 'changed' } },
  });
  await settled();
  expect(builds()).toEqual({ m1: 1, r1: 2, m2: 1, r2: 1 });

  // Nothing changed at all, so nothing is rebuilt.
  actions.loadAnnotations({ ...annotationState.byImage });
  await settled();
  expect(builds()).toEqual({ m1: 1, r1: 2, m2: 1, r2: 1 });
});
