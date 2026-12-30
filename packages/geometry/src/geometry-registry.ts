import type { AxisScale, Geometry, GeometryLookup, Point } from '@osdlabel/annotation';
import * as builtIn from './geometry-math.js';

/** The geometry math functions, bound to a registry; see {@link geometryMathFor}. */
export interface GeometryMath {
  readonly area: (geometry: Geometry) => number;
  readonly perimeter: (geometry: Geometry) => number;
  readonly centroid: (geometry: Geometry) => Point;
  readonly boundingBox: (geometry: Geometry) => { readonly min: Point; readonly max: Point };
}

const PIXELS: AxisScale = { x: 1, y: 1 };

/**
 * `area`, `perimeter`, `centroid` and `boundingBox` for the built-in kinds and
 * those of `registry`.
 *
 * Functions of its own rather than an optional argument on the existing ones:
 * `geometries.map(area)` compiles today, and would not once `area` had a
 * second parameter that is not a number.
 */
export function geometryMathFor(registry: GeometryLookup | undefined): GeometryMath {
  // The lookup is by the geometry's own `type`, so the descriptor found is its own.
  const measures = (geometry: Geometry) => registry?.geometry(geometry.type)?.measures;
  return {
    area: (g) => measures(g)?.area(g as never) ?? builtIn.area(g),
    perimeter: (g) => measures(g)?.perimeter(g as never, PIXELS) ?? builtIn.perimeter(g),
    centroid: (g) => measures(g)?.centroid(g as never) ?? builtIn.centroid(g),
    boundingBox: (g) => measures(g)?.boundingBox(g as never) ?? builtIn.boundingBox(g),
  };
}
