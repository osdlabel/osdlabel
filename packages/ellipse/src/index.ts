import { Ellipse, util, type FabricObject } from 'fabric';
import { applyShapeControls, type FabricGeometry } from '@osdlabel/fabric-annotations';
import type { ToolImplementation } from 'osdlabel';
import { ellipseDescriptor, ellipseGeometry, type EllipseGeometry } from './core.js';
import { EllipseTool } from './ellipse-tool.js';

export * from './core.js';
export { EllipseTool } from './ellipse-tool.js';

/** Below this, a skew is rounding left by composing rotations, not a shear. */
const MAX_SKEW_DEGREES = 1e-6;

const fabricEllipse: FabricGeometry<EllipseGeometry> = {
  descriptor: ellipseGeometry,
  toObject: ({ center, radiusX, radiusY, rotation }, options) => {
    const ellipse = new Ellipse({
      ...options,
      left: center.x,
      top: center.y,
      rx: radiusX,
      ry: radiusY,
      angle: rotation,
      originX: 'center',
      originY: 'center',
      selectable: true,
      evented: true,
    });
    applyShapeControls(ellipse, 'rectangle');
    return ellipse;
  },
  // Read through the whole transform, so it is right inside a multi-selection
  // too. A mirror (a handle dragged past the opposite side) comes out as a
  // negative scale, which an ellipse's symmetry makes the same shape.
  fromObject: (object) => {
    if (!(object instanceof Ellipse)) return null;
    const { translateX, translateY, scaleX, scaleY, angle } = util.qrDecompose(
      object.calcTransformMatrix(),
    );
    return {
      type: 'ellipse',
      center: { x: translateX, y: translateY },
      radiusX: object.rx * Math.abs(scaleX),
      radiusY: object.ry * Math.abs(scaleY),
      rotation: ((angle % 360) + 360) % 360,
    };
  },
  prepareObject: (object: FabricObject) => applyShapeControls(object, 'rectangle'),
  isExact: (object) =>
    Math.abs(util.qrDecompose(object.calcTransformMatrix()).skewX) < MAX_SKEW_DEGREES,
};

/** The whole tool. Pass it to the annotator: `<Annotator tools={[ellipseTool]} … />`. */
export const ellipseTool: ToolImplementation = {
  descriptor: ellipseDescriptor,
  geometries: [fabricEllipse],
  create: () => new EllipseTool(),
};
