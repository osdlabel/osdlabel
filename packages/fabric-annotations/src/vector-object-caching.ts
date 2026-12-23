import { Color, type FabricObject } from 'fabric';

/** What decides {@link vectorObjectCaching}: the paint fields of a Fabric object. */
export type VectorPaint = Pick<FabricObject, 'opacity' | 'fill' | 'stroke' | 'strokeWidth'> &
  Partial<Pick<FabricObject, 'shadow'>>;

/**
 * Fabric's `objectCaching` for a vector annotation object: off, unless the
 * shape would look different without it.
 *
 * With it on, Fabric draws each object into a canvas of its own (at least 256
 * pixels a side, up to 2 megapixels) and copies that to the screen. The copy
 * is good for one exact zoom, so a zoom redraws every object's cache on every
 * frame, visible or not, and so do some frames of a pan, whose zoom, read back
 * from OSD's coordinates, differs in the last bits. Drawing the shape directly
 * costs less: with 500 shapes the overlay's median frame fell from 37 to 2 ms
 * while panning and from 78 to 2 ms while zooming (software rendering, so
 * only the comparison counts; "Object caching" in the OSD-Fabric integration
 * guide has more).
 *
 * Two effects apply to the object as a whole only through the cache. A
 * translucent object with both a fill and a stroke would show its fill through
 * the inner half of its stroke, and a shadow would fall from each separately.
 * Those objects keep it. Fabric does not serialize the setting, so it is
 * applied wherever an object is built or revived.
 */
export function vectorObjectCaching(paint: VectorPaint): boolean {
  if (paint.shadow) return true;
  if (paint.opacity >= 1) return false;
  const stroked = !!paint.stroke && paint.stroke !== 'transparent' && paint.strokeWidth > 0;
  return stroked && isVisibleFill(paint.fill);
}

function isVisibleFill(fill: FabricObject['fill']): boolean {
  if (!fill) return false;
  // A gradient or a pattern: assume it paints something.
  return typeof fill !== 'string' || new Color(fill).getAlpha() > 0;
}
