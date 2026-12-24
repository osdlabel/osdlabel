import { Color, type FabricObject } from 'fabric';

/** What decides {@link vectorObjectCaching}: the paint fields of a Fabric object. */
export type VectorPaint = Pick<FabricObject, 'opacity' | 'fill' | 'stroke' | 'strokeWidth'> &
  Partial<Pick<FabricObject, 'backgroundColor' | 'globalCompositeOperation' | 'shadow'>>;

/**
 * Fabric's `objectCaching` for a vector annotation object: off, unless the
 * shape would look different without it. Pass the object itself, or the
 * options it is about to be built with.
 *
 * With it on, Fabric draws each object into a canvas of its own and copies
 * that to the screen. The copy is good for one exact zoom, so a zoom redraws
 * every object's cache on every frame, and so do some frames of a pan. Drawing
 * an ordinary shape directly costs less. "Object caching" in the OSD-Fabric
 * integration guide has the measurements, and the exception: outlines of
 * thousands of points.
 *
 * Three things apply to the object as a whole only through the cache, so
 * objects that have them keep it:
 *
 * - an `opacity` below 1 over two or more of a fill, a stroke and a
 *   `backgroundColor`: drawn directly, each shows through the one above it;
 * - a shadow, which each paint would cast separately;
 * - a `globalCompositeOperation` other than `source-over`, which each paint
 *   would apply to the ones below it.
 *
 * Fabric does not serialize the setting, so it has to be applied wherever an
 * object is built or revived. {@link getFabricOptions},
 * {@link buildFabricObjectFromGeometry} and
 * {@link createFabricObjectFromRawData} do. It is decided once: after changing
 * any of these fields on a live object with `set()`, apply it again.
 *
 * @example
 * ```ts
 * object.set({ opacity: 0.5 });
 * object.set({ objectCaching: vectorObjectCaching(object) });
 * ```
 */
export function vectorObjectCaching(paint: VectorPaint): boolean {
  if (paint.shadow) return true;
  if ((paint.globalCompositeOperation ?? 'source-over') !== 'source-over') return true;
  if (paint.opacity >= 1) return false;
  const paints = [
    isVisible(paint.fill),
    isVisible(paint.stroke) && paint.strokeWidth > 0,
    isVisible(paint.backgroundColor),
  ];
  return paints.filter(Boolean).length >= 2;
}

function isVisible(paint: FabricObject['fill'] | undefined): boolean {
  if (!paint) return false;
  // A gradient or a pattern: assume it paints something.
  return typeof paint !== 'string' || new Color(paint).getAlpha() > 0;
}

/**
 * `options` for an open path: no fill, and the caching that suits what is left.
 * Clearing the fill alone would keep a cache decided for the filled shape.
 */
export function openPathOptions<T extends VectorPaint>(
  options: T,
): T & { fill: string; objectCaching: boolean } {
  const open = { ...options, fill: 'transparent' };
  return { ...open, objectCaching: vectorObjectCaching(open) };
}
