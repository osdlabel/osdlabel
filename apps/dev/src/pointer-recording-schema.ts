import * as v from 'valibot';

/**
 * The file format of a pointer recording: the raw input one take delivered to
 * the page (pointer, touch, Safari gesture and wheel events, as the browser
 * dispatched them), the app state it started from, and what it produced.
 *
 * Written by the opt-in recorder (`pointer-recorder.ts`, `?record` in either
 * dev app) and read by the E2E replayer (`tests/e2e/helpers/pointer-replay.ts`),
 * which validates every file against {@link PointerRecordingSchema} before
 * replaying it. The types below are inferred from the schema, so the two
 * cannot drift.
 *
 * Compactness: an event carries only the fields that differ from the
 * browser's defaults for its kind (`pressure` 0, tilt 0, a 1x1 contact, and so
 * on), coordinates are rounded to 0.01 CSS px, and coalesced samples are
 * tuples. A minute of Apple Pencil input is in the order of a megabyte.
 *
 * Versioning: `version` is bumped on any change a reader of the previous
 * version would misread. Optional fields may be added without a bump.
 */
export const POINTER_RECORDING_FORMAT = 'osdlabel-pointer-recording';
export const POINTER_RECORDING_VERSION = 1;

const finite = v.pipe(v.number(), v.finite());
const PointSchema = v.object({ x: finite, y: finite });

/**
 * Where an event was dispatched. `viewer` targets are found again by their
 * child-index `path` from the cell's OpenSeadragon viewer element (the parent
 * of `.openseadragon-container`), which is the same in both bindings; `page`
 * targets lie outside the viewer and are found by test id, or else at the
 * event's position.
 */
export const RecordedTargetSchema = v.variant('kind', [
  v.object({ kind: v.literal('window') }),
  v.object({ kind: v.literal('document') }),
  v.object({
    kind: v.literal('viewer'),
    path: v.array(v.pipe(v.number(), v.integer(), v.minValue(0))),
    desc: v.string(),
  }),
  v.object({
    kind: v.literal('page'),
    desc: v.string(),
    testId: v.optional(v.string()),
  }),
]);

/** Event modifiers, as a bitmask: 1 Alt, 2 Ctrl, 4 Meta, 8 Shift. Absent: none. */
const Mods = v.optional(v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(15)));

/**
 * One coalesced sample of a `pointermove`: `[dt, x, y, pressure, tiltX, tiltY]`,
 * `dt` in ms relative to the event that carried it.
 */
const CoalescedSampleSchema = v.tuple([finite, finite, finite, finite, finite, finite]);

export const PointerTypes = [
  'pointerdown',
  'pointermove',
  'pointerup',
  'pointercancel',
  'pointerover',
  'pointerout',
  'pointerenter',
  'pointerleave',
  'gotpointercapture',
  'lostpointercapture',
] as const;
export const TouchTypes = ['touchstart', 'touchmove', 'touchend', 'touchcancel'] as const;
export const GestureTypes = ['gesturestart', 'gesturechange', 'gestureend'] as const;

const common = {
  /** ms since the take started. */
  t: finite,
  /** Index into {@link PointerRecording.targets}. */
  target: v.pipe(v.number(), v.integer(), v.minValue(0)),
  mods: Mods,
};

export const RecordedPointerEventSchema = v.object({
  ...common,
  type: v.picklist(PointerTypes),
  pointerId: v.pipe(v.number(), v.integer()),
  /** `mouse`, `pen`, `touch`, or whatever else the platform reported. */
  pointerType: v.string(),
  isPrimary: v.optional(v.boolean()),
  /** Absent: -1 (no button changed). */
  button: v.optional(v.pipe(v.number(), v.integer())),
  /** Absent: 0. */
  buttons: v.optional(v.pipe(v.number(), v.integer())),
  x: finite,
  y: finite,
  /** Contact geometry; absent: 1. */
  width: v.optional(finite),
  height: v.optional(finite),
  /** Absent: 0. */
  pressure: v.optional(finite),
  tangentialPressure: v.optional(finite),
  tiltX: v.optional(finite),
  tiltY: v.optional(finite),
  twist: v.optional(finite),
  /** Recorded only where the browser exposes them (Safari, recent Chromium). */
  altitudeAngle: v.optional(finite),
  azimuthAngle: v.optional(finite),
  /** `getCoalescedEvents()`, when it held more than the event itself. */
  coalesced: v.optional(v.array(CoalescedSampleSchema)),
  /** How many `getPredictedEvents()` the event carried, when any. */
  predicted: v.optional(v.pipe(v.number(), v.integer(), v.minValue(1))),
});

export const RecordedTouchSchema = v.object({
  id: v.pipe(v.number(), v.integer()),
  target: v.pipe(v.number(), v.integer(), v.minValue(0)),
  x: finite,
  y: finite,
  radiusX: v.optional(finite),
  radiusY: v.optional(finite),
  rotationAngle: v.optional(finite),
  force: v.optional(finite),
  /** Safari: `stylus` for the Pencil, `direct` for a finger. */
  touchType: v.optional(v.string()),
  altitudeAngle: v.optional(finite),
  azimuthAngle: v.optional(finite),
});

export const RecordedTouchEventSchema = v.object({
  ...common,
  type: v.picklist(TouchTypes),
  /** Every touch on the surface after this event (`TouchEvent.touches`). */
  touches: v.array(RecordedTouchSchema),
  /** The touches this event is about (`changedTouches`); those lifted are not in `touches`. */
  changed: v.array(RecordedTouchSchema),
});

/** Safari's non-standard `GestureEvent` (two-finger pinch and rotate). */
export const RecordedGestureEventSchema = v.object({
  ...common,
  type: v.picklist(GestureTypes),
  x: finite,
  y: finite,
  scale: finite,
  rotation: finite,
});

export const RecordedWheelEventSchema = v.object({
  ...common,
  type: v.literal('wheel'),
  x: finite,
  y: finite,
  deltaX: finite,
  deltaY: finite,
  deltaMode: v.pipe(v.number(), v.integer()),
});

export const RecordedEventSchema = v.union([
  RecordedPointerEventSchema,
  RecordedTouchEventSchema,
  RecordedGestureEventSchema,
  RecordedWheelEventSchema,
]);

/**
 * How the cell mapped image space to the page at one moment: the image point
 * at the cell's centre (`anchor`), and those 100 CSS px to its right
 * (`probeX`) and below it (`probeY`). The three give the whole affine map,
 * scale, rotation, flip and translation, without depending on the cell's
 * size, which is what lets a recording replay in a window of another size on
 * the same image pixels.
 */
export const ViewSnapshotSchema = v.object({
  /** OpenSeadragon's own view, for reference: zoom, centre, degrees, flip. */
  zoom: finite,
  center: PointSchema,
  rotation: finite,
  flipped: v.boolean(),
  containerSize: PointSchema,
  /** Image pixels per CSS pixel. */
  imagePerScreen: finite,
  anchor: v.object({ client: PointSchema, image: PointSchema }),
  probeX: v.object({ client: PointSchema, image: PointSchema }),
  probeY: v.object({ client: PointSchema, image: PointSchema }),
});

/** The app state a take starts from, and which the replayer restores. */
export const RecordedAppStateSchema = v.object({
  activeCellIndex: v.pipe(v.number(), v.integer(), v.minValue(0)),
  gridColumns: v.pipe(v.number(), v.integer(), v.minValue(1)),
  gridRows: v.pipe(v.number(), v.integer(), v.minValue(1)),
  activeImageId: v.nullable(v.string()),
  activeContextId: v.nullable(v.string()),
  activeContextLabel: v.nullable(v.string()),
  /** A tool type, `select`, or null for Navigate. */
  activeTool: v.nullable(v.string()),
  brushRadius: finite,
  brushErasing: v.boolean(),
  selectedAnnotationId: v.nullable(v.string()),
  cellTransform: v.object({ rotation: finite, flippedH: v.boolean(), flippedV: v.boolean() }),
});

export const PointerRecordingSchema = v.object({
  format: v.literal(POINTER_RECORDING_FORMAT),
  version: v.literal(POINTER_RECORDING_VERSION),
  /** The take's name, which is also its file name. */
  name: v.pipe(v.string(), v.minLength(1)),
  recordedAt: v.string(),
  /**
   * `device` for input a person made on real hardware; `synthetic` for input
   * a test drove (CDP touch, pen or mouse in headless Chromium).
   */
  source: v.picklist(['device', 'synthetic']),
  notes: v.optional(v.string()),
  environment: v.object({
    userAgent: v.string(),
    /** `<html data-framework>` of the app it was recorded in. */
    framework: v.string(),
    devicePixelRatio: finite,
    maxTouchPoints: v.pipe(v.number(), v.integer()),
    viewport: v.object({ width: finite, height: finite }),
    /** Pathname and query of the page, without `record`. */
    page: v.object({ path: v.string(), search: v.string() }),
  }),
  start: v.object({
    app: RecordedAppStateSchema,
    imageSize: v.nullable(v.object({ width: finite, height: finite })),
    /** The viewer's canvas element (`.openseadragon-canvas`) on the page. */
    cellRect: v.object({ left: finite, top: finite, width: finite, height: finite }),
    view: v.nullable(ViewSnapshotSchema),
    /** The document `serialize()` produced when the take started. */
    annotations: v.array(v.unknown()),
  }),
  targets: v.array(RecordedTargetSchema),
  events: v.array(RecordedEventSchema),
  /** What the take produced: the expected outcome of a replay. */
  expected: v.object({
    /** ms since the take started at which it was stopped. */
    t: finite,
    annotations: v.array(v.unknown()),
    view: v.nullable(ViewSnapshotSchema),
  }),
});

export type RecordedTarget = v.InferOutput<typeof RecordedTargetSchema>;
export type RecordedPointerEvent = v.InferOutput<typeof RecordedPointerEventSchema>;
export type RecordedTouch = v.InferOutput<typeof RecordedTouchSchema>;
export type RecordedTouchEvent = v.InferOutput<typeof RecordedTouchEventSchema>;
export type RecordedGestureEvent = v.InferOutput<typeof RecordedGestureEventSchema>;
export type RecordedWheelEvent = v.InferOutput<typeof RecordedWheelEventSchema>;
export type RecordedEvent = v.InferOutput<typeof RecordedEventSchema>;
export type ViewSnapshot = v.InferOutput<typeof ViewSnapshotSchema>;
export type RecordedAppState = v.InferOutput<typeof RecordedAppStateSchema>;
export type PointerRecording = v.InferOutput<typeof PointerRecordingSchema>;

/**
 * Parses a recording, throwing with every problem found when it is not one
 * this version can replay.
 */
export function parsePointerRecording(input: unknown): PointerRecording {
  const result = v.safeParse(PointerRecordingSchema, input);
  if (result.success) return result.output;
  const problems = result.issues.map((issue) => {
    const path = v.getDotPath(issue) ?? '(root)';
    return `${path}: ${issue.message}`;
  });
  throw new Error(
    `not a v${POINTER_RECORDING_VERSION} pointer recording:\n  ${problems.slice(0, 20).join('\n  ')}`,
  );
}
