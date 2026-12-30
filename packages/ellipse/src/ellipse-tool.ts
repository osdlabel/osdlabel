import { Ellipse } from 'fabric';
import type { Point, ToolType } from '@osdlabel/annotation';
import {
  ShapeTool,
  applyShapeControls,
  type FabricShapeOptions,
} from '@osdlabel/fabric-annotations';

/**
 * Draws an ellipse inscribed in the box dragged from corner to corner, as the
 * rectangle tool draws its box. With Shift held, it is a circle in the largest
 * square that fits the drag, from the corner the drag began at.
 */
export class EllipseTool extends ShapeTool<Ellipse> {
  readonly type: ToolType = 'ellipse';
  private isCircle = false;

  // `updatePreview` is not given the event, so the modifier is read here.
  override onPointerMove(event: PointerEvent, imagePoint: Point): void {
    this.isCircle = event.shiftKey;
    super.onPointerMove(event, imagePoint);
  }

  protected createPreview(imagePoint: Point, options: FabricShapeOptions): Ellipse {
    const ellipse = new Ellipse({
      ...options,
      left: imagePoint.x,
      top: imagePoint.y,
      rx: 0,
      ry: 0,
      originX: 'center',
      originY: 'center',
      selectable: false,
      evented: false,
    });
    // A rectangle's handles suit it: every one scales, none skews.
    applyShapeControls(ellipse, 'rectangle');
    return ellipse;
  }

  protected updatePreview(imagePoint: Point, startPoint: Point): void {
    let dx = imagePoint.x - startPoint.x;
    let dy = imagePoint.y - startPoint.y;
    if (this.isCircle) {
      const side = Math.min(Math.abs(dx), Math.abs(dy));
      dx = Math.sign(dx) * side;
      dy = Math.sign(dy) * side;
    }
    this.preview?.set({
      rx: Math.abs(dx) / 2,
      ry: Math.abs(dy) / 2,
      left: startPoint.x + dx / 2,
      top: startPoint.y + dy / 2,
    });
  }

  /** The shorter axis on screen. */
  protected override previewScreenSize({ left: x, top: y, rx, ry }: Ellipse): number {
    return Math.min(
      this.screenDistance({ x: x - rx, y }, { x: x + rx, y }),
      this.screenDistance({ x, y: y - ry }, { x, y: y + ry }),
    );
  }
}
