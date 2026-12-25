import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ActiveSelection, Circle, Point, Polygon, Rect, Shadow } from 'fabric';
import type { FabricObject, TMat2D } from 'fabric';
import { FabricOverlay } from '../../../src/overlay/fabric-overlay.js';
import { isOutsideViewport, isQuarterTurn } from '../../../src/overlay/offscreen-culling.js';
import { createTestViewer, type TestViewer } from './test-viewer.js';

/** The transform `computeViewportTransform` gives for this rotation, scale and flip. */
function transform(degrees: number, { scale = 1, flipped = false } = {}): TMat2D {
  const angle = (degrees * Math.PI) / 180;
  const [cos, sin] = [Math.cos(angle) * scale, Math.sin(angle) * scale];
  const mirror = flipped ? -1 : 1;
  return [mirror * cos, sin, mirror * -sin, cos, 12, -7];
}

describe('isQuarterTurn', () => {
  for (const flipped of [false, true]) {
    for (const scale of [1e-3, 1, 40]) {
      it(`accepts every multiple of 90 degrees (scale ${scale}, flipped ${flipped})`, () => {
        for (const degrees of [-90, 0, 90, 180, 270, 360, 450]) {
          expect(isQuarterTurn(transform(degrees, { scale, flipped })), `${degrees}`).toBe(true);
        }
      });

      it(`refuses any other angle (scale ${scale}, flipped ${flipped})`, () => {
        for (const degrees of [0.01, 1, 44, 45, 89.99, 90.01, 135, 179.9, 271]) {
          expect(isQuarterTurn(transform(degrees, { scale, flipped })), `${degrees}`).toBe(false);
        }
      });
    }
  }

  it('accepts the rounding error of a matrix taken from differences of large coordinates', () => {
    // As computeViewportTransform does, a million pixels from the origin.
    const far = 1e6;
    const [a, b, c, d] = transform(90, { scale: 0.01 });
    const difference = (step: number): number => far + step - far;
    expect(difference(a)).not.toBe(b);
    expect(
      isQuarterTurn([difference(a) + 1e-10, difference(b), difference(c), difference(d), far, far]),
    ).toBe(true);
  });

  it('refuses a transform that maps the image onto nothing', () => {
    expect(isQuarterTurn([0, 0, 0, 0, 0, 0])).toBe(false);
    expect(isQuarterTurn([NaN, NaN, NaN, NaN, 0, 0])).toBe(false);
  });
});

describe('isOutsideViewport', () => {
  const viewport = { tl: new Point(0, 0), br: new Point(100, 100) };
  const outside = (obj: FabricObject): boolean => isOutsideViewport(obj, viewport, 0);

  it('counts the stroke, scaled with the object or not', () => {
    const rect = (left: number, strokeUniform: boolean): Rect =>
      new Rect({
        left,
        top: 50,
        width: 10,
        height: 10,
        scaleX: 2,
        strokeWidth: 8,
        strokeLineJoin: 'round',
        strokeUniform,
      });
    // Half its width is 10; the stroke, times √2 for a square cap, adds 5.7 or 11.3.
    expect(outside(rect(-15, true))).toBe(false);
    expect(outside(rect(-16, true))).toBe(true);
    expect(outside(rect(-16, false))).toBe(false);
    expect(outside(rect(-22, false))).toBe(true);
  });

  it('counts the whole mitre of a sharp corner', () => {
    // Its tip is at x = -10 and, mitred, reaches 4 half-strokes further.
    const spike = (strokeLineJoin: CanvasLineJoin): Polygon =>
      new Polygon(
        [
          { x: -60, y: 35 },
          { x: -10, y: 50 },
          { x: -60, y: 65 },
        ],
        { strokeWidth: 8, strokeLineJoin },
      );
    expect(outside(spike('miter'))).toBe(false);
    expect(outside(spike('round'))).toBe(true);
  });

  it('reads the position the object has now, without setCoords', () => {
    const rect = new Rect({ left: 50, top: 50, width: 10, height: 10 });
    rect.setCoords();
    rect.set({ left: 500 });
    expect(outside(rect)).toBe(true);
    rect.set({ left: 50 });
    expect(outside(rect)).toBe(false);
  });

  it('keeps a shape that covers the viewport, and one it cannot place', () => {
    expect(outside(new Rect({ left: 50, top: 50, width: 9000, height: 9000, angle: 45 }))).toBe(
      false,
    );
    expect(outside(new Rect({ left: NaN, top: 50, width: 10, height: 10 }))).toBe(false);
  });
});

describe('FabricOverlay culling', () => {
  let tv: TestViewer;
  let overlay: FabricOverlay;

  beforeEach(() => {
    tv = createTestViewer({ containerWidth: 800, containerHeight: 600 });
    overlay = new FabricOverlay(tv.viewer);
  });
  afterEach(() => {
    overlay.destroy();
    tv.cleanup();
  });

  /** Adds `obj` well outside an unrotated, unzoomed view, as an annotation. */
  function addFarAway<T extends FabricObject>(obj: T, id: string | null = 'far'): T {
    if (id !== null) obj.id = id;
    obj.set({ left: 5000, top: 5000 });
    overlay.canvas.add(obj);
    return obj;
  }
  /** Whether `obj` is drawn by a render with `vpt`. */
  function drawn(obj: FabricObject, vpt: TMat2D = [1, 0, 0, 1, 0, 0]): boolean {
    const render = vi.spyOn(obj, 'render');
    overlay.canvas.setViewportTransform(vpt);
    overlay.canvas.renderAll();
    const { length } = render.mock.calls;
    render.mockRestore();
    return length > 0;
  }
  const box = (): Rect => new Rect({ width: 40, height: 40 });

  it('skips an annotation out of view at a quarter turn, and only then', () => {
    const rect = addFarAway(box());
    expect(drawn(rect, transform(0))).toBe(false);
    expect(drawn(rect, transform(30))).toBe(true);
    expect(drawn(rect, transform(90))).toBe(false);
    expect(drawn(rect, transform(90, { flipped: true }))).toBe(false);
    // In view: a scale of 0.1 puts it at (512, 493).
    expect(drawn(rect, transform(0, { scale: 0.1 }))).toBe(true);
  });

  it('draws an object with no annotation id wherever it is', () => {
    expect(drawn(addFarAway(new Circle({ radius: 5 }), null))).toBe(true);
  });

  it('draws the active object, and the members of a multi-selection', () => {
    const [first, second] = [addFarAway(box(), 'a'), addFarAway(box(), 'b')];
    overlay.canvas.setActiveObject(first);
    expect([drawn(first), drawn(second)]).toEqual([true, false]);
    overlay.canvas.setActiveObject(
      new ActiveSelection([first, second], { canvas: overlay.canvas }),
    );
    expect([drawn(first), drawn(second)]).toEqual([true, true]);
  });

  it('draws an annotation whose shadow or background may reach into view', () => {
    expect(drawn(addFarAway(new Rect({ width: 4, height: 4, shadow: new Shadow('#000') })))).toBe(
      true,
    );
    expect(drawn(addFarAway(new Rect({ width: 4, height: 4, backgroundColor: '#fff' })))).toBe(
      true,
    );
  });
});
