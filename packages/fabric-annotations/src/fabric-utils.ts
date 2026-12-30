import {
  Rect,
  Circle,
  Line,
  Polyline,
  Polygon,
  util,
  FabricObject,
  Color,
  version as FABRIC_VERSION,
} from 'fabric';
import type { Annotation, AnnotationStyle, GeometryType } from '@osdlabel/annotation';
import { MASK_RAW_FORMAT, type VectorGeometry } from '@osdlabel/annotation';
import type { FabricFields, FabricRawAnnotationData } from './types.js';
import type { FabricGeometryLookup } from './fabric-geometry.js';
import { buildMaskFabricObject } from './mask-fabric-object.js';
import { rectangleOrigin } from './rectangle-anchor.js';
import { applyShapeControls } from './shape-controls.js';
import { vectorObjectCaching } from './vector-object-caching.js';

export function getFabricOptions(style: AnnotationStyle, id: string) {
  const fill = new Color(style.fillColor);
  if (style.fillOpacity !== undefined) {
    fill.setAlpha(style.fillOpacity);
  }

  const paint = {
    fill: fill.toRgba(),
    stroke: style.strokeColor,
    strokeWidth: style.strokeWidth,
    opacity: style.opacity,
  };
  // Optional in the type, so options a host builds by hand still fit
  // `FabricShapeOptions` without it.
  const caching: { objectCaching?: boolean } = { objectCaching: vectorObjectCaching(paint) };

  return {
    ...paint,
    ...caching,
    strokeDashArray: style.strokeDashArray ? [...style.strokeDashArray] : null,
    id,
    strokeUniform: true,
  };
}

/**
 * Serialize a Fabric object into a FabricRawAnnotationData envelope.
 * The `id` property is included automatically via FabricObject.customProperties.
 */
export function serializeFabricObject(obj: FabricObject): FabricRawAnnotationData {
  return {
    format: 'fabric',
    fabricVersion: FABRIC_VERSION,
    data: obj.toObject() as Record<string, unknown>,
  };
}

/**
 * Deserialize a RawAnnotationData envelope back into a Fabric object.
 *
 * Resolves to `null` only for an envelope that is not Fabric's. A Fabric
 * payload that cannot be revived rejects with Fabric's error, whether it names
 * a class that is not registered or its class's `fromObject` fails on
 * malformed data. Fabric's `enlivenObjects` would otherwise drop the latter
 * silently, and the annotation would vanish with nothing reported (#209).
 */
export async function deserializeFabricObject(
  raw: FabricRawAnnotationData,
): Promise<FabricObject | null> {
  if (raw.format !== 'fabric') return null;

  const objects = await util.enlivenObjects([raw.data], {
    // Called with the error for an object whose `fromObject` rejected; the
    // default reviver swallows it.
    reviver: (_serialized, _instance, error) => {
      if (error !== undefined) throw error;
    },
  });
  if (objects.length === 0) return null;

  return objects[0] as FabricObject;
}

export interface CreateFabricObjectOptions {
  /**
   * Tint to draw a mask in, in place of the one recorded on it. Display only;
   * ignored for vector annotations.
   */
  readonly maskFill?: string | undefined;
  /** The display budget for a mask; see `BuildMaskFabricObjectOptions.maxCanvasPixels`. */
  readonly maxCanvasPixels?: number | undefined;
  /** The registered geometry kinds, for one from outside osdlabel. */
  readonly geometries?: FabricGeometryLookup | undefined;
}

/**
 * Create a Fabric object from an Annotation's rawAnnotationData.
 * Sets selectable/evented to true for committed annotations, and gives it the
 * handles its geometry type gets ({@link applyShapeControls}; a point gets
 * none), and its object caching ({@link vectorObjectCaching}), neither of
 * which Fabric serializes.
 *
 * The saved data is revived as saved: a rectangle or circle saved skewed or
 * stretched, as handles could leave one before they were constrained, still
 * paints that way. The next edit committed through osdlabel's
 * `processObjectModified` replaces its data with data that paints its
 * geometry.
 *
 * Masks take a different path: their payload is pixels rather than a
 * serialized Fabric object, so they are rasterized into a Fabric `Image`,
 * locked against transforms and without handles.
 */
export async function createFabricObjectFromRawData(
  annotation: Annotation<FabricFields>,
  options?: CreateFabricObjectOptions,
): Promise<FabricObject | null> {
  const raw = annotation.rawAnnotationData;
  if (raw.format === MASK_RAW_FORMAT) {
    return buildMaskFabricObject(raw, {
      id: annotation.id,
      fill: options?.maskFill,
      maxCanvasPixels: options?.maxCanvasPixels,
    });
  }

  const obj = await deserializeFabricObject(raw);
  if (!obj) return null;

  obj.set({
    selectable: true,
    evented: true,
    objectCaching: vectorObjectCaching(obj),
    ...(annotation.geometry.type === 'point' ? { hasControls: false } : {}),
  });
  const registered = options?.geometries?.fabricGeometry(annotation.geometry.type);
  if (registered) registered.prepareObject?.(obj);
  else applyShapeControls(obj, annotation.geometry.type);

  return obj;
}

/**
 * The geometry of kind `type` that `obj` paints, or `null` if it paints none.
 * `geometries` adds kinds from outside osdlabel to the built-in ones.
 */
export function getGeometryFromFabricObject(
  obj: FabricObject,
  type: GeometryType,
  geometries?: FabricGeometryLookup,
): VectorGeometry | null {
  const registered = geometries?.fabricGeometry(type);
  if (registered) return registered.fromObject(obj);

  // Masks are never derived from their Fabric object: the rendered image holds
  // no pixel-count and is locked against transforms, so geometry only ever
  // flows the other way (buffer -> annotation).
  if (type === 'mask') return null;

  if (type === 'rectangle' && obj instanceof Rect) {
    const width = obj.width * obj.scaleX;
    const height = obj.height * obj.scaleY;
    // Read from the centre rather than left/top, which name whatever origin
    // the object has. Fabric 7's default origin is the centre, and rectangles
    // saved by earlier releases carry it at their drag start.
    const center = obj.getCenterPoint();

    return {
      type: 'rectangle',
      origin: rectangleOrigin(center, width, height),
      width: width,
      height: height,
      rotation: obj.angle,
    };
  }

  if (type === 'circle' && obj instanceof Circle) {
    const radius = obj.radius * Math.max(Math.abs(obj.scaleX), Math.abs(obj.scaleY));
    const center = obj.getCenterPoint();
    return {
      type: 'circle',
      center: { x: center.x, y: center.y },
      radius: radius,
    };
  }

  if (type === 'line' && obj instanceof Line) {
    const matrix = obj.calcTransformMatrix();
    const cx = (obj.x1 + obj.x2) / 2;
    const cy = (obj.y1 + obj.y2) / 2;
    const p1 = util.transformPoint({ x: obj.x1 - cx, y: obj.y1 - cy }, matrix);
    const p2 = util.transformPoint({ x: obj.x2 - cx, y: obj.y2 - cy }, matrix);
    return {
      type: 'line',
      start: { x: p1.x, y: p1.y },
      end: { x: p2.x, y: p2.y },
    };
  }

  if (type === 'point' && obj instanceof Circle) {
    const center = obj.getCenterPoint();
    return {
      type: 'point',
      position: { x: center.x, y: center.y },
    };
  }

  if (type === 'polyline' || type === 'polygon') {
    // Polygon extends Polyline in Fabric, so instanceof Polyline matches both
    if (obj instanceof Polyline) {
      const matrix = obj.calcTransformMatrix();
      const pathOffset = obj.pathOffset || { x: 0, y: 0 };
      const points = (obj.points || []).map((p) => {
        const centeredP = { x: p.x - pathOffset.x, y: p.y - pathOffset.y };
        const tp = util.transformPoint(centeredP, matrix);
        return { x: tp.x, y: tp.y };
      });
      // Determine actual geometry type from the Fabric object class
      const geometryType = obj instanceof Polygon ? 'polygon' : 'polyline';
      return {
        type: geometryType,
        points: points,
      };
    }
  }

  return null;
}

/** The options object produced by getFabricOptions. */
export type FabricShapeOptions = ReturnType<typeof getFabricOptions>;
