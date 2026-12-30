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
} from './decoration.js';
export type { DecorationContext, DecorationProvider } from './provider.js';
export { composeProviders } from './provider.js';
export type { Measurement, SpacingAxis, FormatMeasurementOptions } from './measurement.js';
export {
  toPhysicalLength,
  toPhysicalArea,
  measureDistance,
  measureLength,
  measurePerimeter,
  formatMeasurement,
} from './measurement.js';
export {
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
} from '@osdlabel/geometry';
export type { GeometryMath } from '@osdlabel/geometry';
export {
  createMeasurementProvider,
  createLabelProvider,
  createDistanceProvider,
} from './built-in-providers.js';
export type {
  MeasurementProviderOptions,
  LabelProviderOptions,
  DistanceProviderOptions,
  AnnotationPair,
} from './built-in-providers.js';
export * from './emphasis.js';
