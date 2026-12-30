import type {
  GeometryDescriptor,
  MaskGeometry,
  ToolDescriptor,
  ToolRegistry,
} from '@osdlabel/annotation';
import { createToolRegistry } from '@osdlabel/annotation';
import { area, boundingBox, centroid } from '@osdlabel/geometry';
import { MaskGeometrySchema } from '@osdlabel/validation';

/**
 * PROTOTYPE (tool registry spike). The brush as a registry entry: its DOM-free
 * half, so this file belongs to `osdlabel/core`. The Fabric half is
 * `brush-tool.ts`.
 */

const maskGeometry: GeometryDescriptor<MaskGeometry> = {
  type: 'mask',
  schema: MaskGeometrySchema as GeometryDescriptor<MaskGeometry>['schema'],
  measures: {
    area,
    // Its boundary is not stored, only summarised by a box and a pixel count.
    perimeter: () => 0,
    centroid,
    boundingBox,
  },
  // No `payload`: a mask's is pixels, which `deserialize` handles by name.
};

export const brushDescriptor: ToolDescriptor = {
  id: 'segmentationBrush',
  label: 'Brush',
  geometries: [maskGeometry],
  shortcut: { name: 'segmentationBrushTool', defaultKey: 'b' },
  // At its limit the brush may still refine the selected mask.
  usableAtLimit: (selected) => selected.geometry.type === 'mask',
};

/**
 * The built-in tools that are registry entries. Only the brush is; the shape
 * tools are still known by name wherever a tool is switched on.
 */
export const BUILT_IN_TOOLS: ToolRegistry = createToolRegistry([brushDescriptor]);
