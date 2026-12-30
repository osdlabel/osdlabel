/** The tools osdlabel ships. A closed union: it never grows by registration. */
export type BuiltInToolType =
  | 'rectangle'
  | 'circle'
  | 'line'
  | 'point'
  | 'polyline'
  | 'freeHandPath'
  | 'segmentationBrush';

/**
 * Tool ids added by packages outside osdlabel. Empty here; a package that
 * defines a tool merges its id in, and only programs that import that package
 * see {@link ToolType} grow:
 *
 * ```ts
 * declare module '@osdlabel/annotation' {
 *   interface ExtensionToolTypes { readonly ellipse: true }
 * }
 * ```
 */
// eslint-disable-next-line @typescript-eslint/no-empty-object-type -- a target for declaration merging
export interface ExtensionToolTypes {}

/** The type of the annotation tool used to create an annotation.
 * Multiple tools may produce the same geometry type. */
export type ToolType = BuiltInToolType | keyof ExtensionToolTypes;
