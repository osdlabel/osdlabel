import OpenSeadragon from 'openseadragon';
import { describe, it, expect, vi } from 'vitest';
import * as osdHelper from '../../src/index.js';
import { prepareViewer } from '../../src/prepare-viewer.js';

/** The cell of the fakes below, and the diagonal a rotated view needs. */
const CELL = { x: 400, y: 300 };
const DIAGONAL = { x: 500, y: 500 };

const canvasOf = ({ x, y }: { x: number; y: number }): HTMLCanvasElement => {
  const canvas = document.createElement('canvas');
  canvas.width = x;
  canvas.height = y;
  return canvas;
};
const sizeOf = (canvas: HTMLCanvasElement) => ({ x: canvas.width, y: canvas.height });

/** A canvas drawer's private parts, with a sketch canvas of `size`. */
const canvasDrawer = (size: { x: number; y: number }, needed = DIAGONAL) => ({
  sketchCanvas: canvasOf(size),
  _calculateSketchCanvasSize: () => needed,
  minimumOverlapRequired: () => true,
});

/** OSD's real event source, so handlers are added, raised and removed as in a viewer. */
const viewerWith = (drawer: unknown) =>
  Object.assign(new OpenSeadragon.EventSource(), { drawer }) as unknown as OpenSeadragon.Viewer;
const rotate = (viewer: OpenSeadragon.Viewer) => viewer.raiseEvent('rotate', {});

describe('prepareViewer', () => {
  it('grows a sketch canvas too small for the rotated view, on every turn', () => {
    const drawer = canvasDrawer(CELL);
    const viewer = viewerWith(drawer);
    prepareViewer(viewer);
    rotate(viewer);
    expect(sizeOf(drawer.sketchCanvas)).toEqual(DIAGONAL);
    // What OSD does when the cell is resized with the view at 0.
    drawer.sketchCanvas.width = CELL.x;
    drawer.sketchCanvas.height = CELL.y;
    rotate(viewer);
    expect(sizeOf(drawer.sketchCanvas)).toEqual(DIAGONAL);
  });

  it('never shrinks it, nor clears one that is large enough', () => {
    const drawer = canvasDrawer(DIAGONAL, CELL);
    const setWidth = vi.spyOn(drawer.sketchCanvas, 'width', 'set');
    const viewer = viewerWith(drawer);
    prepareViewer(viewer);
    rotate(viewer);
    expect(sizeOf(drawer.sketchCanvas)).toEqual(DIAGONAL);
    expect(setWidth).not.toHaveBeenCalled();
  });

  it('keeps the image smoothing the sketch canvas had', () => {
    const drawer = canvasDrawer(CELL);
    const context = drawer.sketchCanvas.getContext('2d')!;
    context.imageSmoothingEnabled = false;
    const viewer = viewerWith(drawer);
    prepareViewer(viewer);
    rotate(viewer);
    expect(sizeOf(drawer.sketchCanvas)).toEqual(DIAGONAL);
    expect(context.imageSmoothingEnabled).toBe(false);
  });

  it.each<[string, unknown]>([
    ['no drawer', null],
    ['a drawer that is not the canvas one', { getType: () => 'webgl' }],
    ['a canvas drawer that has not needed the second canvas', { sketchCanvas: null }],
  ])('does nothing with %s', (_name, drawer) => {
    const viewer = viewerWith(drawer);
    prepareViewer(viewer);
    expect(() => rotate(viewer)).not.toThrow();
    expect(viewer.drawer).toBe(drawer);
  });

  it('leaves the second canvas alone when OSD no longer says how large it should be', () => {
    const drawer = { sketchCanvas: canvasOf(CELL) };
    const viewer = viewerWith(drawer);
    prepareViewer(viewer);
    rotate(viewer);
    expect(sizeOf(drawer.sketchCanvas)).toEqual(CELL);
  });

  it('adds its handler once, however often it is called', () => {
    const viewer = viewerWith(canvasDrawer(CELL));
    prepareViewer(viewer);
    prepareViewer(viewer);
    expect(viewer.numberOfHandlers('rotate')).toBe(1);
  });

  it('covers a new drawer when called again, as after requestDrawer', () => {
    const single = { source: { minLevel: 0, maxLevel: 0, getNumTiles: () => ({ x: 1, y: 1 }) } };
    const viewer = viewerWith(canvasDrawer(CELL));
    prepareViewer(viewer);
    const next = canvasDrawer(CELL);
    Object.assign(viewer, { drawer: next });
    prepareViewer(viewer);
    const asked = next.minimumOverlapRequired as unknown as (image: unknown) => boolean;
    expect(asked(single)).toBe(false);
    rotate(viewer);
    expect(sizeOf(next.sketchCanvas)).toEqual(DIAGONAL);
  });

  it('removes its handlers when the viewer is destroyed, and may be called after', () => {
    const viewer = viewerWith(canvasDrawer(CELL));
    prepareViewer(viewer);
    viewer.raiseEvent('destroy', {});
    expect(viewer.numberOfHandlers('rotate')).toBe(0);
    expect(viewer.numberOfHandlers('destroy')).toBe(0);
    expect(() => prepareViewer(viewer)).not.toThrow();
    expect(viewer.numberOfHandlers('rotate')).toBe(0);
  });

  it('is the only one of the corrections the package exports', () => {
    expect(Object.keys(osdHelper).sort()).toEqual([
      'DEFAULT_VIEWER_OPTIONS',
      'isSameTileSource',
      'openImage',
      'prepareViewer',
    ]);
  });
});
