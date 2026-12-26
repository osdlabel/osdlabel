import { it, expect, vi, afterEach } from 'vitest';
import { act } from 'react';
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
import { renderAnnotator } from '../render-annotator.js';
import { unmountAll } from '../mount.js';
import GridView from '../../../src/components/GridView.js';
import { openViewers } from './stub-viewer.js';

/**
 * A host that merges a remote change by loading the current annotations back
 * with one of them replaced: only the cell showing that one rebuilds, and no
 * mask is decoded again. The real provider, grid and cells. The React
 * counterpart of Solid's `components/reload-own-state.test.ts`.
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

afterEach(unmountAll);

it('rebuilds only the changed image, and decodes no mask again', async () => {
  const h = renderAnnotator(
    {},
    <GridView
      columns={2}
      rows={1}
      maxColumns={2}
      maxRows={1}
      images={[
        { id: image1, tileSource: 'x.png' },
        { id: image2, tileSource: 'y.png' },
      ]}
    />,
  );
  h.run((a) => {
    a.setGridDimensions(2, 1);
    for (const annotation of [
      mask('m1', image1),
      rect('r1', image1),
      mask('m2', image2),
      rect('r2', image2),
    ]) {
      a.addAnnotation(annotation);
    }
    a.assignImageToCell(0, image1);
    a.assignImageToCell(1, image2);
  });
  act(() => openViewers());
  const settled = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 30)));
  await settled();
  expect(builds()).toEqual({ m1: 1, r1: 1, m2: 1, r2: 1 });

  const { byImage } = h.current.annotationState;
  h.run((a) =>
    a.loadAnnotations({
      ...byImage,
      [image1]: { ...byImage[image1], [r1]: { ...byImage[image1]![r1]!, label: 'changed' } },
    }),
  );
  await settled();
  expect(builds()).toEqual({ m1: 1, r1: 2, m2: 1, r2: 1 });

  // Nothing changed at all, so nothing is rebuilt.
  h.run((a) => a.loadAnnotations({ ...h.current.annotationState.byImage }));
  await settled();
  expect(builds()).toEqual({ m1: 1, r1: 2, m2: 1, r2: 1 });
});
