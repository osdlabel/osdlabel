import { describe, it, expect, vi, beforeEach, afterEach, type Mock } from 'vitest';
import { act } from 'react';
import type { FabricOverlay } from '@osdlabel/fabric-osd';
import type {
  AnnotationTool,
  BrushCapacityError,
  SegmentationBrushToolConfig,
  ToolCallbacks,
} from '@osdlabel/fabric-annotations';
import {
  BoundedDenseMaskBuffer,
  DEFAULT_MASK_FILL,
  DEFAULT_MAX_MASK_CANVAS_PIXELS,
  MaskCapacityExceededError,
  createMaskAnnotation,
  majorityCoarsen,
  stampCircle,
  type CoarsenStrategy,
  type MaskObjectSeed,
} from 'osdlabel';
import { createAnnotationId, type Geometry } from '@osdlabel/annotation';
import { createImageId, type ImageId } from '@osdlabel/viewer-api';
import { createAnnotationContextId } from '@osdlabel/annotation-context';
import { useAnnotationTool } from '../../../src/hooks/useAnnotationTool.js';
import { renderAnnotator, type AnnotatorHarness, type ProviderProps } from '../render-annotator.js';
import { unmountAll } from '../mount.js';
import { byImage, contextId, imageId, rect } from '../fixtures.js';

/**
 * The React counterpart of Solid's `hooks/useAnnotationTool.test.ts`, run
 * against a real `AnnotatorProvider` rather than a mocked context.
 *
 * React-specific, and the reason this file is larger than its Solid twin: the
 * hook's main effect builds a tool, and React re-runs an effect whenever a
 * dependency's identity changes. Rebuilding the tool deactivates the old one,
 * which throws away anything in progress — an unfinished polyline, a vertex
 * edit. So the tool must survive a host re-render that passes equal-valued
 * inline props, and must be rebuilt when one of its real inputs changes. The
 * long-lived Fabric handlers and tool callbacks read the provider's store, so
 * they must see state committed after they were registered — and, as in Solid,
 * a write made earlier in the same task, before React has rendered it (#217).
 */

/** One entry per tool the hook built, in order. */
interface BuiltTool {
  readonly tool: AnnotationTool;
  /** The options the hook built it with. */
  readonly options: unknown;
  readonly deactivate: Mock<() => void>;
  /** The callbacks the hook handed `tool.activate`. */
  callbacks: ToolCallbacks | undefined;
}
const built: BuiltTool[] = [];

vi.mock('osdlabel', async () => {
  const actual = await vi.importActual<typeof import('osdlabel')>('osdlabel');
  return {
    ...actual,
    // Wrapped, not replaced: the hook still gets a real tool.
    createAnnotationTool: (...args: Parameters<typeof actual.createAnnotationTool>) => {
      const tool = actual.createAnnotationTool(...args);
      if (tool) {
        const entry: BuiltTool = {
          tool,
          options: args[1],
          deactivate: vi.fn<() => void>(tool.deactivate.bind(tool)),
          callbacks: undefined,
        };
        const activate = tool.activate.bind(tool);
        tool.activate = (overlay, img, callbacks, shortcuts) => {
          entry.callbacks = callbacks;
          activate(overlay, img, callbacks, shortcuts);
        };
        tool.deactivate = entry.deactivate;
        built.push(entry);
      }
      return tool;
    },
  };
});

/** What `getGeometryFromFabricObject` returns for the next `object:modified`. */
const movedGeometry: Geometry = {
  type: 'rectangle',
  origin: { x: 5, y: 6 },
  width: 30,
  height: 40,
  rotation: 0,
};

vi.mock('@osdlabel/fabric-annotations', async () => {
  const actual = await vi.importActual<typeof import('@osdlabel/fabric-annotations')>(
    '@osdlabel/fabric-annotations',
  );
  return {
    ...actual,
    getGeometryFromFabricObject: vi.fn(() => movedGeometry),
    serializeFabricObject: vi.fn(() => ({
      format: 'fabric',
      fabricVersion: 'test',
      data: { type: 'Rect' },
    })),
  };
});

type Listener = (...args: unknown[]) => unknown;
type DoubleClickListener = (
  event: PointerEvent,
  imagePoint: { x: number; y: number },
  pressSeqs?: readonly [number, number],
) => void;

type PointerCancelListener = (event: PointerEvent, pressSeq: number) => void;

/** Structural stand-in for the overlay: only what the hook and the real tools touch. */
function createMockOverlay() {
  const listeners = new Map<string, Set<Listener>>();
  let doubleClickListeners: DoubleClickListener[] = [];
  let pointerCancelListeners: PointerCancelListener[] = [];
  const canvas = {
    on: vi.fn((event: string, cb: Listener) => {
      const set = listeners.get(event) ?? new Set<Listener>();
      set.add(cb);
      listeners.set(event, set);
    }),
    off: vi.fn((event: string, cb: Listener) => {
      listeners.get(event)?.delete(cb);
    }),
    requestRenderAll: vi.fn(),
    discardActiveObject: vi.fn(),
    getActiveObject: () => undefined,
    bringObjectToFront: vi.fn(),
    // The brush's cursor cue sizes itself in screen pixels.
    getZoom: () => 1,
    getObjects: vi.fn(() => []),
    remove: vi.fn(),
    add: vi.fn(),
  };
  const overlay = {
    canvas,
    setMode: vi.fn(),
    // Read by the brush on pointer-down to size its mask buffer.
    getImageSize: vi.fn(() => ({ width: 400, height: 300 })),
    setCustomControlHandler: vi.fn(),
    screenToImage: vi.fn((p: { x: number; y: number }) => p),
    imageToScreen: vi.fn((p: { x: number; y: number }) => p),
    pressSeqOf: vi.fn(() => undefined),
    onDoubleClick: vi.fn((cb: DoubleClickListener) => {
      doubleClickListeners.push(cb);
      return () => {
        doubleClickListeners = doubleClickListeners.filter((l) => l !== cb);
      };
    }),
    onPointerCancel: vi.fn((cb: PointerCancelListener) => {
      pointerCancelListeners.push(cb);
      return () => {
        pointerCancelListeners = pointerCancelListeners.filter((l) => l !== cb);
      };
    }),
  };
  /** Fires every listener registered for `event`, in the caller's `act`. */
  const emit = (event: string, payload: unknown): void => {
    for (const cb of listeners.get(event) ?? []) cb(payload);
  };
  return {
    overlay,
    asOverlay: overlay as unknown as FabricOverlay,
    /** Fires every listener registered for `event`, inside `act`. */
    fire(event: string, payload: unknown): void {
      act(() => {
        emit(event, payload);
      });
    },
    /**
     * Fires `event` and lets the commit it causes land: `object:modified` is
     * committed a microtask later, once Fabric has finished the release (see
     * `enableObjectModifiedCommits`).
     */
    async fireAndCommit(event: string, payload: unknown): Promise<void> {
      await act(async () => {
        emit(event, payload);
        await Promise.resolve();
      });
    },
    emit,
    listenerCount: (event: string) => listeners.get(event)?.size ?? 0,
    doubleClickListeners: () => doubleClickListeners,
    pointerCancelListeners: () => pointerCancelListeners,
  };
}

type MockOverlay = ReturnType<typeof createMockOverlay>;

function ToolHost(props: {
  readonly overlay: FabricOverlay | undefined;
  readonly imageId: ImageId | undefined;
  readonly isActive: boolean;
  readonly cell?: { readonly seedMaskObject?: (seed: MaskObjectSeed) => void };
}) {
  useAnnotationTool(props.overlay, props.imageId, props.isActive, props.cell);
  return null;
}

describe('useAnnotationTool', () => {
  let mo: MockOverlay;

  beforeEach(() => {
    built.length = 0;
    mo = createMockOverlay();
  });

  afterEach(unmountAll);

  const host = (overrides: Partial<Parameters<typeof ToolHost>[0]> = {}) => (
    <ToolHost overlay={mo.asOverlay} imageId={imageId} isActive {...overrides} />
  );

  /** A provider with a context allowing every tool, the given tool active. */
  function setup(
    tool: 'select' | 'polyline' | 'rectangle' | 'segmentationBrush' = 'polyline',
    props: ProviderProps = {},
    hostProps: Partial<Parameters<typeof ToolHost>[0]> = {},
  ): AnnotatorHarness {
    const h = renderAnnotator(props, host(hostProps));
    h.run((a) => {
      a.assignImageToCell(0, imageId);
      a.setContexts([
        {
          id: contextId,
          label: 'All',
          tools: [
            { type: 'rectangle' },
            { type: 'circle' },
            { type: 'polyline' },
            { type: 'segmentationBrush' },
          ],
        },
      ]);
      a.setActiveContext(contextId);
      a.setActiveTool(tool);
    });
    return h;
  }

  it('should register object:modified handler and update annotation', async () => {
    const h = setup('rectangle', { initialAnnotations: byImage(rect('ann-1')) });
    expect(mo.overlay.canvas.on).toHaveBeenCalledWith('object:modified', expect.any(Function));

    await mo.fireAndCommit('object:modified', { target: { id: 'ann-1' } });

    const ann = h.current.annotationState.byImage[imageId]?.[createAnnotationId('ann-1')];
    expect(ann).toBeDefined();
    expect(ann!.geometry).toEqual(movedGeometry);
  });

  it('object:modified sees an annotation added after the handler was registered', async () => {
    // The handler is registered once per overlay/image and reads the store;
    // a value captured at registration would find nothing to update.
    const h = setup('select');
    h.run((a) => a.addAnnotation(rect('late')));

    await mo.fireAndCommit('object:modified', { target: { id: 'late' } });

    expect(
      h.current.annotationState.byImage[imageId]![createAnnotationId('late')]!.geometry,
    ).toEqual(movedGeometry);
    // Fresh through the store, not by re-registering on every state change.
    const registrations = mo.overlay.canvas.on.mock.calls.filter(([e]) => e === 'object:modified');
    expect(registrations).toHaveLength(1);
  });

  /**
   * The hook is the only thing joining `FabricOverlay.onDoubleClick` to the
   * active tool (#168), and the press pair must be relayed (#176).
   */
  it('routes the overlay double click to the active tool, and unsubscribes on cleanup', () => {
    const h = setup('polyline');
    expect(mo.overlay.onDoubleClick).toHaveBeenCalledWith(expect.any(Function));
    expect(mo.doubleClickListeners()).toHaveLength(1);

    const entry = built.at(-1);
    expect(entry).toBeDefined();
    expect(entry!.tool.type).toBe('polyline');
    const spy = vi.spyOn(entry!.tool, 'onDoubleClick');

    const point = { x: 12, y: 34 };
    const event = { type: 'pointerup' } as PointerEvent;
    const pressSeqs = [7, 8] as const;
    mo.doubleClickListeners()[0]!(event, point, pressSeqs);

    expect(spy).toHaveBeenCalledWith(event, point, pressSeqs);

    h.unmount();
    expect(mo.doubleClickListeners()).toHaveLength(0);
  });

  /**
   * The hook is the only thing joining `FabricOverlay.onPointerCancel` to the
   * active tool. Fabric has no `pointercancel` handling of its own, so without
   * this wiring a drawing tool never hears that its press was taken away, and
   * the release the overlay forwards next commits the preview it left.
   */
  it('routes a cancelled press to the active tool, with its sequence, and unsubscribes on cleanup', () => {
    const h = setup('polyline');
    expect(mo.overlay.onPointerCancel).toHaveBeenCalledWith(expect.any(Function));
    expect(mo.pointerCancelListeners()).toHaveLength(1);

    const entry = built.at(-1);
    expect(entry).toBeDefined();
    expect(entry!.tool.type).toBe('polyline');
    const spy = vi.spyOn(entry!.tool, 'onPointerCancel');

    const event = { type: 'pointercancel' } as PointerEvent;
    // The sequence is relayed too: a polyline takes back only the vertex the
    // cancelled press placed, which it finds by it.
    mo.pointerCancelListeners()[0]!(event, 9);

    expect(spy).toHaveBeenCalledWith(event, 9);

    h.unmount();
    expect(mo.pointerCancelListeners()).toHaveLength(0);
  });

  describe('is not rebuilt when the host merely re-renders', () => {
    /**
     * Each case re-renders the provider with a prop whose value is equal but
     * whose identity is new — what a host writing it inline does on every
     * render of its own. The `brushOptions` regression in #152 was exactly
     * this shape: an inline object in the tool effect's dependencies.
     */
    const inlineProps: Record<string, () => ProviderProps> = {
      keyboardShortcuts: () => ({ keyboardShortcuts: { rectangleTool: 'b' } }),
      vertexMarkers: () => ({ vertexMarkers: { radius: 4, color: '#f00' } }),
      onAnnotationsChange: () => ({ onAnnotationsChange: () => {} }),
      onConstraintChange: () => ({ onConstraintChange: () => {} }),
      onAnnotationRenderError: () => ({ onAnnotationRenderError: () => {} }),
      decorationProviders: () => ({ decorationProviders: [] }),
      shouldSkipKeyboardShortcutPredicate: () => ({
        shouldSkipKeyboardShortcutPredicate: () => false,
      }),
      defaultPixelSpacing: () => ({ defaultPixelSpacing: { x: 0.5, y: 0.5, unit: 'mm' } }),
      // The #152 shape itself: a callback that is a new function every render.
      brushOptions: () => ({
        brushOptions: {
          maxCells: 1024,
          maskStyle: { selectedFill: '#f00', unselectedOpacity: 0.3 },
          onCapacityExceeded: () => {},
        },
      }),
    };

    for (const [name, make] of Object.entries(inlineProps)) {
      it(`with an inline \`${name}\``, () => {
        const h = setup('polyline', make());
        expect(built).toHaveLength(1);

        h.rerender(make(), host());
        h.rerender(make(), host());

        expect(built).toHaveLength(1);
        expect(built[0]!.deactivate).not.toHaveBeenCalled();
      });
    }

    it('when annotation, selection or view state changes', () => {
      const h = setup('polyline');
      h.run((a) => a.addAnnotation(rect('r1')));
      h.run((a) => a.setSelectedAnnotation(createAnnotationId('r1')));
      h.run((a) => a.rotateActiveImageCW());
      h.run((a) => a.setDisplayedContexts([contextId]));
      h.run((a) => a.setBrushRadius(20));
      h.run((a) => a.setBrushErasing(true));

      expect(built).toHaveLength(1);
      expect(built[0]!.deactivate).not.toHaveBeenCalled();
    });

    it('when the brush radius or eraser changes while the brush is active', () => {
      // The brush reads both on every pointer event; rebuilding on a change
      // would cancel the stroke in progress (see the mid-stroke E2E test).
      const h = setup('segmentationBrush');
      h.run((a) => a.setBrushRadius(20));
      h.run((a) => a.adjustBrushRadius(1));
      h.run((a) => a.setBrushErasing(true));

      expect(built).toHaveLength(1);
      expect(built[0]!.deactivate).not.toHaveBeenCalled();
    });
  });

  describe('the segmentation brush', () => {
    /** One complete stroke, as Fabric would deliver it, without an `act` between events. */
    function stroke(x: number, y: number): void {
      const e = { altKey: false } as PointerEvent;
      mo.emit('mouse:down', { e, scenePoint: { x, y } });
      mo.emit('mouse:move', { e, scenePoint: { x: x + 20, y } });
      mo.emit('mouse:up', { e, scenePoint: { x: x + 20, y } });
    }

    it('puts the overlay in paint mode, and other tools in annotation mode', () => {
      // Paint mode keeps every object inert, so a stroke over a shape paints
      // rather than dragging it. Any other tool needs the objects interactive.
      const h = setup('segmentationBrush');
      expect(mo.overlay.setMode).toHaveBeenLastCalledWith('paint');
      h.run((a) => a.setActiveTool('rectangle'));
      expect(mo.overlay.setMode).toHaveBeenLastCalledWith('annotation');
    });

    it('refines the mask it just created when the next stroke lands in the same task (#159)', () => {
      // A create-commit selects the new mask so the next stroke refines it.
      // The brush reads the selection back through the store, which already
      // holds the write (#217) — rendered state would still say `null` until
      // React committed, and three synchronous strokes made three masks.
      const h = setup('segmentationBrush');
      // The hook calls these through the stable `actions` object, so spying on
      // its properties observes the brush's commits without a re-render.
      const add = vi.spyOn(h.current.actions, 'addAnnotation');
      const update = vi.spyOn(h.current.actions, 'updateAnnotation');
      act(() => {
        stroke(100, 100);
        stroke(100, 140);
        stroke(100, 180);
      });

      // One mask created, then refined twice — never a second mask.
      expect(add).toHaveBeenCalledTimes(1);
      expect(update).toHaveBeenCalledTimes(2);
      const masks = Object.values(h.current.annotationState.byImage[imageId] ?? {});
      expect(masks).toHaveLength(1);
      expect(masks[0]!.geometry.type).toBe('mask');
      expect(h.current.uiState.selectedAnnotationId).toBe(masks[0]!.id);
    });
  });

  describe('is rebuilt when a real input changes', () => {
    /** Asserts exactly one rebuild: the first tool deactivated, a second built. */
    function expectRebuiltOnce(): void {
      expect(built).toHaveLength(2);
      expect(built[0]!.deactivate).toHaveBeenCalledTimes(1);
      expect(built[1]!.deactivate).not.toHaveBeenCalled();
    }

    it('the active tool', () => {
      const h = setup('polyline');
      h.run((a) => a.setActiveTool('rectangle'));
      expectRebuiltOnce();
      expect(built[1]!.tool.type).toBe('rectangle');
    });

    it('the image', () => {
      const h = setup('polyline');
      h.rerender({}, host({ imageId: createImageId('img2') }));
      expectRebuiltOnce();
    });

    it('the overlay', () => {
      const h = setup('polyline');
      // The hook and the tool both listen for presses; all of them move.
      const presses = mo.listenerCount('mouse:down');
      expect(presses).toBeGreaterThan(0);
      const other = createMockOverlay();
      h.rerender({}, host({ overlay: other.asOverlay }));
      expectRebuiltOnce();
      expect(mo.listenerCount('mouse:down')).toBe(0);
      expect(other.listenerCount('mouse:down')).toBe(presses);
    });

    // Solid covers these three in `useAnnotationTool.config.test.ts` (#219).
    it('the vertex-marker values', () => {
      const h = setup('polyline', { vertexMarkers: { radius: 4 } });
      h.rerender({ vertexMarkers: { radius: 6 } }, host());
      expectRebuiltOnce();
    });

    it('the vertex-edit tuning', () => {
      const h = setup('polyline', { vertexEditLongPressMs: 500 });
      h.rerender({ vertexEditLongPressMs: 900 }, host());
      expectRebuiltOnce();
    });

    it('the shortcut values', () => {
      const h = setup('polyline', { keyboardShortcuts: { polylineFinish: 'Enter' } });
      h.rerender({ keyboardShortcuts: { polylineFinish: 'f' } }, host());
      expectRebuiltOnce();
    });

    it('the cell going inactive, and active again', () => {
      const h = setup('polyline');
      h.rerender({}, host({ isActive: false }));
      expect(built).toHaveLength(1);
      expect(built[0]!.deactivate).toHaveBeenCalledTimes(1);
      expect(mo.overlay.setMode).toHaveBeenLastCalledWith('navigation');

      h.rerender({}, host({ isActive: true }));
      expect(built).toHaveLength(2);
      expect(mo.overlay.setMode).toHaveBeenLastCalledWith('annotation');
    });

    it('a viewer control taking over the drag', () => {
      const h = setup('polyline');
      h.run((a) => a.setActiveViewerControl('tone'));

      expect(built).toHaveLength(1);
      expect(built[0]!.deactivate).toHaveBeenCalledTimes(1);
      expect(mo.overlay.setMode).toHaveBeenLastCalledWith('customControl');
      expect(mo.overlay.setCustomControlHandler).toHaveBeenLastCalledWith(expect.anything());
    });
  });

  describe('the surviving tool sees fresh state through its callbacks', () => {
    it('canAddAnnotation follows the constraint status', () => {
      // The select tool, so filling the rectangle limit does not trip the
      // auto-switch and rebuild the tool under test.
      const h = setup('select');
      h.run((a) =>
        a.setContexts([
          { id: contextId, label: 'One', tools: [{ type: 'rectangle', maxCount: 1 }] },
        ]),
      );
      const callbacks = built.at(-1)!.callbacks;
      expect(callbacks).toBeDefined();
      expect(callbacks!.canAddAnnotation('rectangle')).toBe(true);

      h.run((a) => a.addAnnotation(rect('r1')));

      expect(built).toHaveLength(1);
      expect(callbacks!.canAddAnnotation('rectangle')).toBe(false);
    });

    it('getAnnotation and getActiveContextId read the latest commit', () => {
      const h = setup('select');
      const callbacks = built.at(-1)!.callbacks;
      expect(callbacks).toBeDefined();

      h.run((a) => a.addAnnotation(rect('r1')));
      h.run((a) => a.setActiveContext(null));

      expect(built).toHaveLength(1);
      expect(callbacks!.getAnnotation(createAnnotationId('r1'), imageId)).toBeDefined();
      expect(callbacks!.getActiveContextId()).toBeNull();
    });

    it('getToolConstraint reads the latest contexts', () => {
      const h = setup('rectangle');
      const callbacks = built.at(-1)!.callbacks;
      expect(callbacks).toBeDefined();

      h.run((a) =>
        a.setContexts([
          { id: contextId, label: 'All', tools: [{ type: 'rectangle', maxCount: 7 }] },
        ]),
      );

      expect(built).toHaveLength(1);
      expect(callbacks!.getToolConstraint('rectangle')?.maxCount).toBe(7);
    });
  });

  /**
   * A tool calls back into the hook straight after an action it issued — it
   * adds an annotation, then asks whether another is allowed — all inside one
   * pointer event, before React renders. Each case does the same inside one
   * bare `act` (one task, one batch) and reads the callback before it returns.
   * Solid's `useAnnotationTool.config.test.ts` pins the same for its binding.
   */
  describe('the tool sees writes made earlier in the same task (#217)', () => {
    it('canAddAnnotation, after an addAnnotation that fills the limit', () => {
      // The select tool, so filling the limit does not trip the auto-switch.
      const h = setup('select');
      h.run((a) =>
        a.setContexts([
          { id: contextId, label: 'One', tools: [{ type: 'rectangle', maxCount: 1 }] },
        ]),
      );
      const callbacks = built.at(-1)!.callbacks;
      expect(callbacks).toBeDefined();

      let canAdd: boolean | undefined;
      act(() => {
        h.current.actions.addAnnotation(rect('r1'));
        canAdd = callbacks!.canAddAnnotation('rectangle');
      });

      expect(canAdd).toBe(false);
    });

    it('getAnnotation, getActiveContextId and getToolConstraint, after the matching writes', () => {
      const h = setup('select');
      const callbacks = built.at(-1)!.callbacks;
      expect(callbacks).toBeDefined();
      const otherContext = createAnnotationContextId('ctx-other');

      let found: unknown;
      let activeContextId: unknown;
      let maxCount: number | undefined;
      act(() => {
        h.current.actions.addAnnotation(rect('r1'));
        h.current.actions.setContexts([
          { id: contextId, label: 'All', tools: [{ type: 'rectangle', maxCount: 7 }] },
          { id: otherContext, label: 'Other', tools: [] },
        ]);
        found = callbacks!.getAnnotation(createAnnotationId('r1'), imageId);
        maxCount = callbacks!.getToolConstraint('rectangle')?.maxCount;
        h.current.actions.setActiveContext(otherContext);
        activeContextId = callbacks!.getActiveContextId();
      });

      expect(found).toBeDefined();
      expect(maxCount).toBe(7);
      expect(activeContextId).toBe(otherContext);
    });

    it('object:modified, for an annotation added earlier in the task', async () => {
      const h = setup('select');

      await act(async () => {
        h.current.actions.addAnnotation(rect('late'));
        mo.emit('object:modified', { target: { id: 'late' } });
        // The commit waits for Fabric to finish the release (a microtask).
        await Promise.resolve();
      });

      expect(
        h.current.annotationState.byImage[imageId]![createAnnotationId('late')]!.geometry,
      ).toEqual(movedGeometry);
    });
  });

  it('switches to select when the active drawing tool becomes disabled', () => {
    const h = setup('rectangle');
    h.run((a) =>
      a.setContexts([{ id: contextId, label: 'One', tools: [{ type: 'rectangle', maxCount: 1 }] }]),
    );
    expect(h.current.uiState.activeTool).toBe('rectangle');

    h.run((a) => a.addAnnotation(rect('r1')));

    expect(h.current.uiState.activeTool).toBe('select');
  });

  it('stays on the brush at its limit while a mask it can refine is selected (#154)', () => {
    // The limit used to switch the brush off and the tool to select the moment
    // the first mask committed, so a context limited to n masks could paint
    // them but never refine them. The brush stays enabled while the selection
    // is a mask it can refine; it may still not start another.
    const h = setup('segmentationBrush');
    h.run((a) =>
      a.setContexts([
        { id: contextId, label: 'One', tools: [{ type: 'segmentationBrush', maxCount: 1 }] },
      ]),
    );
    const add = vi.spyOn(h.current.actions, 'addAnnotation');
    act(() => {
      // The commit adds the mask and selects it, in one task.
      const e = { altKey: false } as PointerEvent;
      mo.emit('mouse:down', { e, scenePoint: { x: 100, y: 100 } });
      mo.emit('mouse:up', { e, scenePoint: { x: 100, y: 100 } });
    });
    expect(add).toHaveBeenCalledTimes(1);
    expect(h.current.uiState.activeTool).toBe('segmentationBrush');
    expect(h.current.constraintStatus.segmentationBrush).toEqual({
      enabled: true,
      currentCount: 1,
      maxCount: 1,
    });

    // A stroke on empty canvas may refine the selection, never start a second mask.
    act(() => {
      const e = { altKey: false } as PointerEvent;
      mo.emit('mouse:down', { e, scenePoint: { x: 200, y: 200 } });
      mo.emit('mouse:up', { e, scenePoint: { x: 200, y: 200 } });
    });
    expect(add).toHaveBeenCalledTimes(1);

    // With nothing refinable selected it is a tool at its limit like any other.
    h.run((a) => a.setSelectedAnnotation(null));
    expect(h.current.uiState.activeTool).toBe('select');
  });

  it('is not rebuilt by a new `brushOptions.maxCells` unless it is the brush (#163)', () => {
    // The parity of Solid's `useAnnotationTool.config.test.ts` case: the cap
    // was a dependency of every tool, so a new one dropped a polyline in progress.
    const brushConfig = () =>
      (built.at(-1)!.tool as unknown as { config: SegmentationBrushToolConfig }).config;
    const h = setup('polyline', { brushOptions: { maxCells: 1_000 } });
    expect(built).toHaveLength(1);
    h.rerender({ brushOptions: { maxCells: 500 } }, host());
    expect(built).toHaveLength(1);
    expect(built[0]!.deactivate).not.toHaveBeenCalled();
    expect(built[0]!.options).toMatchObject({ segmentationBrush: undefined });

    // The brush, picked afterwards, is built with the new cap, and rebuilt for a newer one.
    h.run((a) => a.setActiveTool('segmentationBrush'));
    expect(built).toHaveLength(2);
    expect(brushConfig().maxCells).toBe(500);
    h.rerender({ brushOptions: { maxCells: 400 } }, host());
    expect(built).toHaveLength(3);
    expect(brushConfig().maxCells).toBe(400);
  });

  it('asks for a render when the brush radius changes, so the ring resizes (#163)', () => {
    // The toolbar slider writes the radius with no pointer move and no key
    // for the tool to see; the tool redraws its ring as the canvas renders.
    const h = setup('polyline');
    const { requestRenderAll } = mo.overlay.canvas;
    requestRenderAll.mockClear();
    h.run((a) => a.setBrushRadius(20));
    expect(requestRenderAll).not.toHaveBeenCalled();

    h.run((a) => a.setActiveTool('segmentationBrush'));
    requestRenderAll.mockClear();
    h.run((a) => a.setBrushRadius(30));
    expect(requestRenderAll).toHaveBeenCalledTimes(1);
    expect(built).toHaveLength(2);
  });

  it('claims the shared key-handler slot, and releases it on cleanup', () => {
    const h = setup('polyline');
    const slot = h.current.activeToolKeyHandlerRef;
    expect(slot.handler).toEqual(expect.any(Function));

    h.rerender({}, host({ isActive: false }));

    expect(slot.handler).toBeNull();
  });

  it('the brush config leaves New mask out of the advice at the limit (#149 minor 10)', () => {
    // The parity of Solid's case: with the one allowed mask present, New mask
    // is disabled, so the refusal keeps the default advice.
    const reported: BrushCapacityError[] = [];
    const brushOptions = {
      onCapacityExceeded: (error: BrushCapacityError) => reported.push(error),
    };
    const h = setup('segmentationBrush', { keyboardShortcuts: { newMask: 'm' }, brushOptions });
    const buffer = new BoundedDenseMaskBuffer({ imageWidth: 100, imageHeight: 100 });
    buffer.set(10, 10, 1);
    const mask = createMaskAnnotation(buffer.raster(), {
      id: createAnnotationId('m1'),
      imageId,
      contextId,
    });
    h.run((a) => {
      a.setContexts([
        { id: contextId, label: 'All', tools: [{ type: 'segmentationBrush', maxCount: 1 }] },
      ]);
      a.addAnnotation(mask);
      a.setSelectedAnnotation(mask.id);
    });
    const tool = built.at(-1)?.tool;
    expect(tool).toBeDefined();
    const config = (tool as unknown as { config: SegmentationBrushToolConfig }).config;
    expect(config.getTarget()?.annotationId).toBe(mask.id);
    config.onCapacityExceeded!(new MaskCapacityExceededError(100, 50));
    expect(reported).toHaveLength(1);
    expect(reported[0]!.message).not.toMatch(/New mask/);
    expect(reported[0]!.message).toMatch(/Paint a smaller region/);
  });

  it('the brush config names the bound New mask key in a capacity failure (m19)', () => {
    // The parity of Solid's `useAnnotationTool.config.test.ts` case, plus a
    // rebinding: the shortcut map is a dependency, so the rebuilt config
    // names the new key.
    const reported: BrushCapacityError[] = [];
    const brushOptions = {
      onCapacityExceeded: (error: BrushCapacityError) => reported.push(error),
    };
    const h = setup('segmentationBrush', { keyboardShortcuts: { newMask: 'm' }, brushOptions });
    const buffer = new BoundedDenseMaskBuffer({ imageWidth: 100, imageHeight: 100 });
    buffer.set(10, 10, 1);
    const mask = createMaskAnnotation(buffer.raster(), {
      id: createAnnotationId('m1'),
      imageId,
      contextId,
    });
    h.run((a) => {
      a.addAnnotation(mask);
      a.setSelectedAnnotation(mask.id);
    });
    const configOf = () => {
      const tool = built.at(-1)?.tool;
      expect(tool).toBeDefined();
      return (tool as unknown as { config: SegmentationBrushToolConfig }).config;
    };
    const refuseRefining = () => {
      const config = configOf();
      expect(config.getTarget()?.annotationId).toBe(mask.id);
      config.onCapacityExceeded!(new MaskCapacityExceededError(100, 50));
      return reported.at(-1)!.message;
    };
    expect(refuseRefining()).toMatch(/Start a separate mask with New mask \(m\)\.$/);

    h.rerender({ keyboardShortcuts: { newMask: 'k' }, brushOptions }, host());
    expect(refuseRefining()).toMatch(/Start a separate mask with New mask \(k\)\.$/);
  });

  describe('coarsening through the provider (step 6)', () => {
    // The parity of Solid's `useAnnotationTool.config.test.ts` cases. React
    // passes the strategy and the callback through refs, so a new one reaches
    // the surviving tool without rebuilding it.
    const brushConfig = () => {
      const tool = built.at(-1)?.tool;
      expect(tool).toBeDefined();
      return (tool as unknown as { config: SegmentationBrushToolConfig }).config;
    };
    const coarsenedCommit = () => {
      const buffer = new BoundedDenseMaskBuffer({
        imageWidth: 100,
        imageHeight: 100,
        downsample: 2,
      });
      buffer.set(10, 10, 1);
      return {
        annotationId: null,
        imageId,
        contextId,
        snapshot: buffer.raster(),
        startDownsample: 1,
      };
    };

    it("uses the provider's strategy, and a changed one without rebuilding the tool", () => {
      const first: CoarsenStrategy = (source) => majorityCoarsen(source);
      const second: CoarsenStrategy = (source) => majorityCoarsen(source);
      const h = setup('segmentationBrush', { brushOptions: { coarsen: first } });
      const config = brushConfig();
      expect(config.getCoarsenStrategy!()(coarsenedCommit().snapshot)).toBeDefined();
      const probe = vi.fn(first);
      h.rerender({ brushOptions: { coarsen: probe } }, host());
      const builds = built.length;
      h.rerender({ brushOptions: { coarsen: second } }, host());
      expect(built.length).toBe(builds);
      const spy = vi.fn(second);
      h.rerender({ brushOptions: { coarsen: spy } }, host());
      expect(built.length).toBe(builds);
      // The surviving tool's strategy calls the latest one.
      expect(brushConfig()).toBe(config);
      config.getCoarsenStrategy!()(coarsenedCommit().snapshot);
      expect(spy).toHaveBeenCalledOnce();
      expect(probe).not.toHaveBeenCalled();
      // The cap is what the tool is built with: changing it does rebuild.
      h.rerender({ brushOptions: { coarsen: spy, maxCells: 500 } }, host());
      expect(built.length).toBe(builds + 1);
    });

    it('calls onCoarsen through, and a changed one without rebuilding the tool', () => {
      const first = vi.fn();
      const second = vi.fn();
      const h = setup('segmentationBrush', { brushOptions: { onCoarsen: first } });
      const config = brushConfig();
      act(() => config.onCommit(coarsenedCommit()));
      expect(first).toHaveBeenCalledWith(expect.objectContaining({ from: 1, to: 2, imageId }));
      const builds = built.length;
      h.rerender({ brushOptions: { onCoarsen: second } }, host());
      expect(built.length).toBe(builds);
      act(() => config.onCommit(coarsenedCommit()));
      expect(second).toHaveBeenCalledOnce();
      expect(first).toHaveBeenCalledOnce();
    });

    it("reads maxDownsample from the active context's brush constraint at each press", () => {
      const h = setup('segmentationBrush');
      const config = brushConfig();
      expect(config.getMaxDownsample!()).toBe(1);
      const builds = built.length;
      for (const maxDownsample of [8, 4]) {
        h.run((a) =>
          a.setContexts([
            {
              id: contextId,
              label: 'All',
              tools: [{ type: 'segmentationBrush', brush: { maxDownsample } }],
            },
          ]),
        );
        expect(config.getMaxDownsample!()).toBe(maxDownsample);
      }
      expect(built.length).toBe(builds);
    });

    it("reads the provider's display budget at each press, without rebuilding the tool (I8)", () => {
      const h = setup('segmentationBrush', { brushOptions: { maxCanvasPixels: 1_000 } });
      const config = brushConfig();
      expect(config.getMaxCanvasPixels!()).toBe(1_000);
      const builds = built.length;
      h.rerender({ brushOptions: { maxCanvasPixels: 2_000 } }, host());
      expect(config.getMaxCanvasPixels!()).toBe(2_000);
      h.rerender({ brushOptions: {} }, host());
      expect(config.getMaxCanvasPixels!()).toBe(DEFAULT_MAX_MASK_CANVAS_PIXELS);
      expect(built.length).toBe(builds);
    });

    it('falls back to majorityCoarsen when the provider sets no strategy (#243 minor 17)', () => {
      // The provider hands the tool one stable wrapper, which falls back
      // inside; so compare what it returns, not which function it is.
      const fine = new BoundedDenseMaskBuffer({ imageWidth: 100, imageHeight: 100 });
      stampCircle(fine, 50.5, 50.5, 7, 1);
      const source = fine.raster();
      const majority = majorityCoarsen(source);
      const sameCells = (a: typeof majority, b: typeof majority) =>
        a.downsample === b.downsample &&
        a.cellCount === b.cellCount &&
        JSON.stringify(a.cells) === JSON.stringify(b.cells);
      const h = setup('segmentationBrush');
      const config = brushConfig();
      expect(sameCells(config.getCoarsenStrategy!()(source), majority)).toBe(true);
      const marker = majorityCoarsen(majorityCoarsen(source));
      const strategy = vi.fn<CoarsenStrategy>(() => marker);
      const builds = built.length;
      h.rerender({ brushOptions: { coarsen: strategy } }, host());
      expect(config.getCoarsenStrategy!()(source)).toBe(marker);
      h.rerender({ brushOptions: {} }, host());
      expect(sameCells(config.getCoarsenStrategy!()(source), majority)).toBe(true);
      expect(strategy).toHaveBeenCalledOnce();
      expect(built.length).toBe(builds);
    });
  });

  describe("the cell's seed (#243 minor 15)", () => {
    const commitWithPreview = () => {
      const buffer = new BoundedDenseMaskBuffer({ imageWidth: 100, imageHeight: 100 });
      stampCircle(buffer, 50.5, 50.5, 4, 1);
      return {
        annotationId: null,
        imageId,
        contextId,
        snapshot: buffer.raster(),
        startDownsample: 1,
        preview: { fill: DEFAULT_MASK_FILL, crop: () => null },
      };
    };
    const brushConfig = () => {
      const tool = built.at(-1)?.tool;
      expect(tool).toBeDefined();
      return (tool as unknown as { config: SegmentationBrushToolConfig }).config;
    };

    it("hands a commit's preview to the cell it serves", () => {
      const seeds: MaskObjectSeed[] = [];
      setup('segmentationBrush', {}, { cell: { seedMaskObject: (seed) => seeds.push(seed) } });
      act(() => brushConfig().onCommit(commitWithPreview()));
      expect(seeds).toHaveLength(1);
      expect([seeds[0]!.width, seeds[0]!.height]).toEqual([9, 9]);
    });

    it('reaches the latest cell without rebuilding the tool for a new cell object', () => {
      // ViewerCell passes a new object on every render; depending on it would
      // rebuild the tool, and drop a stroke in progress, on every render.
      const first: MaskObjectSeed[] = [];
      const h = setup(
        'segmentationBrush',
        {},
        { cell: { seedMaskObject: (seed) => first.push(seed) } },
      );
      const config = brushConfig();
      const builds = built.length;
      const latest: MaskObjectSeed[] = [];
      h.rerender({}, host({ cell: { seedMaskObject: (seed) => first.push(seed) } }));
      h.rerender({}, host({ cell: { seedMaskObject: (seed) => latest.push(seed) } }));
      expect(built.length).toBe(builds);
      act(() => config.onCommit(commitWithPreview()));
      expect(latest).toHaveLength(1);
      expect(first).toHaveLength(0);
    });
  });
});
