import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { act, Component, StrictMode, type ReactNode } from 'react';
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
    tools: [{ type: 'segmentationBrush' as const }, { type: 'rectangle' as const }],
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
function setup() {
  const mo = createMockOverlay();
  const changes: (readonly OsdAnnotation[])[] = [];
  const cell = (overrides: Partial<Parameters<typeof Cell>[0]> = {}) => (
    <Cell overlay={mo.asOverlay} imageId={imageId} isActive {...overrides} />
  );
  const h: AnnotatorHarness = renderAnnotator(
    { onAnnotationsChange: (annotations) => changes.push(annotations) },
    cell(),
  );
  h.run(activateBrush);
  return {
    h,
    mo,
    changes,
    masks: () => Object.values(h.current.annotationState.byImage[imageId] ?? {}),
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

  it('reaches the host when the whole annotator unmounts', () => {
    // The commit lands while the provider is being torn down, after its own
    // change effect has gone: without a last notice the host never hears of
    // the stroke, and the state holding it is gone.
    const s = setup();
    s.mo.beginStroke();
    expect(s.changes).toHaveLength(0);
    s.h.unmount();
    expect(s.changes).toHaveLength(1);
    expect(s.changes[0]).toHaveLength(1);
    expect(s.changes[0]![0]!.geometry.type).toBe('mask');
  });

  it('tells the host nothing at unmount when nothing was left to say', () => {
    const s = setup();
    s.mo.beginStroke();
    s.mo.release();
    expect(s.changes).toHaveLength(1);
    s.h.unmount();
    expect(s.changes).toHaveLength(1);
  });

  it('tells the host once per change under StrictMode, which re-runs effects at mount', () => {
    // React only: StrictMode cleans every effect up and runs it again on
    // mount, so a last-notice set up by that cleanup must not outlive it.
    const mo = createMockOverlay();
    const changes: (readonly OsdAnnotation[])[] = [];
    let actions: ReturnType<typeof useAnnotator>['actions'] | undefined;
    function Probe() {
      actions = useAnnotator().actions;
      return null;
    }
    const m = mount(
      <StrictMode>
        <AnnotatorProvider onAnnotationsChange={(annotations) => changes.push(annotations)}>
          <Probe />
          <Cell overlay={mo.asOverlay} imageId={imageId} isActive />
        </AnnotatorProvider>
      </StrictMode>,
    );
    act(() => activateBrush(actions!));
    const atMount = changes.length;
    mo.beginStroke();
    mo.release();
    expect(changes).toHaveLength(atMount + 1);
    mo.beginStroke();
    mo.continueStroke();
    m.unmount();
    expect(changes).toHaveLength(atMount + 2);
  });

  describe('with a host handler that throws', () => {
    const boom = new Error('host handler failed');
    let logged: ReturnType<typeof vi.spyOn>;
    beforeEach(() => {
      logged = vi.spyOn(console, 'error').mockImplementation(() => {});
    });
    afterEach(() => logged.mockRestore());

    class Boundary extends Component<{
      readonly onError: (error: unknown) => void;
      readonly children: ReactNode;
    }> {
      override state = { failed: false };
      static getDerivedStateFromError() {
        return { failed: true };
      }
      override componentDidCatch(error: unknown) {
        this.props.onError(error);
      }
      override render() {
        return this.state.failed ? <p>failed</p> : this.props.children;
      }
    }

    /** The annotator inside a host's error boundary, which outlives it. */
    function mountInHost() {
      const mo = createMockOverlay();
      const caught: unknown[] = [];
      let calls = 0;
      let annotator: ReturnType<typeof useAnnotator> | undefined;
      function Probe() {
        annotator = useAnnotator();
        return null;
      }
      const onAnnotationsChange = () => {
        calls += 1;
        throw boom;
      };
      const tree = (shown: boolean) => (
        <Boundary onError={(error) => caught.push(error)}>
          <p>host</p>
          {shown && (
            <AnnotatorProvider onAnnotationsChange={onAnnotationsChange}>
              <Probe />
              <Cell overlay={mo.asOverlay} imageId={imageId} isActive />
              <p>annotator</p>
            </AnnotatorProvider>
          )}
        </Boundary>
      );
      const m = mount(tree(true));
      act(() => activateBrush(annotator!.actions));
      return {
        mo,
        caught,
        calls: () => calls,
        text: () => m.container.textContent,
        masks: () =>
          Object.values(annotator!.store.getSnapshot().annotationState.byImage[imageId] ?? {}),
        removeAnnotator: () => m.rerender(tree(false)),
        unmountRoot: () => m.unmount(),
      };
    }
    type Host = ReturnType<typeof mountInHost>;

    it.each([
      ['the host removes the annotator', (h: Host) => h.removeAnnotator(), 'host'],
      ['the root is unmounted', (h: Host) => h.unmountRoot(), ''],
    ])('unmounts whole when %s, and logs the error once', (_name, unmount, left) => {
      const h = mountInHost();
      h.mo.beginStroke();
      expect(() => unmount(h)).not.toThrow();

      expect(h.text()).toBe(left);
      expect(h.caught).toEqual([]);
      expect(h.calls()).toBe(1);
      expect(logged).toHaveBeenCalledTimes(1);
      expect(logged).toHaveBeenCalledWith(
        'onAnnotationsChange threw while the annotator unmounted',
        boom,
      );
      // The teardown ran to its end: nothing listens.
      h.mo.beginStroke();
      press('b');
      expect(h.masks()).toHaveLength(1);
    });

    it('logs a change still unreported when the unmount begins, and no later write', async () => {
      // React only: the provider's own cleanup reports first, and then
      // listens to the store until the teardown is over.
      const m = mountInHost();
      let write: (() => void) | undefined;
      function LateWriter() {
        const { actions } = useAnnotator();
        write = () => actions.loadAnnotations({});
        return null;
      }
      m.unmountRoot();
      logged.mockClear();

      const mounted = mount(
        <AnnotatorProvider
          onAnnotationsChange={() => {
            throw boom;
          }}
        >
          <LateWriter />
        </AnnotatorProvider>,
      );
      act(() => {
        write!();
        mounted.unmount();
      });
      expect(logged).toHaveBeenCalledTimes(1);

      // Unsubscribed although the handler threw.
      await Promise.resolve();
      write!();
      expect(logged).toHaveBeenCalledTimes(1);
    });

    it('still reaches the error boundary while mounted', () => {
      const h = mountInHost();
      h.mo.beginStroke();
      h.mo.release();
      expect(h.caught).toEqual([boom]);
      expect(h.text()).toBe('failed');
      // Told once: the unmount the boundary causes does not repeat it.
      expect(h.calls()).toBe(1);
      expect(logged).not.toHaveBeenCalledWith(
        'onAnnotationsChange threw while the annotator unmounted',
        boom,
      );
    });
  });
});
