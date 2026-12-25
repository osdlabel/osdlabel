/**
 * The writes behind `applyAnnotationAction` and `applyContextAction`. Plumbing
 * between this package and the two bindings, which import it as
 * `osdlabel/state-writes`. Not in the package's barrel or `osdlabel/core` on
 * purpose, like `osdlabel/annotator-lifecycle`.
 */
import type { AnnotationId } from '@osdlabel/annotation';
import type { AnnotationState, ImageId } from '@osdlabel/viewer-api';
import type { ContextState } from '@osdlabel/annotation-context';
import type { AnnotationAction, AnnotationUpdate, ContextAction } from './actions.js';
import type { OsdAnnotation, OsdFields } from './types.js';
import { editImage, ownEntry, replaceAnnotations } from './annotation-maps.js';
import { copyAnnotation, isUncopied, markStored, updateHostValue } from './copy-host-value.js';

/** What a binding tells these writes about its state. */
export interface WriteOptions<TState> {
  /**
   * The state before the action, without proxies. What an action writes that is
   * equal to what is here is kept by identity, so nothing downstream redraws it.
   */
  readonly base?: TState | undefined;
  /**
   * Returns the object behind a proxy, and any other object as it is. For a
   * framework whose state the host reads through proxies, so that an annotation
   * the host passes back is recognised.
   */
  readonly toRaw?: ((value: object) => object) | undefined;
  /**
   * Whether a store of the framework owns an object, so that contexts a host
   * keeps in one are held as they are and the state follows its writes. Not for
   * annotations: those the user edits, and the host's store must not see that.
   */
  readonly isStoreOwned?: ((value: object) => boolean) | undefined;
}

/** `applyAnnotationAction`, with what a binding knows about its own state. */
export function writeAnnotations(
  draft: AnnotationState<OsdFields>,
  action: AnnotationAction,
  { base, toRaw = (value) => value }: WriteOptions<AnnotationState<OsdFields>> = {},
): void {
  switch (action.type) {
    case 'ADD_ANNOTATION': {
      const { annotation, hasUncopied } = copyAnnotation(
        action.payload,
        toRaw,
        heldAnnotation(base, action.payload.imageId, action.payload.id),
      );
      const now = new Date().toISOString();
      editImage(draft, annotation.imageId, [annotation.id], (imageAnns) => {
        imageAnns[annotation.id] = markStored(
          { ...annotation, createdAt: now, updatedAt: now },
          hasUncopied,
        );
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
          // No patch at all is an empty one, as it is to a spread.
          copied: copyAnnotation(patch ?? {}, toRaw, heldAnnotation(base, imageId, id)),
        }))
    : [];
  if (known.length === 0) return false;
  const now = new Date().toISOString();
  editImage(
    draft,
    imageId,
    known.map(({ id }) => id),
    (imageAnns) => {
      for (const { id, copied } of known) {
        imageAnns[id] = markStored(
          { ...imageAnns[id]!, ...copied.annotation, updatedAt: now },
          // What the annotation held before may be uncopied as well.
          copied.hasUncopied || isUncopied(heldAnnotation(base, imageId, id)),
        );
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

/** `applyContextAction`, with what a binding knows about its own state. */
export function writeContexts(
  draft: ContextState,
  action: ContextAction,
  { base, toRaw, isStoreOwned }: WriteOptions<ContextState> = {},
): void {
  switch (action.type) {
    case 'SET_CONTEXTS':
      if (!action.payload) {
        throw new TypeError(
          `osdlabel: the contexts to set are ${String(action.payload)}, not an array`,
        );
      }
      // Equal ones are no change, so that a host may set its contexts from an
      // effect that runs again when they change. Compared with `base`, never
      // with the draft: reading a `Map` through an Immer draft throws.
      draft.contexts = updateHostValue(base?.contexts, action.payload, toRaw, isStoreOwned);
      break;
    case 'SET_ACTIVE_CONTEXT':
      draft.activeContextId = action.payload;
      break;
    case 'SET_DISPLAYED_CONTEXTS':
      // The types ask for an array, but a missing one has always meant none.
      draft.displayedContextIds =
        action.payload &&
        updateHostValue(base?.displayedContextIds, action.payload, toRaw, isStoreOwned);
      break;
  }
}
