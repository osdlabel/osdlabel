import { describe, expect, it } from 'vitest';
import { geometryMathFor } from 'osdlabel';
import { createToolRegistry } from '@osdlabel/annotation';
import {
  EllipseGeometrySchema,
  ellipseDescriptor,
  ellipseGeometry,
  type EllipseGeometry,
} from '../../src/core.js';
import * as v from 'valibot';

const at = (fields: Partial<EllipseGeometry>): EllipseGeometry => ({
  type: 'ellipse',
  center: { x: 100, y: 50 },
  radiusX: 40,
  radiusY: 10,
  rotation: 0,
  ...fields,
});

/** The perimeter by summing 200,000 chords of the outline, each scaled per axis. */
function tracedPerimeter(g: EllipseGeometry, scale: { x: number; y: number }): number {
  const n = 200_000;
  const theta = (g.rotation * Math.PI) / 180;
  const point = (i: number) => {
    const t = (2 * Math.PI * i) / n;
    const x = g.radiusX * Math.cos(t);
    const y = g.radiusY * Math.sin(t);
    return {
      x: (x * Math.cos(theta) - y * Math.sin(theta)) * scale.x,
      y: (x * Math.sin(theta) + y * Math.cos(theta)) * scale.y,
    };
  };
  let total = 0;
  for (let i = 0; i < n; i++) {
    const a = point(i);
    const b = point(i + 1);
    total += Math.hypot(b.x - a.x, b.y - a.y);
  }
  return total;
}

describe('ellipse measurements', () => {
  const { area, perimeter, boundingBox } = ellipseGeometry.measures;

  it('has area π·rx·ry', () => {
    expect(area(at({ rotation: 33 }))).toBeCloseTo(Math.PI * 400);
  });

  it.each([
    { rotation: 0, scale: { x: 1, y: 1 } },
    { rotation: 30, scale: { x: 1, y: 1 } },
    { rotation: 30, scale: { x: 0.5, y: 2 } },
    { rotation: 90, scale: { x: 0.5, y: 2 } },
    { rotation: 217, scale: { x: 3, y: 1 } },
  ])('has the traced perimeter at $rotation° on a $scale grid', ({ rotation, scale }) => {
    const g = at({ rotation });
    const traced = tracedPerimeter(g, scale);
    expect(Math.abs(perimeter(g, scale) - traced) / traced).toBeLessThan(5e-4);
  });

  it('has the bounding box of the rotated outline', () => {
    const box = boundingBox(at({ rotation: 90 }));
    expect(box.min.x).toBeCloseTo(90);
    expect(box.max.y).toBeCloseTo(90);
  });

  it('is measured through a registry, and refused by name without one', () => {
    const g = at({});
    expect(geometryMathFor(createToolRegistry([ellipseDescriptor])).centroid(g)).toEqual(g.center);
    expect(() => geometryMathFor(undefined).area(g)).toThrow(/geometry type "ellipse"/);
  });
});

describe('EllipseGeometrySchema', () => {
  it.each([{ radiusX: -1 }, { radiusY: NaN }, { rotation: Infinity }])('refuses %o', (fields) => {
    expect(v.is(EllipseGeometrySchema, at(fields))).toBe(false);
  });
  it('accepts an ellipse', () => {
    expect(v.is(EllipseGeometrySchema, at({}))).toBe(true);
  });
});
