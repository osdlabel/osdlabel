import type { AnnotationId } from '@osdlabel/annotation';
import type { AnnotationState, ImageId } from '@osdlabel/viewer-api';
import type { OsdAnnotation, OsdFields } from './types.js';
import { copyAnnotation, type ToRaw } from './copy-host-value.js';

/**
 * Writing into `AnnotationState.byImage`, whose keys are ids the host chose.
 *
 * The maps have no prototype, so that reading an id such as `constructor` finds
 * an annotation or nothing, and a write cannot reach a global object. Neither
 * Solid's store nor a plain object takes a write to `__proto__`, so a map is
 * replaced, not written into, for that one.
 */

type ByImage = AnnotationState<OsdFields>['byImage'];
type ImageAnnotations = Record<AnnotationId, OsdAnnotation>;

const PROTO = '__proto__';

/** An empty map keyed by ids. */
export function createIdMap<T extends object>(): T {
  return Object.create(null) as T;
}

/** `map`'s own entry for `id`, never one it inherits. */
export function ownEntry<K extends string, V>(map: Record<K, V>, id: K): V | undefined {
  return Object.hasOwn(map, id) ? map[id] : undefined;
}

/** Applies `edit` to the annotations of an image, created if it has none yet. */
export function editImage(
  draft: AnnotationState<OsdFields>,
  imageId: ImageId,
  ids: readonly AnnotationId[],
  edit: (annotations: ImageAnnotations) => void,
): void {
  const current = ownEntry(draft.byImage, imageId);
  if (current && (imageId as string) !== PROTO && !ids.some((id) => (id as string) === PROTO)) {
    edit(current);
    return;
  }
  const next = Object.assign(createIdMap<ImageAnnotations>(), current);
  edit(next);
  if ((imageId as string) === PROTO) {
    const byImage = Object.assign(createIdMap<ByImage>(), draft.byImage);
    byImage[imageId] = next;
    draft.byImage = byImage;
  } else {
    draft.byImage[imageId] = next;
  }
}

/**
 * Makes `payload` the annotations of the state, as a copy, replacing only what
 * differs: an image whose annotations all equal the ones `base` holds, in the
 * same order, keeps its map, so the cells showing it have nothing to redraw.
 *
 * @param base The state before the write, without the framework's proxies.
 */
export function replaceAnnotations(
  draft: AnnotationState<OsdFields>,
  payload: ByImage,
  base: AnnotationState<OsdFields> | undefined,
  toRaw: ToRaw,
): void {
  const next = createIdMap<ByImage>();
  const source = toRaw(payload) as ByImage;
  for (const imageId of Object.keys(source) as ImageId[]) {
    const incoming = toRaw(source[imageId]!) as ImageAnnotations;
    const annotations = createIdMap<ImageAnnotations>();
    const held = base && ownEntry(base.byImage, imageId);
    for (const id of Object.keys(incoming) as AnnotationId[]) {
      annotations[id] = copyAnnotation(incoming[id]!, toRaw, held && ownEntry(held, id));
    }
    next[imageId] = held && hasSameEntries(held, annotations) ? held : annotations;
  }

  // Image by image where that gives the order of the payload, which is the
  // order `serialize` writes; otherwise all at once.
  const nextIds = Object.keys(next) as ImageId[];
  const heldIds = base ? (Object.keys(base.byImage) as ImageId[]) : [];
  const keptIds = heldIds.filter((id) => Object.hasOwn(next, id));
  if (
    !base ||
    [...heldIds, ...nextIds].some((id) => (id as string) === PROTO) ||
    keptIds.some((id, index) => nextIds[index] !== id)
  ) {
    draft.byImage = next;
    return;
  }
  for (const id of heldIds) if (!Object.hasOwn(next, id)) delete draft.byImage[id];
  for (const id of nextIds) if (next[id] !== base.byImage[id]) draft.byImage[id] = next[id]!;
}

function hasSameEntries(a: ImageAnnotations, b: ImageAnnotations): boolean {
  const ids = Object.keys(a) as AnnotationId[];
  const otherIds = Object.keys(b);
  return (
    ids.length === otherIds.length &&
    ids.every((id, index) => otherIds[index] === id && a[id] === b[id])
  );
}
