import { describe, expect, it } from 'vitest';
import { GESTURES, chooseZooms, coldZoomStops, fillStops, poseAt } from '../src/trajectory.js';
import type { Scene } from '../src/trajectory.js';

const slide = chooseZooms({ home: 1, native: 28, max: 40 });
const scene: Scene = { centerX: 0.5, centerY: 0.36, cellAspect: 0.5625, zooms: slide };

describe('chooseZooms', () => {
  it('goes to 1:1 when the options allow it', () => {
    expect(slide.deep).toBe(28);
    expect(slide.magnified).toBe(56);
  });

  it('stops at the deepest zoom the options allow', () => {
    expect(chooseZooms({ home: 1, native: 115, max: 40 }).deep).toBe(40);
  });

  it('still zooms in on an image that is past 1:1 when fitted', () => {
    const small = chooseZooms({ home: 1, native: 0.5, max: 40 });
    expect(small.deep).toBe(2);
    expect(small.pan).toBeGreaterThan(small.home);
  });
});

describe('poseAt', () => {
  it.each(GESTURES)('%s starts at the centre', (gesture) => {
    const pose = poseAt(gesture, scene, 0);
    expect(pose.x).toBeCloseTo(0.5);
    expect(pose.y).toBeCloseTo(0.36);
  });

  it('zooms from home to deep and back', () => {
    expect(poseAt('zoom', scene, 0).zoom).toBeCloseTo(slide.home);
    expect(poseAt('zoom', scene, 0.5).zoom).toBeCloseTo(slide.deep);
    expect(poseAt('zoom', scene, 1).zoom).toBeCloseTo(slide.home);
  });

  it('keeps the slow pan on the fast path, so filling one covers both', () => {
    expect(poseAt('pan-slow', scene, 1)).toEqual(poseAt('pan-fast', scene, 1 / 8));
  });
});

describe('coldZoomStops', () => {
  it('ends at the deep zoom, in equal ratios', () => {
    const stops = coldZoomStops(slide);
    expect(stops).toHaveLength(4);
    expect(stops.at(-1)!).toBeCloseTo(28);
    expect(stops[1]! / stops[0]!).toBeCloseTo(stops[3]! / stops[2]!);
  });
});

describe('fillStops', () => {
  it('stops at the outermost points of the pan loop', () => {
    const at = (t: number) => poseAt('pan-fast', scene, t);
    const stops = fillStops('pan-fast').map(at);
    const path = Array.from({ length: 2001 }, (_, i) => at(i / 2000));
    for (const axis of ['x', 'y'] as const) {
      expect(Math.max(...stops.map((p) => p[axis]))).toBeCloseTo(
        Math.max(...path.map((p) => p[axis])),
      );
      expect(Math.min(...stops.map((p) => p[axis]))).toBeCloseTo(
        Math.min(...path.map((p) => p[axis])),
      );
    }
  });

  it('covers the zoom in equal level steps from home to deep', () => {
    const zooms = fillStops('zoom').map((t) => poseAt('zoom', scene, t).zoom);
    expect(zooms[0]).toBeCloseTo(slide.home);
    expect(zooms.at(-1)!).toBeCloseTo(slide.deep);
    expect(zooms[1]! / zooms[0]!).toBeCloseTo(zooms[16]! / zooms[15]!);
  });
});
