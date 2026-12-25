/**
 * `osdlabel/core`: the part of `osdlabel` that needs no DOM, no Fabric and no
 * OpenSeadragon, so a Node test or a server can import it. `index.ts`
 * re-exports all of it, so both entries hand out the same functions and classes.
 *
 * Nothing here may import a value from `fabric`, `openseadragon`,
 * `@osdlabel/fabric-annotations` or `@osdlabel/fabric-osd`, however indirectly;
 * types are fine. `tests/node/core.test.mjs` imports the built file in plain
 * Node and fails if one gets in.
 */

// Annotation model (re-exported from @osdlabel/annotation)
export type {
  AnnotationId,
  ToolType,
  GeometryType,
  Point,
  Geometry,
  AnnotationStyle,
  BaseAnnotation,
  Annotation,
  RawAnnotationData,
  MaskGeometry,
  MaskRawAnnotationData,
  MaskRawData,
  VectorGeometry,
} from '@osdlabel/annotation';

export {
  createAnnotationId,
  DEFAULT_ANNOTATION_STYLE,
  DEFAULT_POINT_RADIUS,
  toolTypeToGeometryType,
  MASK_RAW_FORMAT,
} from '@osdlabel/annotation';

// Mask storage + codecs (re-exported from @osdlabel/mask)
export {
  BoundedDenseMaskBuffer,
  MAX_MASK_CELLS,
  MaskCapacityExceededError,
  emptySnapshot,
  snapshotCellCount,
  snapshotPixelCount,
  MAX_MASK_DOWNSAMPLE,
  isMaskDownsample,
  maskGridSize,
  snapshotImageBox,
  upsampleSnapshot,
  stampCircle,
  strokeSegment,
  createMaskCodecRegistry,
  canonicalMaskCodec,
  encodeCanonical,
  decodeCanonical,
  decodeCanonicalRaster,
  denseRaster,
  toDenseSnapshot,
  isMaskRaster,
  cocoRleCodec,
  cocoRleUncompressedCodec,
  CocoRunLimitExceededError,
  MAX_COCO_RUNS,
  MAX_COCO_ARRAY_RUNS,
  cocoBbox,
  cocoArea,
  isCocoInteropSafe,
  COCO_MAX_INTEROP_IMAGE_PIXELS,
  CANONICAL_MASK_FORMAT,
  COCO_RLE_FORMAT,
  COCO_RLE_UNCOMPRESSED_FORMAT,
  majorityCoarsen,
  verifyCoarsenStrategy,
  refineRaster,
} from '@osdlabel/mask';
export type {
  MaskBuffer,
  MaskRegion,
  MaskSnapshot,
  MaskRaster,
  MaskRasterInput,
  MaskSpanVisitor,
  MaskCodec,
  MaskCodecRegistry,
  MaskDecodeOptions,
  BoundedDenseMaskBufferOptions,
  CanonicalMaskData,
  CocoRleSegmentation,
  CocoRleUncompressedSegmentation,
  CoarsenStrategy,
} from '@osdlabel/mask';

// Viewer API (re-exported from @osdlabel/viewer-api)
export type {
  ImageId,
  ImageIdFields,
  UIState,
  ViewerControlId,
  KeyboardShortcutMap,
  CellTransform,
  AnnotationState,
  ImageSource,
  TileSourceSpec,
} from '@osdlabel/viewer-api';
export {
  createImageId,
  DEFAULT_CELL_TRANSFORM,
  getAllAnnotationsFlat,
  MIN_BRUSH_RADIUS,
  MAX_BRUSH_RADIUS,
  DEFAULT_BRUSH_RADIUS,
} from '@osdlabel/viewer-api';
export type { PixelSpacing } from '@osdlabel/viewer-api';

// Annotation context (re-exported from @osdlabel/annotation-context)
export type {
  AnnotationContext,
  AnnotationContextId,
  ToolConstraint,
  BrushContextOptions,
  ConstraintStatus,
  ContextState,
  CountScope,
  ContextFields,
} from '@osdlabel/annotation-context';

export {
  createAnnotationContextId,
  isContextScopedToImage,
  getCountableImageIds,
} from '@osdlabel/annotation-context';

// What Fabric leaves on a stored annotation. Types only: Fabric is not loaded.
export type {
  FabricFields,
  AnnotationRawData,
  FabricRawAnnotationData,
} from '@osdlabel/fabric-annotations';

// Decorations (re-exported from @osdlabel/decoration)
export type {
  Decoration,
  DecorationType,
  TextDecoration,
  TextDecorationStyle,
  TextPlacement,
  DecorationAnchorSpace,
  LineDecoration,
  LineDecorationStyle,
  DomDecoration,
  DomDecorationStyle,
  DecorationContext,
  DecorationProvider,
  Measurement,
  SpacingAxis,
  FormatMeasurementOptions,
  MeasurementProviderOptions,
  LabelProviderOptions,
  DistanceProviderOptions,
  AnnotationPair,
} from '@osdlabel/decoration';
export {
  composeProviders,
  createMeasurementProvider,
  createLabelProvider,
  createDistanceProvider,
  toPhysicalLength,
  toPhysicalArea,
  measureDistance,
  measureLength,
  measurePerimeter,
  formatMeasurement,
  area,
  perimeter,
  length,
  radius,
  distance,
  centroid,
  midpoint,
  boundingBox,
  rectangleCorners,
  circleToBoundingRectangle,
  withSelectionEmphasis,
} from '@osdlabel/decoration';

// Validation schemas (re-exported from @osdlabel/validation)
export {
  AnnotationDocumentSchema,
  GeometrySchema,
  PointSchema,
  BaseAnnotationSchema,
  FabricRawAnnotationDataSchema,
  MaskGeometrySchema,
  MaskRawAnnotationDataSchema,
  ToolTypeSchema,
  ANNOTATION_DOCUMENT_FORMAT,
  ANNOTATION_DOCUMENT_VERSION,
  MAX_IMAGE_DIMENSION,
  MAX_MASK_COUNTS_LENGTH,
  // `MAX_MASK_CELLS` is not re-exported from here: `@osdlabel/validation`'s
  // copy shares its name and value with `@osdlabel/mask`'s, exported above,
  // and `mask-wire-format.ts` proves at compile time that the two agree.
} from '@osdlabel/validation';

// Own types
export type { OsdAnnotation, OsdFields } from './types.js';

// Annotation construction helpers
export { createMaskAnnotation, maskAnnotationFields } from './create-mask-annotation.js';
export type {
  CreateMaskAnnotationOptions,
  MaskAnnotationFields,
} from './create-mask-annotation.js';
export { nextBrushRadius } from './brush-radius.js';

// Reporting annotations a cell could not draw
export {
  settleAnnotationObjects,
  warnAnnotationRenderError,
  reportAnnotationRenderFailures,
} from './annotation-render-failure.js';
export type {
  AnnotationRenderFailure,
  SettledAnnotationObjects,
} from './annotation-render-failure.js';

// Pre-configured serialization (uses OSD validators)
export {
  serialize,
  deserialize,
  deserializeWithExtensions,
  SerializationError,
  DEFAULT_MAX_TOTAL_MASK_CELLS,
} from './serialization-configured.js';
export type {
  DeserializeResult,
  DeserializeSkip,
  SerializeOptions,
  DeserializeOptions,
  DeserializeExtensionOptions,
  ExportedAnnotation,
} from './serialization-configured.js';
export { serializeDocument } from './serialize-document.js';
export type { AnnotationDocument } from './serialize-document.js';
export type { ExtensionSchema, ExtensionSchemaIssue } from './extension-schema.js';

// Pure action types and reducers
export {
  applyAnnotationAction,
  applyUIAction,
  applyContextAction,
  validateAddAnnotation,
  resolveInitialCellTransform,
  isSameCellTransform,
} from './actions.js';
export type {
  AnnotationAction,
  AnnotationPatch,
  AnnotationUpdate,
  UIAction,
  ContextAction,
} from './actions.js';

// Initial state factories
export {
  createInitialAnnotationState,
  createInitialUIState,
  createInitialContextState,
} from './initial-state.js';

// Pure constraint computation
export {
  computeConstraintStatus,
  countAnnotationsForContextAndType,
  canAddAnnotation,
  canRefineSelectedMask,
} from './constraints.js';

// Drag-driven viewer control registry
export { VIEWER_CONTROL_SPECS, getToneValue } from './viewer-controls.js';
export type { ViewerControlSpec, ViewerControlAxisSpec, ToneField } from './viewer-controls.js';

// Keyboard mapping
export { DEFAULT_KEYBOARD_SHORTCUTS, MAX_GRID_SIZE, mapKeyEventToActions } from './keyboard.js';
export type { KeyboardMappingState } from './keyboard.js';
export { shouldSkipKeyboardShortcut } from './keyboard-target.js';
export type { KeyboardShortcutTarget } from './keyboard-target.js';

// Annotation context cycling
export { getSelectableContexts, getCycledContextId } from './context-cycling.js';
export type { ContextCycleDirection } from './context-cycling.js';

// Grid cell assignment: state, click resolution, and the shared palette
export {
  getCellAssignmentState,
  getGridCellCount,
  CELL_ASSIGNMENT_BORDER_COLOR,
  CELL_ASSIGNMENT_PLACEHOLDER_BACKGROUND,
  CELL_ASSIGNMENT_TITLE,
  CELL_ASSIGNMENT_CLEAR_LABEL,
  FILMSTRIP_LABEL,
  CELL_ASSIGNMENT_STATE_LABEL,
  getCellAssignmentLabel,
} from './cell-assignment.js';
export type { CellAssignmentState, CellAssignmentView, GridDimensions } from './cell-assignment.js';
