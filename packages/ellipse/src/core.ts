import type { AxisScale, GeometryDescriptor, Point, ToolDescriptor } from '@osdlabel/annotation';
import * as v from 'valibot';

/**
 * The ellipse without Fabric: everything a server, a validator or the state
 * layer needs. `index.ts` adds what draws and edits it. Nothing here may
 * import Fabric.
 */

/**
 * An ellipse in image-space pixels, possibly rotated. Its axes are semi-axes
 * before rotation: `radiusX` runs along the image's x axis at rotation 0.
 */
export interface EllipseGeometry {
  readonly type: 'ellipse';
  readonly center: Point;
  readonly radiusX: number;
  readonly radiusY: number;
  /** Clockwise rotation about the centre, in degrees (image y points down). */
  readonly rotation: number;
}

declare module '@osdlabel/annotation' {
  interface ExtensionToolTypes {
    readonly ellipse: true;
  }
  interface ExtensionGeometries {
    readonly ellipse: EllipseGeometry;
  }
}

declare module '@osdlabel/viewer-api' {
  interface KeyboardShortcutMap {
    /** Selects the ellipse tool. Defaults to `e`. */
    readonly ellipseTool?: string;
  }
}

const finite = v.pipe(v.number(), v.finite());
const semiAxis = v.pipe(finite, v.minValue(0));

export const EllipseGeometrySchema = v.object({
  type: v.literal('ellipse'),
  center: v.object({ x: finite, y: finite }),
  radiusX: semiAxis,
  radiusY: semiAxis,
  rotation: finite,
});

/**
 * Semi-axes of the ellipse after each image axis is scaled on its own. A
 * rotated ellipse is still an ellipse then, but its axes turn and change
 * length: they are the singular values of the scale times the shape's matrix.
 */
function scaledSemiAxes(
  { radiusX, radiusY, rotation }: EllipseGeometry,
  scale: AxisScale,
): readonly [number, number] {
  const theta = (rotation * Math.PI) / 180;
  const cos = Math.cos(theta);
  const sin = Math.sin(theta);
  const a = scale.x * radiusX * cos;
  const b = -scale.x * radiusY * sin;
  const c = scale.y * radiusX * sin;
  const d = scale.y * radiusY * cos;
  const sum = Math.hypot(a + d, c - b);
  const difference = Math.hypot(a - d, b + c);
  return [(sum + difference) / 2, Math.abs(sum - difference) / 2];
}

/**
 * Ramanujan's second approximation, the one osdlabel uses for a circle on an
 * anisotropic image. Exact for a circle, within 1e-6 relative at an axis ratio
 * of 5, and at worst 0.04% short (a flat ellipse, whose perimeter is `4a`).
 */
export function ellipsePerimeter(a: number, b: number): number {
  if (a + b === 0) return 0;
  const h = ((a - b) / (a + b)) ** 2;
  return Math.PI * (a + b) * (1 + (3 * h) / (10 + Math.sqrt(4 - 3 * h)));
}

export const ellipseGeometry: GeometryDescriptor<EllipseGeometry> = {
  type: 'ellipse',
  schema: EllipseGeometrySchema,
  measures: {
    area: (g) => Math.PI * g.radiusX * g.radiusY,
    perimeter: (g, scale) => ellipsePerimeter(...scaledSemiAxes(g, scale)),
    centroid: (g) => g.center,
    boundingBox: ({ center, radiusX, radiusY, rotation }) => {
      const theta = (rotation * Math.PI) / 180;
      const dx = Math.hypot(radiusX * Math.cos(theta), radiusY * Math.sin(theta));
      const dy = Math.hypot(radiusX * Math.sin(theta), radiusY * Math.cos(theta));
      return {
        min: { x: center.x - dx, y: center.y - dy },
        max: { x: center.x + dx, y: center.y + dy },
      };
    },
  },
  payload: {
    fabricClass: 'Ellipse',
    isValid: ({ rx, ry }) => v.is(semiAxis, rx) && v.is(semiAxis, ry),
  },
};

/** Pass it to `deserialize`: `deserialize(doc, { tools: [ellipseDescriptor] })`. */
export const ellipseDescriptor: ToolDescriptor = {
  id: 'ellipse',
  label: 'Ellipse',
  geometries: [ellipseGeometry],
  shortcut: { name: 'ellipseTool', defaultKey: 'e' },
};
