/**
 * Who may change what Fabric has selected on an annotation canvas, and which way
 * the change then flows. Plumbing between this package, `osdlabel` and the two
 * bindings, which import it as `@osdlabel/fabric-annotations/canvas-selection`.
 * Not in the package's barrel on purpose.
 *
 * There is one source of truth, the selected annotation id in the host's state.
 * What the user does on the canvas is written to it by the select tool. Every
 * other change of the canvas selection follows from it, and is made here, inside
 * {@link changeSelectionQuietly}, so that it is never taken for the user's.
 */
import type { Canvas, FabricObject } from 'fabric';

/** Keeps a canvas's selection in step with the state: the select tool, while it is active. */
export interface SelectionKeeper {
  /** Takes annotation objects off the canvas, for a rebuild to put new ones in their place. */
  removeForRebuild(objects: readonly FabricObject[]): void;
  /** The new objects are on the canvas. */
  finishRebuild(): void;
  /** Selects these annotations together again once the next rebuild has put them back. */
  selectAfterRebuild(ids: readonly string[]): void;
  /** Makes the canvas show what the state has selected. */
  reconcile(): void;
}

const keepers = new WeakMap<object, SelectionKeeper>();
const quiet = new WeakSet<object>();
/**
 * The annotation each canvas last showed or could have shown as the selected one,
 * and whether the state has lost it. That is asked of the state each time: the
 * annotation may have come back without this canvas being rebuilt. Kept by canvas,
 * not by tool: when a cell gets another image, one binding rebuilds the canvas
 * before its tool is replaced, and the other after it is put away.
 */
const seen = new WeakMap<object, { readonly id: string; isGone: () => boolean }>();

/** Notes that the annotation the state has selected exists, on the image `canvas` shows. */
export function noteSelectedIsHere(canvas: object, id: string): void {
  seen.set(canvas, { id, isGone: () => false });
}

/**
 * Whether the annotation was here and the state has it no more. One that never was
 * here is not gone: a host may select an annotation it is about to add.
 */
export function isSelectedGone(canvas: object, id: string): boolean {
  const last = seen.get(canvas);
  return last?.id === id && last.isGone();
}

/** Makes `keeper` the one for `canvas`, until the function returned is called. */
export function keepSelection(canvas: object, keeper: SelectionKeeper): () => void {
  keepers.set(canvas, keeper);
  return () => {
    if (keepers.get(canvas) === keeper) keepers.delete(canvas);
  };
}

/** Runs `change`, in which what Fabric reports of the selection is not the user's doing. */
export function changeSelectionQuietly(canvas: object, change: () => void): void {
  // An outer call may still be under way.
  const wasQuiet = quiet.has(canvas);
  quiet.add(canvas);
  try {
    change();
  } finally {
    if (!wasQuiet) quiet.delete(canvas);
  }
}

/** Whether the canvas's selection is being changed by osdlabel, not by the user. */
export function isSelectionQuiet(canvas: object): boolean {
  return quiet.has(canvas);
}

/**
 * Makes a canvas show what the state has selected. Call it whenever the selected
 * id changes. Does nothing on a canvas where the select tool is not active.
 */
export function reconcileSelection(canvas: object): void {
  keepers.get(canvas)?.reconcile();
}

/**
 * Takes a cell's annotation objects off its canvas, for new ones to be built.
 *
 * @param isInState Whether the state has an annotation, on any image. Asked again
 *   later, so it must read the state as it is when called.
 */
export function removeForRebuild(
  canvas: Pick<Canvas, 'getObjects' | 'remove'>,
  isInState: (id: string) => boolean,
): void {
  const objects = canvas.getObjects().filter((object) => object.id);
  const last = seen.get(canvas);
  if (last) last.isGone = () => !isInState(last.id);
  const keeper = keepers.get(canvas);
  if (keeper) keeper.removeForRebuild(objects);
  else if (objects.length > 0) canvas.remove(...objects);
}

/**
 * Has a multi-selection made again once the next rebuild is over, unless the user
 * or the host selects something else first.
 *
 * @returns Whether that is seen to: not on a canvas without a keeper.
 */
export function selectAfterRebuild(canvas: object, ids: readonly string[]): boolean {
  const keeper = keepers.get(canvas);
  keeper?.selectAfterRebuild(ids);
  return keeper !== undefined;
}

/** Ends what {@link removeForRebuild} began, once the new objects are on the canvas. */
export function finishRebuild(canvas: object): void {
  keepers.get(canvas)?.finishRebuild();
}

/** Takes one object off a canvas that another has just been put in the place of. */
export function removeReplaced(canvas: Pick<Canvas, 'remove'>, object: FabricObject): void {
  changeSelectionQuietly(canvas, () => canvas.remove(object));
  reconcileSelection(canvas);
}
