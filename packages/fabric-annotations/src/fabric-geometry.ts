import type { FabricObject } from 'fabric';
import type { GeometryDescriptor, VectorGeometry } from '@osdlabel/annotation';
import type { FabricShapeOptions } from './fabric-utils.js';

/**
 * PROTOTYPE (tool registry spike). How Fabric paints and edits one kind of
 * vector geometry. The other half of its `GeometryDescriptor`, kept apart
 * because this half may import Fabric and that one may not.
 */
export interface FabricGeometry<G extends VectorGeometry = VectorGeometry> {
  readonly descriptor: GeometryDescriptor<G>;
  /** A committed object painting `geometry`: the inverse of {@link FabricGeometry.fromObject}. */
  readonly toObject: (geometry: G, options: FabricShapeOptions) => FabricObject;
  /**
   * The geometry `object` paints, in image pixels, or `null` if it is not this
   * kind's object. Also called on a member of a multi-selection mid-drag, whose
   * own `left`, `top` and `angle` are then relative to the selection.
   */
  readonly fromObject: (object: FabricObject) => G | null;
  /** What Fabric does not serialize, applied to a revived object: its handles, say. */
  readonly prepareObject?: ((object: FabricObject) => void) | undefined;
  /**
   * Whether `object` paints exactly what `fromObject` reads. When it does not,
   * the edit is saved as `toObject` draws the geometry. Defaults to `true`.
   */
  readonly isExact?: ((object: FabricObject) => boolean) | undefined;
}

/** A {@link FabricGeometry} with its own geometry type forgotten, as a registry stores it. */
export interface AnyFabricGeometry {
  readonly descriptor: { readonly type: string };
  readonly toObject: (geometry: never, options: FabricShapeOptions) => FabricObject;
  readonly fromObject: (object: FabricObject) => VectorGeometry | null;
  readonly prepareObject?: ((object: FabricObject) => void) | undefined;
  readonly isExact?: ((object: FabricObject) => boolean) | undefined;
}

/** Looks the Fabric half of a geometry kind up by `geometry.type`. */
export interface FabricGeometryLookup {
  fabricGeometry(type: string): AnyFabricGeometry | undefined;
}
