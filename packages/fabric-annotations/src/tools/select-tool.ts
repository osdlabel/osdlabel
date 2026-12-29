import { ActiveSelection, type Canvas, type FabricObject, type TPointerEventInfo } from 'fabric';
import { BaseTool, type ToolCallbacks } from './base-tool.js';
import type { AnnotationId, Point } from '@osdlabel/annotation';
import type { ImageId } from '@osdlabel/viewer-api';
import type { KeyboardShortcutMap } from '@osdlabel/viewer-api';
import type { ToolOverlay } from '../types.js';
import {
  changeSelectionQuietly,
  isSelectedGone,
  isSelectionQuiet,
  keepSelection,
  noteSelectedIsHere,
} from '../canvas-selection.js';
import { configureGroupSelection, isGroupSelection } from '../group-selection.js';
import {
  PolyVertexEditor,
  DEFAULT_VERTEX_EDIT_LONG_PRESS_MS,
  DEFAULT_VERTEX_EDIT_MOVE_TOLERANCE_PX,
  type VertexEditConfig,
} from '../poly-vertex-editor.js';
/**
 * Whether `object` is locked against moving, as a mask is. It must not join a
 * multi-selection; see {@link SelectTool}.
 */
function isTransformLocked(object: FabricObject): boolean {
  return object.lockMovementX && object.lockMovementY;
}

/** Whether an object may be marked as selected: `FabricOverlay` decides, from the mode and `_readOnly`. */
function isMarkable(object: FabricObject): boolean {
  return object.selectable && object.visible;
}

/** Whether the user is dragging an object, a handle or a selection box. */
function isGestureUnderWay(canvas: Canvas): boolean {
  const { _groupSelector } = canvas as unknown as { readonly _groupSelector: object | null };
  return Boolean(canvas._currentTransform) || Boolean(_groupSelector);
}

interface SelectionClearedEvent {
  readonly deselected: FabricObject[];
  readonly e?: Event;
}

/**
 * Selects, moves, resizes and rotates annotations, one at a time or several
 * together.
 *
 * Group selection — a drag-box from empty canvas, or Shift+click — is this
 * tool's alone: it turns the canvas's `selection` flag on while active and off
 * when deactivated, so a drag with a drawing tool never selects the shapes it
 * crosses. Every multi-selection Fabric makes is passed through
 * {@link configureGroupSelection}, so it can be moved, rotated and scaled
 * uniformly but never stretched or skewed.
 *
 * An object locked against moving (a mask: painting is the only way to change
 * one) never joins a multi-selection. Fabric checks only the transform
 * target's locks, and a multi-selection's target is the group, so a locked
 * member moved, scaled and rotated with it while its annotation stayed where
 * it was. It is dropped from the selection as the selection forms; selected
 * on its own, it can still be deleted.
 *
 * With `ToolCallbacks.getSelectedAnnotationId`, the canvas follows the state. The
 * object Fabric has selected is the annotation selected there, or none if that is
 * not on this canvas or is read-only; see `reconcile`. The user selecting, or
 * ending a selection of theirs, is all that goes the other way. A multi-selection
 * is the one thing only Fabric holds: the state names no annotation then, and a
 * multi-selection is left alone for as long as it does.
 *
 * A press on empty canvas ends a selection the user made or has since taken hold
 * of on this canvas, marked there or not. One the host made, or a stroke of the
 * brush left, outlives it: at a context's limit, the brush can be used only while
 * its mask is selected.
 */
export class SelectTool extends BaseTool {
  readonly type = 'select' as const;

  private readonly editor: PolyVertexEditor;
  private stopKeeping: (() => void) | undefined;
  /** The state changed during a gesture; the canvas follows once it has ended. */
  private mustReconcile = false;
  /** The multi-selection a rebuild took apart, by annotation id, until it is put back. */
  private groupToRestore: readonly (string | FabricObject)[] | undefined;
  /** The annotation the user selected, or pressed on, while the state has named it. */
  private touchedId: string | null = null;
  /** What the state named when the canvas last followed it. */
  private shownId: string | null = null;

  private readonly handleSelectionChanged = () => this.onSelectionChanged();
  private readonly handleSelectionCleared = (e: SelectionClearedEvent) =>
    this.onSelectionCleared(e);
  private readonly handleMouseDown = (e: TPointerEventInfo) => this.onMouseDown(e);
  private readonly handleMouseUp = () => this.onMouseUp();
  private readonly handleObjectAdded = () => this.onObjectAdded();

  constructor(
    config: VertexEditConfig = {
      longPressMs: DEFAULT_VERTEX_EDIT_LONG_PRESS_MS,
      moveTolerancePx: DEFAULT_VERTEX_EDIT_MOVE_TOLERANCE_PX,
    },
  ) {
    super();
    this.editor = new PolyVertexEditor(config);
  }

  activate(
    overlay: ToolOverlay,
    imageId: ImageId,
    callbacks: ToolCallbacks,
    shortcuts: KeyboardShortcutMap,
  ): void {
    super.activate(overlay, imageId, callbacks, shortcuts);
    if (!this.overlay) return;

    this.overlay.canvas.selection = true;
    this.overlay.canvas.on('selection:created', this.handleSelectionChanged);
    this.overlay.canvas.on('selection:updated', this.handleSelectionChanged);
    this.overlay.canvas.on('selection:cleared', this.handleSelectionCleared);
    this.editor.activate(this.overlay);
    if (!callbacks.getSelectedAnnotationId) return;
    this.overlay.canvas.on('mouse:down', this.handleMouseDown);
    this.overlay.canvas.on('mouse:up', this.handleMouseUp);
    this.overlay.canvas.on('object:added', this.handleObjectAdded);
    this.stopKeeping = keepSelection(this.overlay.canvas, {
      reconcile: () => this.reconcile(),
      removeForRebuild: (objects) => this.removeForRebuild(objects),
      finishRebuild: () => this.finishRebuild(),
      selectAfterRebuild: (ids) => {
        this.groupToRestore = ids;
      },
    });
    this.adoptActiveObject();
    this.reconcile();
    // Deleted while the tool was off, or on another image.
    this.clearIfGone();
  }

  deactivate(): void {
    this.stopKeeping?.();
    this.stopKeeping = undefined;
    this.mustReconcile = false;
    this.groupToRestore = undefined;
    this.touchedId = null;
    this.shownId = null;
    this.editor.deactivate();
    if (this.overlay) {
      this.overlay.canvas.off('selection:created', this.handleSelectionChanged);
      this.overlay.canvas.off('selection:updated', this.handleSelectionChanged);
      this.overlay.canvas.off('selection:cleared', this.handleSelectionCleared);
      this.overlay.canvas.off('mouse:down', this.handleMouseDown);
      this.overlay.canvas.off('mouse:up', this.handleMouseUp);
      this.overlay.canvas.off('object:added', this.handleObjectAdded);

      this.overlay.canvas.discardActiveObject();
      this.overlay.canvas.selection = false;
      this.overlay.canvas.requestRenderAll();
    }
    super.deactivate();
  }

  onKeyDown(event: KeyboardEvent): boolean {
    if (this.editor.onKeyDown(event)) return true;
    // The base tool deletes what is active on the canvas. If that is not what the
    // state names, as during a gesture, the key goes on to the host's handling,
    // which deletes by the state.
    return this.isActiveObjectSelected() && super.onKeyDown(event);
  }

  onPointerDown(_event: PointerEvent, _imagePoint: Point): void {}
  onPointerMove(_event: PointerEvent, _imagePoint: Point): void {}
  onPointerUp(_event: PointerEvent, _imagePoint: Point): void {}

  /**
   * Lets go of the canvas's selection. Not of the state's: this runs when the
   * tool is retired, as the annotator unmounts, and not because the user asks.
   */
  cancel(): void {
    const canvas = this.overlay?.canvas;
    if (!canvas) return;
    changeSelectionQuietly(canvas, () => canvas.discardActiveObject());
    canvas.requestRenderAll();
  }

  // ── The state → the canvas ────────────────────────────────────────────────

  /**
   * Makes the object of the annotation selected in the state the selected one, if
   * it is on this canvas and may be edited; otherwise selects nothing. A
   * multi-selection stays while the state names no annotation.
   *
   * Not during a gesture, which has hold of the object it began on: Fabric would
   * end it there. It is made up for when the pointer is released.
   */
  private reconcile(): void {
    const canvas = this.overlay?.canvas;
    const getSelectedId = this.callbacks?.getSelectedAnnotationId;
    if (!canvas || !this.callbacks || !getSelectedId) return;
    const id = getSelectedId();
    // The state has moved on by itself: this is not the user's selection.
    if (id !== this.touchedId) this.touchedId = null;
    if (id !== null && this.imageId && this.callbacks.getAnnotation(id, this.imageId)) {
      noteSelectedIsHere(canvas, id);
    }
    this.mustReconcile = isGestureUnderWay(canvas);
    if (this.mustReconcile) return;

    const isNewId = id !== this.shownId;
    this.shownId = id;
    const active = canvas.getActiveObject();
    if (id === null && active && isGroupSelection(active)) {
      // One a rebuild could not take apart, as it was being dragged.
      const objects = canvas.getObjects();
      const isTornApart = active.getObjects().some((o) => !objects.includes(o));
      if (isTornApart) {
        this.takeGroupApart(canvas, active);
        this.restoreGroup();
      }
      return;
    }
    if (id !== null) this.groupToRestore = undefined;
    const wanted =
      id === null ? undefined : canvas.getObjects().find((o) => o.id === id && isMarkable(o));
    if (wanted === active) return;
    // An object of the host's own, which only a new selection takes the place of.
    if (active && active.id === undefined && !(wanted && isNewId)) return;
    changeSelectionQuietly(canvas, () => {
      if (wanted) canvas.setActiveObject(wanted);
      else canvas.discardActiveObject();
    });
    this.editor.onActiveObjectChanged();
    canvas.requestRenderAll();
  }

  /**
   * Fabric deselects an object that is removed. Neither that nor the end of a
   * multi-selection whose members go is reported. But if the annotation the state
   * names is gone from the state too, marked here or not, it is selected no more.
   * See `isSelectedGone`.
   */
  private removeForRebuild(objects: readonly FabricObject[]): void {
    const canvas = this.overlay?.canvas;
    if (!canvas) return;
    const active = canvas.getActiveObject();
    changeSelectionQuietly(canvas, () => {
      // One being dragged is committed on release, from the objects it has now.
      if (active && isGroupSelection(active) && !isGestureUnderWay(canvas)) {
        this.takeGroupApart(canvas, active);
      }
      if (objects.length > 0) canvas.remove(...objects);
    });
    this.clearIfGone();
  }

  private clearIfGone(): void {
    const canvas = this.overlay?.canvas;
    const id = this.callbacks?.getSelectedAnnotationId?.() ?? null;
    if (canvas && id !== null && isSelectedGone(canvas, id)) {
      this.callbacks?.setSelectedAnnotation(null);
    }
  }

  private finishRebuild(): void {
    this.restoreGroup();
    this.reconcile();
  }

  /**
   * A multi-selection can be made again as soon as all of it is back. The end of
   * the rebuild is for one some of which is gone, and is not announced by a host
   * that puts the objects on the canvas itself.
   */
  private onObjectAdded(): void {
    if (!this.groupToRestore) return;
    const present = new Set(this.overlay?.canvas.getObjects().map((o) => o.id ?? o));
    if (this.groupToRestore.every((member) => present.has(member))) this.restoreGroup();
  }

  /** Ends a multi-selection, for {@link restoreGroup} to make again of the new objects. */
  private takeGroupApart(canvas: Canvas, group: ActiveSelection): void {
    this.groupToRestore = group.getObjects().map((o) => o.id ?? o);
    changeSelectionQuietly(canvas, () => canvas.discardActiveObject());
  }

  /**
   * Selects again those of a multi-selection that are still here and may be
   * edited. If that is one annotation, the others having been deleted, it is what
   * the user has selected now, and the state names it.
   */
  private restoreGroup(): void {
    const canvas = this.overlay?.canvas;
    const group = this.groupToRestore;
    this.groupToRestore = undefined;
    if (!canvas || !group || this.callbacks?.getSelectedAnnotationId?.() !== null) return;
    if (canvas.getActiveObject() || isGestureUnderWay(canvas)) return;
    const members = canvas.getObjects().filter((o) => group.includes(o.id ?? o) && isMarkable(o));
    const only = members.length === 1 ? members[0] : undefined;
    if (only) {
      this.select(only);
    } else if (members.length > 1) {
      const selection = new ActiveSelection(members, { canvas });
      configureGroupSelection(selection);
      changeSelectionQuietly(canvas, () => canvas.setActiveObject(selection));
    }
  }

  /** Whether what is active on the canvas, if anything, is what the state has selected. */
  private isActiveObjectSelected(): boolean {
    const active = this.overlay?.canvas.getActiveObject();
    const getSelectedId = this.callbacks?.getSelectedAnnotationId;
    if (!active || !getSelectedId) return true;
    const id = getSelectedId();
    return isGroupSelection(active) ? id === null : active.id === id;
  }

  // ── The user → the state ──────────────────────────────────────────────────

  /** Makes `object` what the user has selected: on the canvas, and in the state. */
  private select(object: FabricObject): void {
    const canvas = this.overlay?.canvas;
    if (!canvas) return;
    changeSelectionQuietly(canvas, () => canvas.setActiveObject(object));
    this.report(object);
  }

  /** Tells the state that the user has selected `object`. An object of the host's own is not an annotation. */
  private report(object: FabricObject): void {
    const id = object.id as AnnotationId | undefined;
    if (!id) return;
    this.touchedId = id;
    // The canvas shows it already, even if the binding says so only later.
    this.shownId = id;
    this.callbacks?.setSelectedAnnotation(id);
  }

  /**
   * With a drawing tool, Fabric selects a shape the user presses on and shows its
   * handles, and the state hears nothing. It is selected once this tool is chosen.
   * If it is what the state names already, the user has taken hold of it.
   */
  private adoptActiveObject(): void {
    const active = this.overlay?.canvas.getActiveObject();
    if (!active || isGroupSelection(active) || !isMarkable(active)) return;
    const id = this.callbacks?.getSelectedAnnotationId?.() ?? null;
    if (id === null) this.report(active);
    else if (active.id === id) this.touchedId = id;
  }

  /** Whether the user has selected what the state names, or taken hold of it since. */
  private isUsersSelection(): boolean {
    const id = this.callbacks?.getSelectedAnnotationId?.() ?? null;
    return id === null || id === this.touchedId;
  }

  /**
   * A press on an annotation makes its selection the user's; one on empty canvas
   * ends a selection that is, also one the canvas does not mark, which Fabric has
   * nothing to say about. A read-only annotation is not a target, so pressing on
   * one counts as empty canvas, as it does for Fabric.
   */
  private onMouseDown({ e, target }: TPointerEventInfo): void {
    if ('button' in e && e.button > 0) return;
    this.groupToRestore = undefined;
    const id = this.callbacks?.getSelectedAnnotationId?.() ?? null;
    if (id === null) return;
    if (target?.id === id) {
      this.touchedId = id;
    } else if (!target && this.isUsersSelection()) {
      this.callbacks?.setSelectedAnnotation(null);
    } else {
      // Fabric has deselected it, also for an object of the host's own that cannot
      // be selected. It is marked again on release, unless another is active.
      this.reconcile();
    }
  }

  private onMouseUp(): void {
    // Fabric lets go of the gesture only after this event.
    if (this.mustReconcile) queueMicrotask(() => this.reconcile());
  }

  /** Whether Fabric reports a change osdlabel is making, not one the user made. */
  private isOwnChange(): boolean {
    const canvas = this.overlay?.canvas;
    return (
      canvas !== undefined &&
      this.callbacks?.getSelectedAnnotationId !== undefined &&
      isSelectionQuiet(canvas)
    );
  }

  /**
   * Nothing of the select tool's own to undo: `FabricOverlay` has already put
   * back the object the press was moving, and an object the press selected
   * stays selected. Not {@link cancel}, which discards the selection. The
   * vertex editor still holds the press, in a long-press timer or handles
   * built for points the overlay has just restored.
   */
  onPointerCancel(_event: PointerEvent, _pressSeq: number): void {
    this.editor.onPointerCancel();
  }

  /**
   * On `selection:created` and `selection:updated`. Read from the canvas, not
   * the event: `selection:updated` lists only what was just added, so a
   * Shift+click that made a pair would otherwise name the second shape as the
   * selected annotation. Several selected annotations name none.
   */
  private onSelectionChanged() {
    const canvas = this.overlay?.canvas;
    if (!this.callbacks || !canvas || this.isOwnChange()) return;
    const formed = canvas.getActiveObject();
    if (formed && isGroupSelection(formed)) {
      const locked = formed.getObjects().filter(isTransformLocked);
      if (locked.length > 0) {
        // Before any transform: the selection has only just formed, so taking
        // a member out leaves it where it is. Re-selecting may fire
        // `selection:updated` again, which finds nothing locked.
        formed.remove(...locked);
        const rest = formed.getObjects();
        if (rest.length === 0) canvas.discardActiveObject();
        else if (rest.length === 1) canvas.setActiveObject(rest[0]!);
        canvas.requestRenderAll();
      }
    }
    const active = canvas.getActiveObject();
    if (active && isGroupSelection(active)) configureGroupSelection(active);
    const selected = canvas.getActiveObjects();
    const only = selected.length === 1 ? selected[0] : undefined;
    if (only) {
      this.report(only);
    } else {
      this.callbacks.setSelectedAnnotation(null);
    }
  }

  private onSelectionCleared({ e }: SelectionClearedEvent) {
    if (!this.callbacks || this.isOwnChange()) return;
    // By a press on empty canvas, or on what cannot be selected: `onMouseDown` puts it back.
    if (e && this.callbacks.getSelectedAnnotationId && !this.isUsersSelection()) return;
    this.callbacks.setSelectedAnnotation(null);
  }
}
