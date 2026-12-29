import { useContext, useEffect, useRef } from 'react';
import type { FabricObject } from 'fabric';
import type { FabricOverlay } from '@osdlabel/fabric-osd';
import type { AnnotationTool, AddAnnotationParams } from '@osdlabel/fabric-annotations';
import type { AnnotationId, Point, ToolType } from '@osdlabel/annotation';
import type { ImageId } from '@osdlabel/viewer-api';
import { DEFAULT_CELL_TRANSFORM } from '@osdlabel/viewer-api';
import {
  buildSegmentationBrushConfig,
  createAnnotationTool,
  createDragVectorControl,
  enableObjectModifiedCommits,
  getScenePointFromEvent,
  getToneValue,
  processToolAddAnnotation,
  processToolUpdateAnnotation,
  VIEWER_CONTROL_SPECS,
  canAddAnnotation,
} from 'osdlabel';
import type {
  ConstraintStatus,
  DragAxisBehavior,
  MaskObjectSeed,
  ViewerControlAxisSpec,
} from 'osdlabel';
import { retireTool } from 'osdlabel/annotator-lifecycle';
import { reconcileSelection } from '@osdlabel/fabric-annotations/canvas-selection';
import type { ToolCallbacks } from '@osdlabel/fabric-annotations';
import { useAnnotator } from '../state/annotator-context.js';
import { LifecycleContext } from '../state/lifecycle-context.js';

interface FabricPointerEvent {
  readonly e: MouseEvent | PointerEvent | TouchEvent;
  readonly scenePoint?: { readonly x: number; readonly y: number };
  readonly absolutePointer?: { readonly x: number; readonly y: number };
  readonly target?: FabricObject | null;
}

export function useAnnotationTool(
  overlay: FabricOverlay | undefined,
  imageId: ImageId | undefined,
  isActive: boolean,
  /**
   * The cell's hooks into a brush commit: `seedMaskObject` receives the
   * committed mask's object before the write, so the cell can show it
   * without re-rasterizing (see `BrushConfigDispatchers.seedMaskObject`).
   * Read through a ref, so a new callback never rebuilds the tool.
   */
  cell?: { readonly seedMaskObject?: (seed: MaskObjectSeed) => void },
) {
  const {
    uiState,
    constraintStatus,
    actions,
    store,
    activeToolKeyHandlerRef,
    shortcuts,
    vertexEditConfig,
    vertexMarkerOptions,
    brushOptions,
  } = useAnnotator();

  const lifecycle = useContext(LifecycleContext);

  // Read per stroke through a ref, as Solid reads them per stroke through its
  // getters: the selected tint and the capacity callback must not be
  // dependencies of the tool effect, or changing them mid-drag would rebuild
  // the tool and discard the stroke. Only `maxCells` sizes the buffer at
  // construction and so has to rebuild, and only the brush: as a dependency of
  // every tool, a changed cap tore down whichever was active (#163).
  const brushOptionsRef = useRef(brushOptions);
  brushOptionsRef.current = brushOptions;
  const isBrush = uiState.activeTool === 'segmentationBrush';
  const brushMaxCells = isBrush ? brushOptions.maxCells : undefined;
  const seedRef = useRef(cell?.seedMaskObject);
  seedRef.current = cell?.seedMaskObject;

  // Auto-switch to select tool when active drawing tool becomes disabled. In a
  // store the host owns a tool may have been chosen before mounting: it is first
  // rendered with a status older than the contexts `<Annotator>` has set by now,
  // so there the latest status must agree.
  useEffect(() => {
    const tool = uiState.activeTool;
    if (tool && tool !== 'select') {
      const isEnabled = (status: ConstraintStatus) => status[tool as ToolType].enabled;
      if (isEnabled(constraintStatus)) return;
      if (lifecycle.ownedByHost && isEnabled(store.getConstraintStatus())) return;
      actions.setActiveTool('select');
    }
  }, [uiState.activeTool, constraintStatus, actions, store, lifecycle]);

  // The Fabric handlers and tool callbacks below outlive many renders, and a
  // tool can call back into them right after an action it issued itself (add
  // an annotation, then ask whether another is allowed). So they read the
  // store, which already holds every write, not the last rendered state (#217).
  // `store` is stable, so depending on it never rebuilds the tool.

  // Save every edit Fabric reports (move, resize, rotate), whatever the tool,
  // of one annotation or of a multi-selection. Shared with Solid, including
  // why a commit waits for a microtask: see enableObjectModifiedCommits.
  useEffect(() => {
    if (!overlay || !imageId) return;

    return enableObjectModifiedCommits({
      overlay,
      imageId,
      getAnnotationState: () => store.getSnapshot().annotationState,
      updateAnnotation: (id, patch) => actions.updateAnnotation(id, imageId, patch),
      updateAnnotations: (updates) => actions.updateAnnotations(imageId, updates),
      // An unmount ends a drag still held; it is dropped, as a brush stroke is.
      // Here for parity with Solid only: React stops listening for edits before
      // the tool lets go, so it is never asked while unmounting.
      shouldIgnoreEdit: () => lifecycle.unmounting,
    });
  }, [overlay, imageId, actions, store, lifecycle]);

  // The brush redraws its cursor ring as the canvas renders, so a radius
  // changed with no pointer move and no key for the tool to see (the toolbar's
  // slider, a host's own control) needs a render to show (#163). Its own
  // effect: the tool effect below must never depend on the radius.
  useEffect(() => {
    if (!overlay || !isActive || !isBrush) return;
    overlay.canvas.requestRenderAll();
  }, [overlay, isActive, isBrush, uiState.brushRadius]);

  // Main tool lifecycle effect
  useEffect(() => {
    if (!overlay || !imageId) return;

    // A drag-driven viewer control takes precedence over annotation tools: the
    // overlay enters customControl mode and forwards pointer events to the
    // control's handler. This effect is the single authority over setMode, so
    // no second effect can race it. getValue reads the store, not a value
    // captured when the effect ran. Drag parameters come from the shared
    // VIEWER_CONTROL_SPECS registry so React and Solid behave identically.
    const viewerControl = uiState.activeViewerControl;
    const spec = viewerControl ? VIEWER_CONTROL_SPECS[viewerControl] : undefined;
    if (isActive && viewerControl && spec) {
      const axis = (axisSpec: ViewerControlAxisSpec): DragAxisBehavior => ({
        getValue: () => {
          const ui = store.getSnapshot().uiState;
          return getToneValue(
            ui.cellTransforms[ui.activeCellIndex] ?? DEFAULT_CELL_TRANSFORM,
            axisSpec.field,
          );
        },
        setValue: (value) =>
          axisSpec.field === 'exposure'
            ? actions.setActiveImageExposure(value)
            : actions.setActiveImageContrast(value),
        invert: axisSpec.invert,
        sensitivity: axisSpec.sensitivity,
        step: axisSpec.step,
        min: axisSpec.min,
        max: axisSpec.max,
      });
      overlay.setCustomControlHandler(
        createDragVectorControl({
          ...(spec.x ? { x: axis(spec.x) } : {}),
          ...(spec.y ? { y: axis(spec.y) } : {}),
        }),
      );
      overlay.setMode('customControl');
      return () => {
        overlay.setCustomControlHandler(null);
      };
    }

    if (!isActive || !uiState.activeTool) {
      overlay.setMode('navigation');
      return;
    }

    const tool: AnnotationTool | null = createAnnotationTool(uiState.activeTool, {
      vertexEdit: vertexEditConfig,
      vertexMarkers: vertexMarkerOptions,
      // Reads the store, not rendered state: the brush asks for the radius,
      // eraser flag and selection on every pointer event, and must see the
      // write it made a moment ago (#217).
      segmentationBrush:
        uiState.activeTool === 'segmentationBrush'
          ? buildSegmentationBrushConfig(
              {
                getBrushRadius: () => store.getSnapshot().uiState.brushRadius,
                isErasing: () => store.getSnapshot().uiState.brushErasing,
                getImageSize: () => overlay.getImageSize(),
                getSelectedAnnotationId: () => store.getSnapshot().uiState.selectedAnnotationId,
                getAnnotationState: () => store.getSnapshot().annotationState,
                getImageId: () => imageId,
                getActiveContextId: () => store.getSnapshot().contextState.activeContextId,
                maxCells: brushMaxCells,
                getSelectedFill: () => brushOptionsRef.current.maskStyle?.selectedFill,
                // `shortcuts` is already a dependency: the tool is activated with it.
                getNewMaskShortcut: () => shortcuts.newMask,
                canStartNewMask: () =>
                  canAddAnnotation(store.getConstraintStatus(), 'segmentationBrush'),
                // Read at the press and at an overflow, so neither is a dependency.
                getMaxDownsample: () => {
                  const cs = store.getSnapshot().contextState;
                  const context = cs.contexts.find((c) => c.id === cs.activeContextId);
                  return context?.tools.find((t) => t.type === 'segmentationBrush')?.brush
                    ?.maxDownsample;
                },
                getCoarsenStrategy: () => brushOptionsRef.current.coarsen,
                getMaxCanvasPixels: () => brushOptionsRef.current.maxCanvasPixels,
              },
              {
                addAnnotation: (annotation) => actions.addAnnotation(annotation),
                updateAnnotation: (id, imageIdArg, patch) =>
                  actions.updateAnnotation(id, imageIdArg, patch),
                deleteAnnotation: (id, imageIdArg) => actions.deleteAnnotation(id, imageIdArg),
                setSelectedAnnotation: (id) => actions.setSelectedAnnotation(id),
                adjustBrushRadius: (direction) => actions.adjustBrushRadius(direction),
                onCapacityExceeded: (error) => brushOptionsRef.current.onCapacityExceeded?.(error),
                seedMaskObject: (seed) => seedRef.current?.(seed),
                onCoarsen: (event) => brushOptionsRef.current.onCoarsen?.(event),
              },
            )
          : undefined,
    });

    if (!tool) {
      overlay.setMode('navigation');
      return;
    }

    const callbacks: ToolCallbacks = {
      getActiveContextId: () => store.getSnapshot().contextState.activeContextId,
      getToolConstraint: (toolType) => {
        const cs = store.getSnapshot().contextState;
        const activeContextId = cs.activeContextId;
        if (!activeContextId) return undefined;
        const activeContext = cs.contexts.find((c) => c.id === activeContextId);
        return activeContext?.tools.find((t) => t.type === toolType);
      },
      canAddAnnotation: (toolType: ToolType) =>
        canAddAnnotation(store.getConstraintStatus(), toolType),
      addAnnotation: (params: AddAnnotationParams) => {
        const processed = processToolAddAnnotation(params);
        if (!processed) return;
        actions.addAnnotation(processed);
      },
      updateAnnotation: (id: AnnotationId, imageIdArg: ImageId, fabricObject: FabricObject) => {
        const patch = processToolUpdateAnnotation(
          id,
          imageIdArg,
          fabricObject,
          store.getSnapshot().annotationState,
        );
        if (!patch) return;
        actions.updateAnnotation(id, imageIdArg, patch);
      },
      deleteAnnotation: (id, imageIdArg) => actions.deleteAnnotation(id, imageIdArg),
      setSelectedAnnotation: (id) => actions.setSelectedAnnotation(id),
      getSelectedAnnotationId: () => store.getSnapshot().uiState.selectedAnnotationId,
      getAnnotation: (id, imageIdArg) => {
        const imageAnns = store.getSnapshot().annotationState.byImage[imageIdArg];
        return imageAnns?.[id];
      },
    };

    // The brush writes into an annotation rather than transforming one, so
    // objects stay inert while it is active — a stroke over an existing shape
    // must paint, not drag it.
    overlay.setMode(uiState.activeTool === 'segmentationBrush' ? 'paint' : 'annotation');
    tool.activate(overlay, imageId, callbacks, shortcuts);

    const keyHandler = (e: KeyboardEvent) => tool.onKeyDown(e);
    activeToolKeyHandlerRef.handler = keyHandler;

    const isDrawingTool =
      uiState.activeTool !== 'select' && uiState.activeTool !== 'segmentationBrush';
    let suppressedDown = false;

    const handleDown = (opt: FabricPointerEvent) => {
      if (isDrawingTool && opt.target?.id) {
        suppressedDown = true;
        return;
      }
      suppressedDown = false;
      const p = getScenePointFromEvent((pt: Point) => overlay.screenToImage(pt), opt);
      tool.onPointerDown(opt.e as PointerEvent, p);
    };

    const handleMove = (opt: FabricPointerEvent) => {
      if (suppressedDown) return;
      const p = getScenePointFromEvent((pt: Point) => overlay.screenToImage(pt), opt);
      tool.onPointerMove(opt.e as PointerEvent, p);
    };

    const handleUp = (opt: FabricPointerEvent) => {
      if (suppressedDown) {
        suppressedDown = false;
        return;
      }
      const p = getScenePointFromEvent((pt: Point) => overlay.screenToImage(pt), opt);
      tool.onPointerUp(opt.e as PointerEvent, p);
    };

    // Double clicks do not come through Fabric: input is routed by an OSD
    // MouseTracker, so `detail` is 0 on every forwarded pointerdown and the
    // browser's own dblclick never reaches Fabric's canvas (issue #168).
    // Unconditional: a suppressed press adds no vertex, and the tool decides
    // for itself whether the gesture contributed one.
    const unsubscribeDoubleClick = overlay.onDoubleClick((e, p, pressSeqs) => {
      // The pair must be relayed: it is the only way the tool can tell which
      // vertices this gesture's own presses added (#176).
      tool.onDoubleClick?.(e, p, pressSeqs);
    });

    // Fabric has no pointercancel handling: the overlay hears a cancelled
    // press, puts back what Fabric was moving, and tells us here, before it
    // ends Fabric's gesture with a release that reaches handleUp. The tool
    // drops what the press began (a preview, a polyline's vertex) first, so
    // that release finds nothing to commit. The sequence names the press.
    const unsubscribePointerCancel = overlay.onPointerCancel((e, pressSeq) => {
      tool.onPointerCancel?.(e, pressSeq);
    });

    // Lets the brush judge its open stroke against what is loaded.
    const unsubscribeReplace = lifecycle.onAnnotationsReplace(() => tool.onAnnotationsReplace?.());

    overlay.canvas.on('mouse:down', handleDown);
    overlay.canvas.on('mouse:move', handleMove);
    overlay.canvas.on('mouse:up', handleUp);

    return () => {
      if (activeToolKeyHandlerRef.handler === keyHandler) {
        activeToolKeyHandlerRef.handler = null;
      }
      unsubscribeDoubleClick();
      unsubscribePointerCancel();
      unsubscribeReplace();
      overlay.canvas.off('mouse:down', handleDown);
      overlay.canvas.off('mouse:move', handleMove);
      overlay.canvas.off('mouse:up', handleUp);
      retireTool(tool, lifecycle);
    };
  }, [
    overlay,
    imageId,
    isActive,
    uiState.activeTool,
    uiState.activeViewerControl,
    shortcuts,
    vertexEditConfig,
    vertexMarkerOptions,
    brushMaxCells,
    actions,
    store,
    activeToolKeyHandlerRef,
    lifecycle,
  ]);

  // The state's selection → the canvas. The other way, what the user selects, is
  // the select tool's `setSelectedAnnotation` above. After the tool effect, so
  // that a tool activated by the same change is there to do it.
  useEffect(() => {
    if (overlay) reconcileSelection(overlay.canvas);
  }, [overlay, uiState.selectedAnnotationId]);
}
