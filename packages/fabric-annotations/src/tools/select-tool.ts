import { ActiveSelection, type Canvas, type FabricObject, type TPointerEventInfo } from 'fabric';
import { BaseTool, type ToolCallbacks } from './base-tool.js';
import type { AnnotationId, Point } from '@osdlabel/annotation';
import type { ImageId } from '@osdlabel/viewer-api';
import type { KeyboardShortcutMap } from '@osdlabel/viewer-api';
import type { ToolOverlay } from '../types.js';
import { changeSelectionQuietly, isSelectionQuiet, keepSelection } from '../canvas-selection.js';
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
 * not on this canvas or is read-only; see `reconcile`. The user
 * selecting, or pressing on empty canvas, is all that goes the other way. A
 * multi-selection is the one thing only Fabric holds: the state names no
 * annotation then, and a multi-selection is left alone for as long as it does.
 */
export class SelectTool extends BaseTool {
  readonly type = 'select' as const;

  private readonly editor: PolyVertexEditor;
  private stopKeeping: (() => void) | undefined;
  /** The state changed during a gesture; the canvas follows once it has ended. */
  private mustReconcile = false;
  /** The multi-selection a rebuild took apart, by annotation id, until it is put back. */
  private groupToRestore: readonly string[] | undefined;

  private readonly handleSelectionChanged = () => this.onSelectionChanged();
  private readonly handleSelectionCleared = (e: SelectionClearedEvent) =>
    this.onSelectionCleared(e);
  private readonly handleMouseDown = (e: TPointerEventInfo) => this.onMouseDown(e);
  private readonly handleMouseUp = () => this.onMouseUp();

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
    this.stopKeeping = keepSelection(this.overlay.canvas, {
      reconcile: () => this.reconcile(),
      removeForRebuild: (objects, isInState) => this.removeForRebuild(objects, isInState),
      finishRebuild: () => this.finishRebuild(),
    });
    this.reconcile();
  }

  deactivate(): void {
    this.stopKeeping?.();
    this.stopKeeping = undefined;
    this.mustReconcile = false;
    this.groupToRestore = undefined;
    this.editor.deactivate();
    if (this.overlay) {
      this.overlay.canvas.off('selection:created', this.handleSelectionChanged);
      this.overlay.canvas.off('selection:updated', this.handleSelectionChanged);
      this.overlay.canvas.off('selection:cleared', this.handleSelectionCleared);
      this.overlay.canvas.off('mouse:down', this.handleMouseDown);
      this.overlay.canvas.off('mouse:up', this.handleMouseUp);

      this.overlay.canvas.discardActiveObject();
      this.overlay.canvas.selection = false;
      this.overlay.canvas.requestRenderAll();
    }
    super.deactivate();
  }

  onKeyDown(event: KeyboardEvent): boolean {
    if (this.editor.onKeyDown(event)) return true;
    return super.onKeyDown(event);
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
    if (!canvas || !getSelectedId) return;
    this.mustReconcile = isGestureUnderWay(canvas);
    if (this.mustReconcile) return;

    const id = getSelectedId();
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
    changeSelectionQuietly(canvas, () => {
      if (wanted) canvas.setActiveObject(wanted);
      else canvas.discardActiveObject();
    });
    this.editor.onActiveObjectChanged();
    canvas.requestRenderAll();
  }

  /**
   * Fabric deselects an object that is removed. Neither that nor the end of a
   * multi-selection whose members go is reported. An annotation that is gone from
   * the state too can no longer be selected there, unless the state has already
   * moved on to another.
   */
  private removeForRebuild(
    objects: readonly FabricObject[],
    isInState: (id: string) => boolean,
  ): void {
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
    const id = active?.id;
    if (id !== undefined && !isInState(id) && this.callbacks?.getSelectedAnnotationId?.() === id) {
      this.callbacks.setSelectedAnnotation(null);
    }
  }

  private finishRebuild(): void {
    this.restoreGroup();
    this.reconcile();
  }

  /** Ends a multi-selection, for {@link restoreGroup} to make again of the new objects. */
  private takeGroupApart(canvas: Canvas, group: ActiveSelection): void {
    this.groupToRestore = group.getObjects().flatMap((o) => o.id ?? []);
    changeSelectionQuietly(canvas, () => canvas.discardActiveObject());
  }

  /** Selects again those of a multi-selection that are still here and may be edited. */
  private restoreGroup(): void {
    const canvas = this.overlay?.canvas;
    const ids = this.groupToRestore;
    this.groupToRestore = undefined;
    if (!canvas || !ids || this.callbacks?.getSelectedAnnotationId?.() !== null) return;
    if (canvas.getActiveObject() || isGestureUnderWay(canvas)) return;
    const members = canvas
      .getObjects()
      .filter((o) => o.id !== undefined && ids.includes(o.id) && isMarkable(o));
    // One alone would have to be named in the state, which is for the user to do.
    if (members.length < 2) return;
    const selection = new ActiveSelection(members, { canvas });
    configureGroupSelection(selection);
    changeSelectionQuietly(canvas, () => canvas.setActiveObject(selection));
  }

  /**
   * What the state has selected, even if the canvas has not caught up: during a
   * gesture the two may differ. Then nothing here is deleted, and the key goes on
   * to the host's own handling, which deletes by the state.
   */
  protected override getObjectsToDelete(canvas: Canvas): FabricObject[] {
    const objects = super.getObjectsToDelete(canvas);
    const getSelectedId = this.callbacks?.getSelectedAnnotationId;
    if (!getSelectedId) return objects;
    const id = getSelectedId();
    const active = canvas.getActiveObject();
    if (active && isGroupSelection(active)) return id === null ? objects : [];
    return objects.filter((object) => object.id === id);
  }

  // ── The user → the state ──────────────────────────────────────────────────

  /**
   * A press on empty canvas ends the selection, also one the canvas does not
   * mark, which Fabric has nothing to say about. A read-only annotation is not a
   * target, so pressing on one counts as empty canvas, as it does for Fabric.
   */
  private onMouseDown({ e, target }: TPointerEventInfo): void {
    this.groupToRestore = undefined;
    if (target || ('button' in e && e.button > 0)) return;
    if (this.callbacks?.getSelectedAnnotationId?.() !== null) {
      this.callbacks?.setSelectedAnnotation(null);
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
      const annotationId = only.id as AnnotationId | undefined;
      if (annotationId) {
        this.callbacks.setSelectedAnnotation(annotationId);
      }
    } else {
      this.callbacks.setSelectedAnnotation(null);
    }
  }

  private onSelectionCleared(_e: SelectionClearedEvent) {
    if (!this.callbacks || this.isOwnChange()) return;
    this.callbacks.setSelectedAnnotation(null);
  }
}
