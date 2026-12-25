import type { Canvas, FabricObject, TCornerPoint, TMat2D } from 'fabric';

/**
 * How far from a quarter turn, as a slope, a viewport transform may be and
 * still count as one. Floating-point error in the matrix is many orders of
 * magnitude smaller. The slope also bounds the error in Fabric's viewport box
 * (`vptCoords`), which is exact only at a quarter turn: a slope of 1e-4 moves
 * its corners by at most 1 px on a canvas 10,000 px across, which
 * {@link SLACK_PX} covers.
 */
const QUARTER_TURN_TOLERANCE = 1e-4;

/**
 * Screen pixels an object must be clear of the canvas before it is skipped.
 * Covers the tolerance above and the antialiased fringe of an edge.
 */
const SLACK_PX = 2;

/**
 * Whether a viewport transform turns the image by a multiple of 90°, mirrored
 * or not. Read from the matrix, not from the cell's stored rotation: a host can
 * rotate the OSD viewer directly, and OSD passes through free angles while a
 * rotation animates.
 */
export function isQuarterTurn([a, b, c, d]: Readonly<TMat2D>): boolean {
  const negligible = (small: number, large: number): boolean =>
    Math.abs(small) <= Math.abs(large) * QUARTER_TURN_TOLERANCE;
  const upright = a !== 0 && d !== 0 && negligible(b, a) && negligible(c, d);
  const sideways = b !== 0 && c !== 0 && negligible(a, b) && negligible(d, c);
  return upright || sideways;
}

/**
 * Whether nothing `obj` paints can reach `viewport` (both in image space), with
 * `margin` image pixels to spare. Errs towards false.
 *
 * Not Fabric's `isOnScreen`, for two reasons. It reads corners that are only as
 * fresh as the last `setCoords()`. And it allows half a stroke around the
 * object, while a mitred corner reaches up to `strokeMiterLimit` times that,
 * so the tip of a sharp polygon would vanish at the edge. This reads the
 * object's current matrix and counts the whole mitre.
 */
export function isOutsideViewport(
  obj: FabricObject,
  viewport: Pick<TCornerPoint, 'tl' | 'br'>,
  margin: number,
): boolean {
  const { left, top } = obj;
  const { tl, br } = viewport;
  // Its position is in view, so it is kept, right or not. This spares most
  // objects in view the matrix, which costs more than the rest of the test.
  if (left >= tl.x && left <= br.x && top >= tl.y && top <= br.y) return false;

  const [a, b, c, d, x, y] = obj.calcOwnMatrix();
  // √2 is the corner of a square: a right-angled mitre, or a square line cap.
  const mitre = obj.strokeLineJoin === 'miter' ? obj.strokeMiterLimit : 0;
  const pen = (obj.strokeWidth / 2) * Math.max(Math.SQRT2, mitre);
  // `strokeUniform` undoes the object's own scale before stroking, not its skew.
  const penX = obj.strokeUniform ? pen / Math.abs(obj.scaleX) : pen;
  const penY = obj.strokeUniform ? pen / Math.abs(obj.scaleY) : pen;
  // The half-size of the transformed box, plus that of the transformed pen (an
  // ellipse).
  const halfWidth = (Math.abs(a) * obj.width + Math.abs(c) * obj.height) / 2;
  const halfHeight = (Math.abs(b) * obj.width + Math.abs(d) * obj.height) / 2;
  const reachX = halfWidth + Math.hypot(a * penX, c * penY) + margin;
  const reachY = halfHeight + Math.hypot(b * penX, d * penY) + margin;
  return x + reachX < tl.x || x - reachX > br.x || y + reachY < tl.y || y - reachY > br.y;
}

/**
 * Whether `obj` may be skipped at all when it is out of view. Only annotation
 * objects, the ones that can number in the thousands: vertex markers, the
 * brush's ring, decoration lines and whatever a host adds are always drawn. So
 * is the preview of a path, which has no id either, and must be: its points are
 * replaced without `setDimensions()`, so its width and height are not its own.
 * The preview of a shape has an id, and a current matrix.
 *
 * The active object is drawn whatever its position, since Fabric may paint it
 * stretched mid-scale, and so are the members of a multi-selection, whose
 * coordinates are relative to it. A shadow or a background reaches further than
 * {@link isOutsideViewport} counts.
 */
function isCullable(obj: FabricObject, active: FabricObject | undefined): boolean {
  return (
    obj.id !== undefined && obj !== active && !obj.group && !obj.shadow && !obj.backgroundColor
  );
}

/**
 * Make `canvas` skip annotations that are out of view while its viewport
 * transform is a quarter turn. At any other angle everything is drawn.
 *
 * Decided on each render, from the transform being rendered with, so there is
 * no state to go stale however the transform was set. The canvas must have
 * Fabric's own `skipOffscreen` off; see {@link isOutsideViewport} for why.
 */
export function enableOffscreenCulling(canvas: Canvas): void {
  const renderObjects = canvas._renderObjects.bind(canvas);
  canvas._renderObjects = (ctx, objects) => {
    if (!isQuarterTurn(canvas.viewportTransform)) {
      renderObjects(ctx, objects);
      return;
    }
    // `renderCanvas` has just computed the box for this transform.
    const viewport = canvas.vptCoords;
    const margin = SLACK_PX / canvas.getZoom();
    const active = canvas.getActiveObject();
    renderObjects(
      ctx,
      objects.filter(
        (obj) => !isCullable(obj, active) || !isOutsideViewport(obj, viewport, margin),
      ),
    );
  };
}
