import type { ImageId, KeyboardShortcutMap, UIState } from '@osdlabel/viewer-api';
import type { AnnotationState } from '@osdlabel/viewer-api';
import type { AnnotationId, ToolDescriptor, ToolRegistry } from '@osdlabel/annotation';
import { createToolRegistry } from '@osdlabel/annotation';
import type { ConstraintStatus, ContextState } from '@osdlabel/annotation-context';
import type {
  AnnotationTool,
  AnyFabricGeometry,
  FabricGeometryLookup,
  VertexEditConfig,
  VertexMarkerOptions,
} from '@osdlabel/fabric-annotations';
import type { MaskObjectSeed } from './brush-config.js';
import type { BrushOptions } from './brush-options.js';
import type { AnnotationPatch } from './actions.js';
import { BRUSH_TOOL } from './brush-tool.js';
import type { CreateAnnotationToolOptions } from './tool-factory.js';
import type { OsdAnnotation, OsdFields } from './types.js';

/**
 * PROTOTYPE (tool registry spike).
 *
 * What a binding offers a tool that needs more than `ToolCallbacks`. Every
 * getter reads the current state, not what was last rendered. The drawing
 * tools need none of it; the brush needs all of it.
 */
export interface ToolHost {
  readonly imageId: ImageId;
  readonly getImageSize: () => { width: number; height: number } | null;
  readonly getUIState: () => UIState;
  readonly getAnnotationState: () => AnnotationState<OsdFields>;
  readonly getContextState: () => ContextState;
  readonly getConstraintStatus: () => ConstraintStatus;
  readonly getShortcuts: () => KeyboardShortcutMap;
  /**
   * Runs `read` without making it a dependency of whatever effect is running:
   * Solid's `untrack`, and nothing in React. For state read while the canvas
   * renders, which can happen inside an effect that is not the tool's.
   */
  readonly untracked: <T>(read: () => T) => T;
  readonly actions: {
    addAnnotation(annotation: OsdAnnotation): void;
    updateAnnotation(id: AnnotationId, imageId: ImageId, patch: AnnotationPatch): void;
    deleteAnnotation(id: AnnotationId, imageId: ImageId): void;
    setSelectedAnnotation(id: AnnotationId | null): void;
    adjustBrushRadius(direction: 1 | -1): void;
  };
  /** The provider's `brushOptions`. A tool's own options have no general place yet. */
  readonly getBrushOptions: () => BrushOptions;
  readonly seedMaskObject?: ((seed: MaskObjectSeed) => void) | undefined;
}

/** A whole tool: its DOM-free descriptor, and what needs Fabric. */
export interface ToolImplementation {
  readonly descriptor: ToolDescriptor;
  /** The Fabric half of each of the descriptor's geometries painted by a Fabric object. */
  readonly geometries?: readonly AnyFabricGeometry[] | undefined;
  /** `null` when `options` lacks something the tool cannot work without. */
  readonly create: (options: CreateAnnotationToolOptions) => AnnotationTool | null;
  /** What `create` needs from the annotator, built when the tool is chosen. */
  readonly toolOptions?: ((host: ToolHost) => CreateAnnotationToolOptions) | undefined;
  /** `paint` keeps every object inert under the tool. Defaults to `annotation`. */
  readonly overlayMode?: 'annotation' | 'paint' | undefined;
  /**
   * Whether a press on an existing annotation reaches the tool. By default it
   * does not: the press selects that annotation instead of drawing on it.
   */
  readonly drawsOverAnnotations?: boolean | undefined;
  /** A value the tool cannot follow a change to, so that a new one rebuilds it. */
  readonly rebuildKey?: ((options: BrushOptions) => unknown) | undefined;
  /** State the tool's cursor is drawn from, so that a new value redraws the canvas. */
  readonly cursorKey?: ((ui: UIState) => unknown) | undefined;
}

/** Every tool an annotator was given, both halves. */
export interface ToolImplementationRegistry extends FabricGeometryLookup {
  /** The DOM-free half, for constraints, shortcuts, labels, measurements and `deserialize`. */
  readonly core: ToolRegistry;
  implementation(type: string): ToolImplementation | undefined;
}

/** The tools that are still switched on by name; see `built-in-tools.ts`. */
const UNREGISTERED: ReadonlySet<string> = new Set([
  'select',
  'rectangle',
  'circle',
  'line',
  'point',
  'polyline',
  'freeHandPath',
]);

/** The built-in tools, plus `tools`. Throws on an id or a geometry type defined twice. */
export function createToolImplementationRegistry(
  tools: readonly ToolImplementation[] = [],
): ToolImplementationRegistry {
  const all = [BRUSH_TOOL, ...tools];
  for (const { descriptor } of all) {
    if (UNREGISTERED.has(descriptor.id)) {
      throw new Error(`"${descriptor.id}" is a built-in tool and cannot be registered`);
    }
  }
  const core = createToolRegistry(all.map((tool) => tool.descriptor));
  const byId = new Map<string, ToolImplementation>(all.map((t) => [t.descriptor.id, t]));
  const byGeometry = new Map(
    all.flatMap((t) => t.geometries ?? []).map((g) => [g.descriptor.type, g] as const),
  );
  return {
    core,
    implementation: (type) => byId.get(type),
    fabricGeometry: (type) => byGeometry.get(type),
  };
}

/** The registry of an annotator given no tools of its own. */
export const DEFAULT_TOOL_REGISTRY: ToolImplementationRegistry = createToolImplementationRegistry();

/** The options to create tool `type` with: the annotator's own, and what the tool asks for. */
export function toolOptionsFor(
  type: string,
  tools: ToolImplementationRegistry,
  host: ToolHost,
  options: {
    readonly vertexEdit: VertexEditConfig;
    readonly vertexMarkers: VertexMarkerOptions;
  },
): CreateAnnotationToolOptions {
  return {
    ...options,
    // Always present, as it was before the brush had an entry.
    segmentationBrush: undefined,
    ...tools.implementation(type)?.toolOptions?.(host),
    tools,
  };
}
