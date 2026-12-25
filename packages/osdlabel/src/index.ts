// Everything that needs no DOM, Fabric or OpenSeadragon. A new export goes
// there unless it needs one of them; the ones that do are listed below.
export * from './core.js';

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

// Annotation construction from a geometry, and mask drawing
export { createAnnotationFromGeometry } from './create-annotation.js';
export { buildSegmentationBrushConfig } from './brush-config.js';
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
export type { CreateAnnotationFromGeometryOptions } from './create-annotation.js';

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
