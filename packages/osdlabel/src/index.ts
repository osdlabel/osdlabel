// Annotation model (re-exported from @osdlabel/annotation)
export type {
  AnnotationId,
  ToolType,
  BuiltInToolType,
  BuiltInGeometry,
  AxisScale,
  AnyGeometryDescriptor,
  GeometryDescriptor,
  GeometryLookup,
  GeometryMeasures,
  ToolDescriptor,
  ToolRegistry,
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
  createToolRegistry,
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
  ToolConstraintStatus,
  ContextState,
  CountScope,
  ContextFields,
} from '@osdlabel/annotation-context';

export {
  createAnnotationContextId,
  isContextScopedToImage,
  getCountableImageIds,
} from '@osdlabel/annotation-context';

// Fabric annotations (re-exported from @osdlabel/fabric-annotations)
export {
  initFabricModule,
  BaseTool,
  ShapeTool,
  MIN_SHAPE_SCREEN_PX,
  RectangleTool,
  CircleTool,
  LineTool,
  PointTool,
  PolylineTool,
  FreeHandPathTool,
  SelectTool,
  SegmentationBrushTool,
  isGroupSelection,
  configureGroupSelection,
  dissolveGroupSelection,
  reselectWhenAdded,
  getFabricOptions,
  serializeFabricObject,
  deserializeFabricObject,
  createFabricObjectFromRawData,
  getGeometryFromFabricObject,
  buildFabricObjectFromGeometry,
  buildMaskFabricObject,
  maskFabricObjectFromCanvas,
  DEFAULT_MASK_FILL,
  DEFAULT_MAX_MASK_CANVAS_PIXELS,
  MAX_MASK_CANVAS_SIDE,
  MaskCanvasTooLargeError,
  MaskDisplayMipEmptyError,
  applyShapeControls,
  vectorObjectCaching,
  migrateLegacyRectangle,
  PolyVertexEditor,
  DEFAULT_VERTEX_EDIT_LONG_PRESS_MS,
  DEFAULT_VERTEX_EDIT_MOVE_TOLERANCE_PX,
  VertexMarkerLayer,
  DEFAULT_VERTEX_MARKER_RADIUS_PX,
  DEFAULT_FIRST_VERTEX_MARKER_RADIUS_PX,
  getPreviewOptions,
  DEFAULT_PREVIEW_DASH_SCREEN_PX,
} from '@osdlabel/fabric-annotations';
export type {
  ToolOverlay,
  FabricFields,
  AnnotationRawData,
  FabricRawAnnotationData,
  FabricShapeOptions,
  AnnotationTool,
  ToolCallbacks,
  AddAnnotationParams,
  SegmentationBrushToolConfig,
  BrushCapacityError,
  BrushStrokeCommit,
  BrushTarget,
  BrushTargetPreview,
  BuildMaskFabricObjectOptions,
  CreateFabricObjectOptions,
  PolyVertexEditorOptions,
  VertexEditConfig,
  VertexMarkerOptions,
  PreviewOptions,
  VectorPaint,
  FabricGeometry,
  AnyFabricGeometry,
  FabricGeometryLookup,
} from '@osdlabel/fabric-annotations';

// Fabric-OSD overlay (re-exported from @osdlabel/fabric-osd)
export {
  FabricOverlay,
  computeViewportTransform,
  composeImageFilterCss,
  DecorationLayer,
  createDragValueControl,
  createDragVectorControl,
} from '@osdlabel/fabric-osd';
export type {
  OverlayOptions,
  OverlayMode,
  DomDecorationEntry,
  CustomControlEvent,
  CustomControlHandler,
  DoubleClickCallback,
  PointerCancelCallback,
  DragValueControlConfig,
  DragVectorControlConfig,
  DragAxisBehavior,
  ImageFilters,
} from '@osdlabel/fabric-osd';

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
  geometryMathFor,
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
export { createAnnotationFromGeometry } from './create-annotation.js';
export { createMaskAnnotation, maskAnnotationFields } from './create-mask-annotation.js';
export { buildSegmentationBrushConfig, nextBrushRadius } from './brush-config.js';
export type { BrushOptions, CoarsenEvent, MaskStyle } from './brush-options.js';
export { displayBudget } from './display-budget.js';
export {
  DEFAULT_UNSELECTED_MASK_OPACITY,
  applyMaskSelectionStyle,
  desiredMaskTint,
  maskFillFor,
  maskOpacityFor,
  planMaskTintSwaps,
  replaceMaskObject,
  swapMaskTints,
  MaskTintState,
  selectedMaskOn,
  unselectedMaskOpacity,
} from './mask-style.js';
export type { MaskSwapOutcome, MaskTintOverride, MaskTintSwapHost } from './mask-style.js';
export { MaskObjectCache } from './mask-object-cache.js';
export type {
  BrushConfigAccessors,
  BrushConfigDispatchers,
  MaskObjectSeed,
} from './brush-config.js';
export type {
  CreateMaskAnnotationOptions,
  MaskAnnotationFields,
} from './create-mask-annotation.js';
export type { CreateAnnotationFromGeometryOptions } from './create-annotation.js';

// Rebuilding canvas objects from stored annotations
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

// Tool factory and helpers
export {
  createAnnotationTool,
  getScenePointFromEvent,
  processObjectModified,
  processToolAddAnnotation,
  processToolUpdateAnnotation,
  processConvertCircleToRectangle,
} from './tool-factory.js';
export type { CreateAnnotationToolOptions } from './tool-factory.js';

// Saving what Fabric reports as edited, multi-selections included
export { enableObjectModifiedCommits, processGroupModified } from './object-modified.js';
export type {
  ObjectModifiedCommitOptions,
  ObjectModifiedPatch,
  ObjectModifiedUpdate,
} from './object-modified.js';

// Live decoration update wiring
export { enableLiveDecorationUpdates } from './live-decoration-updates.js';
export type { LiveDecorationUpdateOptions } from './live-decoration-updates.js';

// Fullscreen
export {
  getFullscreenElement,
  isDocumentFullscreen,
  isFullscreenSupported,
  requestFullscreen,
  exitFullscreen,
  toggleFullscreen,
  onFullscreenChange,
  shouldSuppressEscapeKey,
} from './fullscreen.js';
export { resolveFullscreenTarget } from './fullscreen-target.js';

// Chrome focus behaviour
export { preventButtonFocusSteal } from './prevent-button-focus-steal.js';
export type { ResolveFullscreenTargetOptions } from './fullscreen-target.js';

// Dropdown placement: keep a popover inside the region that can show it
export { choosePopoverAlignment, getHorizontalClipBounds } from './popover-placement.js';
export type { PopoverAlignment, HorizontalSpan } from './popover-placement.js';

// PROTOTYPE: tool registry
export { BUILT_IN_TOOLS, brushDescriptor } from './built-in-tools.js';
export { defaultShortcutsOf } from './tool-shortcuts.js';
export {
  createToolImplementationRegistry,
  toolOptionsFor,
  DEFAULT_TOOL_REGISTRY,
} from './tool-implementation.js';
export type {
  ToolHost,
  ToolImplementation,
  ToolImplementationRegistry,
} from './tool-implementation.js';
