import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { act, Activity, startTransition, StrictMode, type ReactNode } from 'react';
import type { FabricOverlay } from '@osdlabel/fabric-osd';
import { createImageId, type ImageId } from '@osdlabel/viewer-api';
import { createAnnotationContextId } from '@osdlabel/annotation-context';
import type { OsdAnnotation } from 'osdlabel';
import { AnnotatorProvider, useAnnotator } from '../../../src/state/annotator-context.js';
import { useAnnotationTool } from '../../../src/hooks/useAnnotationTool.js';
import { mount, unmountAll } from '../mount.js';
import { renderAnnotator, type AnnotatorHarness, type ProviderProps } from '../render-annotator.js';

/**
 * A brush stroke the tool is taken from mid-press is committed, not lost
 * (#239): every way the hook tears the brush down with the button still
 * down, with the real provider and the real brush. The React counterpart of
 * Solid's `useAnnotationTool.interrupted-stroke.test.ts`.
 *
 * React-specific: the commit is a store write from an effect's cleanup, which
 * runs while React is committing the change that caused it, and at an unmount
 * after the provider's own effects have been cleaned up.
 */

const imageId = createImageId('img-1');
const otherImageId = createImageId('img-2');
const brushContext = createAnnotationContextId('ctx-brush');
const secondBrushContext = createAnnotationContextId('ctx-brush-2');
const noBrushContext = createAnnotationContextId('ctx-no-brush');

type Listener = (...args: unknown[]) => unknown;

/** Structural stand-in for the overlay: only what the hook and the brush touch. */
function createMockOverlay() {
  const listeners = new Map<string, Set<Listener>>();
  const pointerCancelListeners = new Set<Listener>();
  const canvas = {
    on: (event: string, cb: Listener) => {
      const set = listeners.get(event) ?? new Set<Listener>();
      set.add(cb);
      listeners.set(event, set);
    },
    off: (event: string, cb: Listener) => listeners.get(event)?.delete(cb),
    requestRenderAll: vi.fn(),
    discardActiveObject: vi.fn(),
    bringObjectToFront: vi.fn(),
    getZoom: () => 1,
    getActiveObjects: () => [],
    getObjects: () => [],
    remove: vi.fn(),
    add: vi.fn(),
  };
  const overlay = {
    canvas,
    setMode: vi.fn(),
    getImageSize: () => ({ width: 400, height: 300 }),
    setCustomControlHandler: vi.fn(),
    screenToImage: (p: { x: number; y: number }) => p,
    imageToScreen: (p: { x: number; y: number }) => p,
    pressSeqOf: () => undefined,
    onDoubleClick: () => () => {},
    onPointerCancel: (cb: Listener) => {
      pointerCancelListeners.add(cb);
      return () => pointerCancelListeners.delete(cb);
    },
  };
  const emit = (event: string, x: number, y: number): void => {
    const e = { altKey: false } as PointerEvent;
    for (const cb of [...(listeners.get(event) ?? [])]) cb({ e, scenePoint: { x, y } });
  };
  return {
    asOverlay: overlay as unknown as FabricOverlay,
    /** Presses and drags, leaving the button down. */
    beginStroke: () =>
      act(() => {
        emit('mouse:down', 50, 50);
        emit('mouse:move', 90, 50);
      }),
    continueStroke: () => act(() => emit('mouse:move', 150, 50)),
    release: () => act(() => emit('mouse:up', 90, 50)),
    cancelPress: () =>
      act(() => {
        for (const cb of [...pointerCancelListeners]) cb({} as PointerEvent, 1);
      }),
  };
}

function Cell(props: {
  readonly overlay: FabricOverlay;
  readonly imageId: ImageId;
  readonly isActive: boolean;
}) {
  useAnnotationTool(props.overlay, props.imageId, props.isActive);
  return null;
}

afterEach(unmountAll);

const CONTEXTS = [
  {
    id: brushContext,
    label: 'Brush',
    tools: [
      { type: 'segmentationBrush' as const, brush: { maxDownsample: 16 } },
      { type: 'rectangle' as const },
    ],
  },
  {
    id: secondBrushContext,
    label: 'Brush 2',
    tools: [{ type: 'segmentationBrush' as const }],
  },
  { id: noBrushContext, label: 'No brush', tools: [{ type: 'rectangle' as const }] },
];

function activateBrush(actions: ReturnType<typeof useAnnotator>['actions']): void {
  actions.setContexts(CONTEXTS);
  actions.setActiveContext(brushContext);
  actions.assignImageToCell(0, imageId);
  actions.setActiveTool('segmentationBrush');
}

/** The real provider with the brush active on one cell. */
function setup(props: ProviderProps = {}, onChange?: () => void) {
  const mo = createMockOverlay();
  const changes: (readonly OsdAnnotation[])[] = [];
  const cell = (overrides: Partial<Parameters<typeof Cell>[0]> = {}) => (
    <Cell overlay={mo.asOverlay} imageId={imageId} isActive {...overrides} />
  );
  const h: AnnotatorHarness = renderAnnotator(
    {
      onAnnotationsChange: (annotations) => {
        changes.push(annotations);
        onChange?.();
      },
      ...props,
    },
    cell(),
  );
  h.run(activateBrush);
  return {
    h,
    mo,
    changes,
    masks: () => Object.values(h.current.annotationState.byImage[imageId] ?? {}),
    stored: () => h.current.store.getSnapshot().annotationState.byImage,
    renderCell: (overrides: Partial<Parameters<typeof Cell>[0]>) => h.rerender({}, cell(overrides)),
    unmountCell: () => h.rerender({}, null),
    setProps: (props: ProviderProps) => h.rerender(props),
  };
}
type Setup = ReturnType<typeof setup>;

const press = (key: string) =>
  act(() => {
    window.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
  });

describe('a brush stroke interrupted mid-press (#239)', () => {
  const interruptions: Record<string, (s: Setup) => void> = {
    'another tool': (s) => s.h.run((a) => a.setActiveTool('rectangle')),
    'the select shortcut': () => press('v'),
    'the tool switched off': (s) => s.h.run((a) => a.setActiveTool(null)),
    'a viewer control': (s) => s.h.run((a) => a.setActiveViewerControl('tone')),
    'a context without the brush': (s) => s.h.run((a) => a.setActiveContext(noBrushContext)),
    'the previous-context shortcut': () => press(','),
    'another active cell': (s) => s.renderCell({ isActive: false }),
    'another image in the cell': (s) => s.renderCell({ imageId: otherImageId }),
    'the cell unmounting': (s) => s.unmountCell(),
    'changed key bindings': (s) => s.setProps({ keyboardShortcuts: { rectangleTool: 'j' } }),
    'a changed cell cap': (s) => s.setProps({ brushOptions: { maxCells: 100_000 } }),
  };

  for (const [name, interrupt] of Object.entries(interruptions)) {
    it(`is committed by ${name}`, () => {
      const s = setup();
      s.mo.beginStroke();
      expect(s.masks()).toHaveLength(0);
      interrupt(s);

      const masks = s.masks();
      expect(masks).toHaveLength(1);
      const mask = masks[0]!;
      expect(mask.geometry.type).toBe('mask');
      // Where it was painted, whatever is active now.
      expect(mask.imageId).toBe(imageId);
      expect(mask.contextId).toBe(brushContext);
      expect(s.h.current.uiState.selectedAnnotationId).toBe(mask.id);
      // The host hears of it, and the release that follows adds nothing.
      expect(s.changes.at(-1)).toHaveLength(1);
      s.mo.release();
      expect(s.masks()).toHaveLength(1);
    });
  }

  it('is committed into the mask it refines', () => {
    const s = setup();
    s.mo.beginStroke();
    s.mo.release();
    const [first] = s.masks();
    expect(first).toBeDefined();

    s.mo.beginStroke();
    s.mo.continueStroke();
    s.h.run((a) => a.setActiveContext(noBrushContext));

    const masks = s.masks();
    expect(masks).toHaveLength(1);
    expect(masks[0]!.id).toBe(first!.id);
    const width = (m: OsdAnnotation) => (m.geometry.type === 'mask' ? m.geometry.width : 0);
    expect(width(masks[0]!)).toBeGreaterThan(width(first!));
    expect(s.h.current.uiState.activeTool).toBe('select');
  });

  it('goes on through a change to another context with the brush, and lands where it began', () => {
    const s = setup();
    s.mo.beginStroke();
    s.h.run((a) => a.setActiveContext(secondBrushContext));
    expect(s.masks()).toHaveLength(0);
    s.mo.continueStroke();
    s.mo.release();

    expect(s.masks()).toHaveLength(1);
    expect(s.masks()[0]!.contextId).toBe(brushContext);
  });

  it('is still discarded by a cancelled press and by Escape', () => {
    const cancelled = setup();
    cancelled.mo.beginStroke();
    cancelled.mo.cancelPress();
    cancelled.h.run((a) => a.setActiveTool('select'));
    expect(cancelled.masks()).toHaveLength(0);
    cancelled.h.unmount();

    const escaped = setup();
    escaped.mo.beginStroke();
    press('Escape');
    escaped.h.run((a) => a.setActiveTool('select'));
    expect(escaped.masks()).toHaveLength(0);
  });

  it('is not carried into a document loaded under it', () => {
    const s = setup();
    s.mo.beginStroke();
    s.h.run((a) => {
      a.loadAnnotations({});
      a.assignImageToCell(0, otherImageId);
    });
    s.renderCell({ imageId: otherImageId });
    s.mo.release();
    expect(s.stored()).toEqual({});

    // Nor by the release alone, and the brush goes on to paint in the new one.
    s.mo.beginStroke();
    s.h.run((a) => a.loadAnnotations({}));
    s.mo.continueStroke();
    s.mo.release();
    expect(s.stored()).toEqual({});
    s.mo.beginStroke();
    s.mo.release();
    expect(Object.keys(s.stored())).toEqual([otherImageId]);
  });

  /** Caps the mask so that the stroke `beginStroke` paints coarsens it. */
  const COARSENS = { maxCells: 1_024 } as const;

  /** The annotator as a host mounts it, inside `wrap`, removable on its own. */
  function mountInHost(props: ProviderProps, wrap: (tree: ReactNode) => ReactNode = (t) => t) {
    const mo = createMockOverlay();
    let annotator: ReturnType<typeof useAnnotator> | undefined;
    function Probe() {
      annotator = useAnnotator();
      return null;
    }
    const tree = (shown: boolean) =>
      wrap(
        shown && (
          <AnnotatorProvider {...props}>
            <Probe />
            <Cell overlay={mo.asOverlay} imageId={imageId} isActive />
          </AnnotatorProvider>
        ),
      );
    const m = mount(tree(true));
    act(() => activateBrush(annotator!.actions));
    const { store } = annotator!;
    return {
      mo,
      stored: () => store.getSnapshot().annotationState.byImage,
      activeTool: () => store.getSnapshot().uiState.activeTool,
      remove: () => m.rerender(tree(false)),
      unmountRoot: () => m.unmount(),
    };
  }
  type Host = ReturnType<typeof mountInHost>;

  describe('when the whole annotator unmounts', () => {
    const strict = (tree: ReactNode) => <StrictMode>{tree}</StrictMode>;
    const plain = (tree: ReactNode) => tree;
    const waysOut: readonly [string, typeof plain, (h: Host) => void][] = [
      ['removed by the host', plain, (h) => h.remove()],
      ['removed by the host under StrictMode', strict, (h) => h.remove()],
      ['removed in a transition', plain, (h) => act(() => startTransition(() => h.remove()))],
      ['the root unmounted', plain, (h) => h.unmountRoot()],
      ['the root unmounted under StrictMode', strict, (h) => h.unmountRoot()],
    ];

    it.each(waysOut)('drops the stroke and calls no host: %s', (_name, wrap, leave) => {
      const callback = vi.fn();
      const h = mountInHost(
        {
          onAnnotationsChange: callback,
          onConstraintChange: callback,
          brushOptions: { ...COARSENS, onCoarsen: callback, onCapacityExceeded: callback },
        },
        wrap,
      );
      h.mo.beginStroke();
      callback.mockClear();
      const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
      leave(h);

      expect(h.stored()).toEqual({});
      expect(callback).not.toHaveBeenCalled();
      expect(logged).not.toHaveBeenCalled();
      logged.mockRestore();
      // Gone: the release and the keys reach nothing.
      h.mo.release();
      press('v');
      expect(h.stored()).toEqual({});
      expect(h.activeTool()).toBe('segmentationBrush');
    });

    it('but an <Activity> hiding it keeps the stroke, as it keeps the state', () => {
      // React only: every passive effect is cleaned up, but the provider goes
      // on when shown again.
      let mode: 'visible' | 'hidden' = 'visible';
      const changes: number[] = [];
      const mo = createMockOverlay();
      let annotator: ReturnType<typeof useAnnotator> | undefined;
      function Probe() {
        annotator = useAnnotator();
        return null;
      }
      const tree = () => (
        <Activity mode={mode}>
          <AnnotatorProvider
            onAnnotationsChange={(annotations) => changes.push(annotations.length)}
          >
            <Probe />
            <Cell overlay={mo.asOverlay} imageId={imageId} isActive />
          </AnnotatorProvider>
        </Activity>
      );
      const m = mount(tree());
      act(() => activateBrush(annotator!.actions));
      mo.beginStroke();
      mode = 'hidden';
      m.rerender(tree());
      expect(changes).toEqual([]);
      mode = 'visible';
      m.rerender(tree());
      expect(changes.at(-1)).toBe(1);
      expect(Object.keys(annotator!.annotationState.byImage[imageId] ?? {})).toHaveLength(1);
      // Marked as staying: a later interruption still commits.
      mo.beginStroke();
      mo.continueStroke();
      act(() => annotator!.actions.setActiveTool('select'));
      const [mask] = Object.values(annotator!.annotationState.byImage[imageId]!);
      expect(mask!.geometry.type === 'mask' && mask!.geometry.width).toBeGreaterThan(90);
    });
  });

  describe('with a host callback that throws', () => {
    const boom = new Error('host callback failed');
    const throwing = () => {
      throw boom;
    };
    const reported = vi.fn<(error: unknown) => void>();
    beforeEach(() => {
      reported.mockClear();
      vi.stubGlobal('reportError', reported);
    });
    afterEach(() => vi.unstubAllGlobals());

    // As when the release ends the stroke: the browser reports an error thrown
    // inside the DOM event as uncaught, and the annotator stays up. Thrown out
    // of the cleanup it would reach the host's error boundary instead.
    it.each([
      ['another tool', (s: Setup) => s.h.run((a) => a.setActiveTool('rectangle'))],
      ['the cell unmounting', (s: Setup) => s.unmountCell()],
    ])('reports the error and finishes: %s', (_name, interrupt) => {
      const s = setup({ brushOptions: { ...COARSENS, onCoarsen: throwing } });
      s.mo.beginStroke();
      expect(() => interrupt(s)).not.toThrow();
      expect(reported.mock.calls).toEqual([[boom]]);
      expect(s.masks()).toHaveLength(1);
      s.mo.beginStroke();
      s.mo.release();
      expect(s.masks()).toHaveLength(1);
    });

    it('throws from onAnnotationsChange as for any other change', () => {
      // From an effect, so to the nearest error boundary, or here, without
      // one, out of the root.
      const s = setup({}, throwing);
      s.mo.beginStroke();
      expect(() => s.h.run((a) => a.setActiveTool('rectangle'))).toThrow(boom);
      expect(s.changes).toHaveLength(1);
    });
  });
});
