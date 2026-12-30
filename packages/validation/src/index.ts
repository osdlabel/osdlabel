export { GeometrySchema, PointSchema, MaskGeometrySchema } from './schemas/geometry.js';
export type { AnnotationSchemas } from './schemas/annotation.js';
export {
  createAnnotationSchemas,
  BaseAnnotationSchema,
  OsdAnnotationCrossFieldSchema,
  OsdAnnotationSchema,
  OsdFieldsSchema,
} from './schemas/annotation.js';
export { AnnotationDocumentSchema } from './schemas/document.js';
export { ToolTypeSchema } from './schemas/tool.js';
export { FabricRawAnnotationDataSchema } from './schemas/fabric-data.js';
export { MaskRawAnnotationDataSchema } from './schemas/mask-data.js';
export {
  ANNOTATION_DOCUMENT_FORMAT,
  ANNOTATION_DOCUMENT_VERSION,
  MAX_IMAGE_DIMENSION,
  MAX_MASK_COUNTS_LENGTH,
  MAX_MASK_DOWNSAMPLE,
  MAX_MASK_CELLS,
} from './schemas/constants.js';
