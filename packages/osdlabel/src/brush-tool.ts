import { SegmentationBrushTool } from '@osdlabel/fabric-annotations';
import { buildSegmentationBrushConfig } from './brush-config.js';
import { brushDescriptor } from './built-in-tools.js';
import { canAddAnnotation } from './constraints.js';
import type { ToolHost, ToolImplementation } from './tool-implementation.js';
import type { CreateAnnotationToolOptions } from './tool-factory.js';

/**
 * PROTOTYPE (tool registry spike). The brush's configuration, which both
 * bindings built by hand before. See `useAnnotationTool` in either for how
 * `ToolHost` is filled in.
 */
function brushToolOptions(host: ToolHost): CreateAnnotationToolOptions {
  const { actions, getBrushOptions } = host;
  return {
    segmentationBrush: buildSegmentationBrushConfig(
      {
        // Untracked: the tool also asks while the canvas renders, and the
        // overlay renders inside effects of its own (a view transform).
        getBrushRadius: () => host.untracked(() => host.getUIState().brushRadius),
        isErasing: () => host.getUIState().brushErasing,
        getImageSize: host.getImageSize,
        getSelectedAnnotationId: () => host.getUIState().selectedAnnotationId,
        getAnnotationState: host.getAnnotationState,
        getImageId: () => host.imageId,
        getActiveContextId: () => host.getContextState().activeContextId,
        // Read now: the one option the tool is built with (`rebuildKey`). All
        // the others are read at the press, so changing one keeps the stroke.
        maxCells: getBrushOptions().maxCells,
        getSelectedFill: () => getBrushOptions().maskStyle?.selectedFill,
        getNewMaskShortcut: () => host.getShortcuts().newMask,
        canStartNewMask: () => canAddAnnotation(host.getConstraintStatus(), 'segmentationBrush'),
        getMaxDownsample: () => {
          const { contexts, activeContextId } = host.getContextState();
          const context = contexts.find((c) => c.id === activeContextId);
          return context?.tools.find((t) => t.type === 'segmentationBrush')?.brush?.maxDownsample;
        },
        getCoarsenStrategy: () => getBrushOptions().coarsen,
        getMaxCanvasPixels: () => getBrushOptions().maxCanvasPixels,
      },
      {
        addAnnotation: (annotation) => actions.addAnnotation(annotation),
        updateAnnotation: (id, imageId, patch) => actions.updateAnnotation(id, imageId, patch),
        deleteAnnotation: (id, imageId) => actions.deleteAnnotation(id, imageId),
        setSelectedAnnotation: (id) => actions.setSelectedAnnotation(id),
        adjustBrushRadius: (direction) => actions.adjustBrushRadius(direction),
        onCapacityExceeded: (error) => getBrushOptions().onCapacityExceeded?.(error),
        seedMaskObject: (seed) => host.seedMaskObject?.(seed),
        onCoarsen: (event) => getBrushOptions().onCoarsen?.(event),
      },
    ),
  };
}

/** Both halves of the brush. */
export const BRUSH_TOOL: ToolImplementation = {
  descriptor: brushDescriptor,
  // No `geometries`: a mask is never read back from its Fabric object.
  create: ({ segmentationBrush }) =>
    segmentationBrush ? new SegmentationBrushTool(segmentationBrush) : null,
  toolOptions: brushToolOptions,
  // The brush writes into an annotation rather than transforming one, so
  // objects stay inert while it is active — a stroke over an existing shape
  // must paint, not drag it.
  overlayMode: 'paint',
  drawsOverAnnotations: true,
  rebuildKey: (options) => options.maxCells,
  // The ring, drawn as the canvas renders: a radius changed with no pointer
  // move (the toolbar's slider) needs a render to show (#163).
  cursorKey: (ui) => ui.brushRadius,
};
