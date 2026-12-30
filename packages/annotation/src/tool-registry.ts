import type { ToolType } from './annotation-tool.js';
import type { BaseAnnotation } from './annotation.js';
import type { Geometry, Point } from './geometry.js';

/**
 * PROTOTYPE (tool registry spike). The DOM-free half of a tool definition:
 * everything a server, a validator or the state layer needs to know about a
 * tool and the geometry it draws, and nothing that needs Fabric. The Fabric
 * half is `ToolImplementation` in `osdlabel`.
 */

/** Physical size of one image pixel along each axis; `{ x: 1, y: 1 }` measures in pixels. */
export interface AxisScale {
  readonly x: number;
  readonly y: number;
}

/** The part of a synchronous Standard Schema (Valibot, Zod, ArkType) the registry calls. */
export interface GeometryValidator<G> {
  readonly '~standard': {
    readonly version: 1;
    readonly vendor: string;
    readonly validate: (value: unknown) => GeometryValidation<G> | Promise<GeometryValidation<G>>;
  };
}
export type GeometryValidation<G> =
  | { readonly value: G; readonly issues?: undefined }
  | { readonly issues: readonly { readonly message: string }[] };

/** Measurements of one kind of geometry. All pure, all in image pixels unless scaled. */
export interface GeometryMeasures<G> {
  /** In px². Physical area is this times both spacings, whatever the shape. */
  readonly area: (geometry: G) => number;
  /** `0` for a kind with no boundary to measure. Scaled per axis, so exact when anisotropic. */
  readonly perimeter: (geometry: G, scale: AxisScale) => number;
  readonly centroid: (geometry: G) => Point;
  readonly boundingBox: (geometry: G) => { readonly min: Point; readonly max: Point };
}

/** How a geometry's saved Fabric object is recognised, without Fabric. */
export interface FabricPayloadDescriptor {
  /** The Fabric class that paints it, as `toObject()` names it. */
  readonly fabricClass: string;
  /** Checks the class's own fields; the ones every Fabric object has are checked already. */
  readonly isValid?: ((data: Readonly<Record<string, unknown>>) => boolean) | undefined;
}

/** One kind of geometry. Tools that draw the same kind share one descriptor object. */
export interface GeometryDescriptor<G extends Geometry = Geometry> {
  readonly type: G['type'];
  readonly schema: GeometryValidator<G>;
  readonly measures: GeometryMeasures<G>;
  /**
   * Omitted by a kind whose payload is not a Fabric object. Only masks are
   * such a kind today, and `deserialize` knows them by name.
   */
  readonly payload?: FabricPayloadDescriptor | undefined;
}

/**
 * A {@link GeometryDescriptor} with its own geometry type forgotten, as a
 * registry stores it. `measures` takes `never`: the lookup by `geometry.type`
 * is what makes handing it a geometry sound, and TypeScript cannot see that.
 */
export interface AnyGeometryDescriptor {
  readonly type: string;
  readonly schema: GeometryValidator<unknown>;
  readonly measures: GeometryMeasures<never>;
  readonly payload?: FabricPayloadDescriptor | undefined;
}

/** The DOM-free half of a tool. */
export interface ToolDescriptor {
  readonly id: ToolType;
  /** Toolbar label. */
  readonly label: string;
  /** The kinds of geometry it commits. The first is the one a finished drawing is read as. */
  readonly geometries: readonly [AnyGeometryDescriptor, ...AnyGeometryDescriptor[]];
  readonly shortcut?:
    | {
        /** The key in `KeyboardShortcutMap` a host rebinds it by. */
        readonly name: string;
        readonly defaultKey: string;
      }
    | undefined;
  /**
   * Whether the tool can still be used at its context's limit, given the
   * selected annotation (one of the active context's, on the current image).
   * For a tool that edits in place, as the brush refines a mask.
   */
  readonly usableAtLimit?: ((selected: BaseAnnotation) => boolean) | undefined;
}

/** Looks geometry kinds up by `geometry.type`. */
export interface GeometryLookup {
  geometry(type: string): AnyGeometryDescriptor | undefined;
}

/** The tools an annotator, a reader or a server was given. An ordinary value, never global. */
export interface ToolRegistry extends GeometryLookup {
  readonly tools: readonly ToolDescriptor[];
  tool(type: string): ToolDescriptor | undefined;
}

/** Index `tools`. Throws when two define the same tool id, or a geometry type differently. */
export function createToolRegistry(tools: readonly ToolDescriptor[]): ToolRegistry {
  const byId = new Map<string, ToolDescriptor>();
  const byGeometry = new Map<string, AnyGeometryDescriptor>();
  for (const tool of tools) {
    if (byId.has(tool.id)) throw new Error(`Tool "${tool.id}" is registered twice`);
    byId.set(tool.id, tool);
    for (const geometry of tool.geometries) {
      const known = byGeometry.get(geometry.type);
      if (known !== undefined && known !== geometry) {
        throw new Error(`Geometry "${geometry.type}" has two different definitions`);
      }
      byGeometry.set(geometry.type, geometry);
    }
  }
  return {
    tools,
    tool: (type) => byId.get(type),
    geometry: (type) => byGeometry.get(type),
  };
}
