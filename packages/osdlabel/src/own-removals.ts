import type { Canvas, FabricObject } from 'fabric';

/** Canvases osdlabel is taking objects off right now. */
const removing = new WeakSet<object>();

/**
 * Takes objects off a canvas to put others in their place.
 *
 * Fabric deselects a selected object that is removed, and reports it as it
 * reports the user deselecting. So what the select tool hears meanwhile is not
 * passed on to the state; see {@link isReplacingObjects}.
 */
export function removeToReplace(
  canvas: Pick<Canvas, 'remove'>,
  objects: readonly FabricObject[],
): void {
  if (objects.length === 0) return;
  removing.add(canvas);
  try {
    canvas.remove(...objects);
  } finally {
    removing.delete(canvas);
  }
}

/** Whether a change of the selection comes from {@link removeToReplace}, not from the user. */
export function isReplacingObjects(canvas: object): boolean {
  return removing.has(canvas);
}
