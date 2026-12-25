/**
 * The writes behind `applyAnnotationAction`. Plumbing between this package and
 * the two bindings, which import it as `osdlabel/annotation-writes`. Not in the
 * package's barrel on purpose, like `osdlabel/annotator-lifecycle`.
 */
import type { AnnotationId } from '@osdlabel/annotation';
import type { AnnotationState, ImageId } from '@osdlabel/viewer-api';
import type { AnnotationAction, AnnotationUpdate } from './actions.js';
import type { OsdAnnotation, OsdFields } from './types.js';
import { editImage, ownEntry, replaceAnnotations } from './annotation-maps.js';
import { copyAnnotation, markStored } from './copy-host-value.js';

/** What a binding tells {@link writeAnnotations} about its state. */
export interface AnnotationWriteOptions {
  /**
   * The state before the action, without proxies. What an action writes that is
   * equal to what is here is kept by identity, so nothing downstream redraws it.
   */
  readonly base?: AnnotationState<OsdFields> | undefined;
  /**
   * Returns the object behind a proxy, and any other object as it is. For a
   * framework whose state the host reads through proxies, so that an annotation
   * the host passes back is recognised.
   */
  readonly toRaw?: ((value: object) => object) | undefined;
}

/** `applyAnnotationAction`, with what a binding knows about its own state. */
export function writeAnnotations(
  draft: AnnotationState<OsdFields>,
  action: AnnotationAction,
  { base, toRaw = (value) => value }: AnnotationWriteOptions = {},
): void {
  switch (action.type) {
    case 'ADD_ANNOTATION': {
      const annotation = copyAnnotation(
        action.payload,
        toRaw,
        heldAnnotation(base, action.payload.imageId, action.payload.id),
      );
      const now = new Date().toISOString();
      editImage(draft, annotation.imageId, [annotation.id], (imageAnns) => {
        imageAnns[annotation.id] = markStored({ ...annotation, createdAt: now, updatedAt: now });
      });
      draft.changeCounter += 1;
      break;
    }
    case 'UPDATE_ANNOTATION': {
      const { id, imageId, patch } = action.payload;
      if (updateImage(draft, imageId, [{ id, patch }], base, toRaw)) draft.changeCounter += 1;
      break;
    }
    case 'UPDATE_ANNOTATIONS': {
      const { imageId, updates } = action.payload;
      if (updateImage(draft, imageId, updates, base, toRaw)) draft.changeCounter += 1;
      break;
    }
    case 'DELETE_ANNOTATION': {
      const { id, imageId } = action.payload;
      if (ownEntry(draft.byImage, imageId)) {
        editImage(draft, imageId, [id], (imageAnns) => {
          delete imageAnns[id];
        });
        draft.changeCounter += 1;
      }
      break;
    }
    case 'LOAD_ANNOTATIONS': {
      replaceAnnotations(draft, action.payload, base, toRaw);
      draft.changeCounter += 1;
      break;
    }
  }
}

/** Applies the updates whose annotation the image holds. Returns whether there was one. */
function updateImage(
  draft: AnnotationState<OsdFields>,
  imageId: ImageId,
  updates: readonly AnnotationUpdate[],
  base: AnnotationState<OsdFields> | undefined,
  toRaw: (value: object) => object,
): boolean {
  const held = ownEntry(draft.byImage, imageId);
  // Copied before anything is written, since a copy can throw.
  const known = held
    ? updates
        .filter(({ id }) => Object.hasOwn(held, id))
        .map(({ id, patch }) => ({
          id,
          patch: copyAnnotation(patch, toRaw, heldAnnotation(base, imageId, id)),
        }))
    : [];
  if (known.length === 0) return false;
  const now = new Date().toISOString();
  editImage(
    draft,
    imageId,
    known.map(({ id }) => id),
    (imageAnns) => {
      for (const { id, patch } of known) {
        imageAnns[id] = markStored({
          ...imageAnns[id]!,
          ...patch,
          updatedAt: now,
        });
      }
    },
  );
  return true;
}

/** The annotation the state held before the action, if any. */
function heldAnnotation(
  base: AnnotationState<OsdFields> | undefined,
  imageId: ImageId,
  id: AnnotationId,
): OsdAnnotation | undefined {
  const annotations = base && ownEntry(base.byImage, imageId);
  return annotations && ownEntry(annotations, id);
}
