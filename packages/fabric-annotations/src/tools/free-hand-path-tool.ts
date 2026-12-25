import { Polyline, Polygon } from 'fabric';
import { BaseTool } from './base-tool.js';
import {
  type ToolType,
  type Point,
  type AnnotationStyle,
  createAnnotationId,
  generateId,
} from '@osdlabel/annotation';
import type { ImageId, KeyboardShortcutMap } from '@osdlabel/viewer-api';
import { getFabricOptions } from '../fabric-utils.js';
import { openPathOptions } from '../vector-object-caching.js';
import { getPreviewOptions } from '../preview-style.js';
import { MIN_SHAPE_SCREEN_PX } from './shape-tool.js';
import type { ToolOverlay } from '../types.js';
import type { ToolCallbacks } from './base-tool.js';
import {
  PolyVertexEditor,
  DEFAULT_VERTEX_EDIT_LONG_PRESS_MS,
  DEFAULT_VERTEX_EDIT_MOVE_TOLERANCE_PX,
  type VertexEditConfig,
} from '../poly-vertex-editor.js';

/** Default minimum distance in screen pixels between consecutive sampled points */
const DEFAULT_MIN_SAMPLE_DISTANCE_SCREEN_PX = 3;

export class FreeHandPathTool extends BaseTool {
  readonly type: ToolType = 'freeHandPath';
  private preview: Polyline | null = null;
  private vertices: Point[] = [];
  /** Style resolved when drawing started; drives the preview only. */
  private style: AnnotationStyle | null = null;
  private isDrawing = false;
  private shiftHeld = false;
  private readonly minSampleDistancePx: number;
  private readonly editor: PolyVertexEditor;

  constructor(
    options?: { minSampleDistancePx?: number },
    config: VertexEditConfig = {
      longPressMs: DEFAULT_VERTEX_EDIT_LONG_PRESS_MS,
      moveTolerancePx: DEFAULT_VERTEX_EDIT_MOVE_TOLERANCE_PX,
    },
  ) {
    super();
    this.minSampleDistancePx =
      options?.minSampleDistancePx ?? DEFAULT_MIN_SAMPLE_DISTANCE_SCREEN_PX;
    this.editor = new PolyVertexEditor({ ...config, isDrawing: () => this.isDrawing });
  }

  activate(
    overlay: ToolOverlay,
    imageId: ImageId,
    callbacks: ToolCallbacks,
    shortcuts: KeyboardShortcutMap,
  ): void {
    super.activate(overlay, imageId, callbacks, shortcuts);
    if (this.overlay) this.editor.activate(this.overlay);
  }

  deactivate(): void {
    this.editor.deactivate();
    super.deactivate();
  }

  onPointerDown(event: PointerEvent, imagePoint: Point): void {
    if (!this.overlay) return;

    this.isDrawing = true;
    this.shiftHeld = event.shiftKey;
    this.vertices = [{ x: imagePoint.x, y: imagePoint.y }];

    // Draw the preview in the style the finished annotation will have, so the
    // stroke stays visible while it is being drawn (see issue #156).
    this.style = this.resolveStyle();
    this.preview = new Polyline(
      [{ x: imagePoint.x, y: imagePoint.y }],
      getPreviewOptions(this.style, this.overlay.canvas.getZoom()),
    );
    this.preview._readOnly = true;
    this.overlay.canvas.add(this.preview);
    this.overlay.canvas.requestRenderAll();
  }

  onPointerMove(event: PointerEvent, imagePoint: Point): void {
    if (!this.overlay || !this.isDrawing || !this.preview) return;

    // Track shift state continuously
    this.shiftHeld = event.shiftKey;

    // Minimum distance check in screen pixels
    const lastVertex = this.vertices[this.vertices.length - 1]!;
    const lastScreen = this.overlay.imageToScreen(lastVertex);
    const currentScreen = this.overlay.imageToScreen(imagePoint);
    const dx = currentScreen.x - lastScreen.x;
    const dy = currentScreen.y - lastScreen.y;
    const dist = Math.sqrt(dx * dx + dy * dy);

    if (dist >= this.minSampleDistancePx) {
      this.vertices.push({ x: imagePoint.x, y: imagePoint.y });
    }

    this.preview.set({
      points: [
        ...this.vertices.map((p) => ({ x: p.x, y: p.y })),
        { x: imagePoint.x, y: imagePoint.y },
      ],
      dirty: true,
    });
    this.overlay.canvas.requestRenderAll();
  }

  onPointerUp(_event: PointerEvent, _imagePoint: Point): void {
    if (!this.isDrawing) return;

    // Default is closed; shift held means open
    const closed = !this.shiftHeld;
    const minPoints = closed ? 3 : 2;

    if (this.vertices.length < minPoints) {
      this.cancel();
      return;
    }

    // Too small to see: discard it rather than store an invisible annotation
    // that still counts toward maxCount. At the default sampling distance a
    // stroke that stays in a 3 px spot has too few vertices to get here, but
    // a finer `minSampleDistancePx`, or a zoom out mid-stroke, gives it more.
    if (this.isSmallerOnScreenThan(this.vertices, MIN_SHAPE_SCREEN_PX)) {
      this.cancel();
      return;
    }

    this.finish(closed);
  }

  /** Drops the stroke the cancelled press began, and the editor's hold on the press. */
  onPointerCancel(_event: PointerEvent, _pressSeq: number): void {
    this.editor.onPointerCancel();
    this.cancel();
  }

  onKeyDown(event: KeyboardEvent): boolean {
    if (this.editor.onKeyDown(event)) return true;
    if (this.isDrawing && event.key === this.shortcuts?.cancel) {
      this.cancel();
      return true;
    }
    return super.onKeyDown(event);
  }

  private finish(closed: boolean) {
    if (!this.overlay || !this.imageId || !this.callbacks) {
      this.cancel();
      return;
    }

    const activeContextId = this.callbacks.getActiveContextId();
    if (!activeContextId) {
      this.cancel();
      return;
    }

    if (!this.callbacks.canAddAnnotation(this.type)) {
      this.cancel();
      return;
    }

    // Re-resolved rather than reusing the style cached for the preview: the
    // active context can change mid-draw, and `finish()` reads the context id
    // live, so the committed annotation must be styled by the same context that
    // ends up owning it.
    const style = this.resolveStyle();
    const id = createAnnotationId(generateId());
    const options = getFabricOptions(style, id);
    const pts = this.vertices.map((p) => ({ x: p.x, y: p.y }));

    // Remove preview
    if (this.preview) {
      this.overlay.canvas.remove(this.preview);
    }

    // Create final object
    let finalObj: Polyline;
    if (closed) {
      finalObj = new Polygon(pts, {
        ...options,
        selectable: true,
        evented: true,
      });
    } else {
      finalObj = new Polyline(pts, {
        ...openPathOptions(options),
        selectable: true,
        evented: true,
      });
    }

    this.overlay.canvas.add(finalObj);
    this.overlay.canvas.requestRenderAll();

    this.callbacks.addAnnotation({
      fabricObject: finalObj,
      imageId: this.imageId,
      contextId: activeContextId,
      type: this.type,
    });

    this.preview = null;
    this.vertices = [];
    this.style = null;
    this.isDrawing = false;
  }

  cancel(): void {
    if (this.overlay && this.preview) {
      this.overlay.canvas.remove(this.preview);
      this.overlay.canvas.requestRenderAll();
    }
    this.preview = null;
    this.vertices = [];
    this.style = null;
    this.isDrawing = false;
  }
}
