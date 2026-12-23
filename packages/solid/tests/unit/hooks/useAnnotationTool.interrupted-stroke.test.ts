import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import {
  createComponent,
  createMemo,
  createResource,
  createRoot,
  createSignal,
  DEV,
  onCleanup,
  startTransition,
  Suspense,
  untrack,
  type Accessor,
  type JSX,
} from 'solid-js';
import type { FabricOverlay } from '@osdlabel/fabric-osd';
import { createImageId, type ImageId, type KeyboardShortcutMap } from '@osdlabel/viewer-api';
import { createAnnotationContextId } from '@osdlabel/annotation-context';
import type { BrushOptions, OsdAnnotation } from 'osdlabel';
import { AnnotatorProvider, useAnnotator } from '../../../src/state/annotator-context.js';
import { useAnnotationTool } from '../../../src/hooks/useAnnotationTool.js';

/**
 * A brush stroke the tool is taken from mid-press is committed, not lost
 * (#239): every way the hook tears the brush down with the button still
 * down, with the real provider and the real brush. React covers the same in
 * its `useAnnotationTool.interrupted-stroke.test.tsx`.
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
    beginStroke: () => {
      emit('mouse:down', 50, 50);
      emit('mouse:move', 90, 50);
    },
    continueStroke: () => emit('mouse:move', 150, 50),
    release: () => emit('mouse:up', 90, 50),
    cancelPress: () => {
      for (const cb of [...pointerCancelListeners]) cb({} as PointerEvent, 1);
    },
  };
}

let dispose: (() => void) | undefined;
afterEach(() => {
  dispose?.();
  dispose = undefined;
});

/** The real provider with the brush active on one cell. */
function setup(
  host: {
    /** Runs inside `onAnnotationsChange`. */
    readonly onChange?: () => void;
    readonly brushOptions?: BrushOptions;
    readonly onConstraintChange?: () => void;
    /** Mount the annotator under a `<Suspense>`, which is what makes transitions real. */
    readonly suspense?: boolean;
  } = {},
) {
  const mo = createMockOverlay();
  const [active, setActive] = createSignal(true);
  const [image, setImage] = createSignal<ImageId | undefined>(imageId);
  const [cellMounted, setCellMounted] = createSignal(true);
  const [annotatorMounted, setAnnotatorMounted] = createSignal(true);
  const [shortcuts, setShortcuts] = createSignal<Partial<KeyboardShortcutMap>>({});
  const [brushOptions, setBrushOptions] = createSignal<BrushOptions>(host.brushOptions ?? {});
  const changes: (readonly OsdAnnotation[])[] = [];
  let annotator: ReturnType<typeof useAnnotator> | undefined;

  /** Mounts `make`'s component while `when` holds, as `<Show>` would. */
  const showWhile = (when: Accessor<boolean>, make: () => unknown) =>
    createMemo(() => (when() ? untrack(make) : null));

  const hostCleanup = vi.fn();
  let shown: Accessor<unknown> | undefined;
  createRoot((d) => {
    dispose = d;
    onCleanup(hostCleanup);
    const annotatorTree = () =>
      showWhile(annotatorMounted, () =>
        createComponent(AnnotatorProvider, {
          get keyboardShortcuts() {
            return shortcuts();
          },
          get brushOptions() {
            return brushOptions();
          },
          onAnnotationsChange: (annotations) => {
            changes.push(annotations);
            host.onChange?.();
          },
          onConstraintChange: () => host.onConstraintChange?.(),
          get children() {
            untrack(() => {
              annotator = useAnnotator();
              annotator.actions.setContexts([
                {
                  id: brushContext,
                  label: 'Brush',
                  tools: [
                    { type: 'segmentationBrush', brush: { maxDownsample: 16 } },
                    { type: 'rectangle' },
                  ],
                },
                {
                  id: secondBrushContext,
                  label: 'Brush 2',
                  tools: [{ type: 'segmentationBrush' }],
                },
                { id: noBrushContext, label: 'No brush', tools: [{ type: 'rectangle' }] },
              ]);
              annotator.actions.setActiveContext(brushContext);
              annotator.actions.assignImageToCell(0, imageId);
              annotator.actions.setActiveTool('segmentationBrush');
              showWhile(cellMounted, () => useAnnotationTool(() => mo.asOverlay, image, active));
            });
            return null;
          },
        }),
      );
    if (host.suspense) {
      // Read, as an insertion into the DOM would: Solid's memos are eager, but
      // Suspense shows its children through one.
      const boundary = createComponent(Suspense, {
        get children() {
          return createMemo(annotatorTree()) as unknown as JSX.Element;
        },
      });
      shown = createMemo(() => {
        let node: unknown = boundary;
        while (typeof node === 'function') node = (node as () => unknown)();
        return node;
      });
    } else {
      shown = annotatorTree();
    }
  });
  expect(annotator).toBeDefined();
  const { annotationState, actions, uiState } = annotator!;
  return {
    mo,
    hostCleanup,
    /** What the host shows: `null` once the annotator is gone. */
    shown: () => shown!(),
    actions,
    uiState,
    changes,
    masks: () => Object.values(annotationState.byImage[imageId] ?? {}),
    stored: () => annotationState.byImage,
    setActive,
    setImage,
    setCellMounted,
    setAnnotatorMounted,
    setShortcuts,
    setBrushOptions,
  };
}
type Setup = ReturnType<typeof setup>;

const press = (key: string) =>
  window.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));

describe('a brush stroke interrupted mid-press (#239)', () => {
  const interruptions: Record<string, (h: Setup) => void> = {
    'another tool': (h) => h.actions.setActiveTool('rectangle'),
    'the select shortcut': () => void press('v'),
    'the tool switched off': (h) => h.actions.setActiveTool(null),
    'a viewer control': (h) => h.actions.setActiveViewerControl('tone'),
    'a context without the brush': (h) => h.actions.setActiveContext(noBrushContext),
    'the previous-context shortcut': () => void press(','),
    'another active cell': (h) => h.setActive(false),
    'another image in the cell': (h) => h.setImage(otherImageId),
    'the cell unmounting': (h) => h.setCellMounted(false),
    'changed key bindings': (h) => h.setShortcuts({ rectangleTool: 'j' }),
    'a changed cell cap': (h) => h.setBrushOptions({ maxCells: 100_000 }),
  };

  for (const [name, interrupt] of Object.entries(interruptions)) {
    it(`is committed by ${name}`, () => {
      const h = setup();
      h.mo.beginStroke();
      expect(h.masks()).toHaveLength(0);
      interrupt(h);

      const masks = h.masks();
      expect(masks).toHaveLength(1);
      const mask = masks[0]!;
      expect(mask.geometry.type).toBe('mask');
      // Where it was painted, whatever is active now.
      expect(mask.imageId).toBe(imageId);
      expect(mask.contextId).toBe(brushContext);
      expect(h.uiState.selectedAnnotationId).toBe(mask.id);
      // The host hears of it, and the release that follows adds nothing.
      expect(h.changes.at(-1)).toHaveLength(1);
      h.mo.release();
      expect(h.masks()).toHaveLength(1);
    });
  }

  it('is committed into the mask it refines', () => {
    const h = setup();
    h.mo.beginStroke();
    h.mo.release();
    const [first] = h.masks();
    expect(first).toBeDefined();

    h.mo.beginStroke();
    h.mo.continueStroke();
    h.actions.setActiveContext(noBrushContext);

    const masks = h.masks();
    expect(masks).toHaveLength(1);
    expect(masks[0]!.id).toBe(first!.id);
    const width = (m: OsdAnnotation) => (m.geometry.type === 'mask' ? m.geometry.width : 0);
    expect(width(masks[0]!)).toBeGreaterThan(width(first!));
    expect(h.uiState.activeTool).toBe('select');
  });

  it('goes on through a change to another context with the brush, and lands where it began', () => {
    const h = setup();
    h.mo.beginStroke();
    h.actions.setActiveContext(secondBrushContext);
    expect(h.masks()).toHaveLength(0);
    h.mo.continueStroke();
    h.mo.release();

    expect(h.masks()).toHaveLength(1);
    expect(h.masks()[0]!.contextId).toBe(brushContext);
  });

  it('is still discarded by a cancelled press and by Escape', () => {
    const cancelled = setup();
    cancelled.mo.beginStroke();
    cancelled.mo.cancelPress();
    cancelled.actions.setActiveTool('select');
    expect(cancelled.masks()).toHaveLength(0);
    dispose?.();

    const escaped = setup();
    escaped.mo.beginStroke();
    press('Escape');
    escaped.actions.setActiveTool('select');
    expect(escaped.masks()).toHaveLength(0);
  });

  it('is not carried into a document loaded under it', () => {
    const h = setup();
    h.mo.beginStroke();
    h.actions.loadAnnotations({});
    h.actions.assignImageToCell(0, otherImageId);
    h.setImage(otherImageId);
    h.mo.release();
    expect(h.stored()).toEqual({});

    // Nor by the release alone, and the brush goes on to paint in the new one.
    h.mo.beginStroke();
    h.actions.loadAnnotations({});
    h.mo.continueStroke();
    h.mo.release();
    expect(h.stored()).toEqual({});
    h.mo.beginStroke();
    h.mo.release();
    expect(Object.keys(h.stored())).toEqual([otherImageId]);
  });

  /** Caps the mask so that the stroke `beginStroke` paints coarsens it. */
  const COARSENS = { maxCells: 1_024 } as const;

  describe('when the whole annotator unmounts', () => {
    // The ways out differ in the order Solid cleans up: see the markers in
    // `AnnotatorProvider`. A development build hides the transition's order,
    // since a component has an owner of its own there, so this file also runs
    // against the production build (`vitest.config.production.ts`).
    const waysOut: readonly [string, boolean, (h: Setup) => unknown][] = [
      ['removed by the host', false, (h) => h.setAnnotatorMounted(false)],
      ['removed by the host under <Suspense>', true, (h) => h.setAnnotatorMounted(false)],
      [
        'removed in a transition',
        true,
        (h) => startTransition(() => void h.setAnnotatorMounted(false)),
      ],
      ['the root disposed', false, () => dispose!()],
      ['the root disposed under <Suspense>', true, () => dispose!()],
    ];

    it.each(waysOut)('drops the stroke and calls no host: %s', async (_name, suspense, leave) => {
      const callback = vi.fn();
      const h = setup({
        suspense,
        onChange: callback,
        onConstraintChange: callback,
        brushOptions: { ...COARSENS, onCoarsen: callback, onCapacityExceeded: callback },
      });
      h.mo.beginStroke();
      callback.mockClear();
      const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
      await leave(h);

      expect(h.stored()).toEqual({});
      expect(callback).not.toHaveBeenCalled();
      expect(logged).not.toHaveBeenCalled();
      logged.mockRestore();
      // Gone: the release and the keys reach nothing.
      h.mo.release();
      press('v');
      expect(h.stored()).toEqual({});
      expect(h.uiState.activeTool).toBe('segmentationBrush');
      dispose!();
      expect(h.hostCleanup).toHaveBeenCalledTimes(1);
    });

    it('keeps the stroke while a transition is pending, with the annotator still up', async () => {
      const h = setup({ suspense: true });
      let load: ((value: string) => void) | undefined;
      const [source, setSource] = createSignal<string | null>(null);
      createRoot(() => {
        const [data] = createResource(
          source,
          () => new Promise<string>((resolve) => (load = resolve)),
        );
        createComponent(Suspense, {
          get children() {
            return createMemo(() => data()) as unknown as JSX.Element;
          },
        });
      });
      h.mo.beginStroke();
      const done = startTransition(() => {
        setSource('next');
        h.setAnnotatorMounted(false);
      });
      await Promise.resolve();
      await Promise.resolve();
      expect(load).toBeDefined();
      h.mo.release();
      expect(h.masks()).toHaveLength(1);
      load!('loaded');
      await done;
      h.mo.beginStroke();
      expect(h.masks()).toHaveLength(1);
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
    // inside the DOM event as uncaught, and nothing else is disturbed.
    it.each([
      ['another tool', (h: Setup) => h.actions.setActiveTool('rectangle')],
      ['the cell unmounting', (h: Setup) => h.setCellMounted(false)],
    ])('reports the error and finishes: %s', (_name, interrupt) => {
      const h = setup({ brushOptions: { ...COARSENS, onCoarsen: throwing } });
      h.mo.beginStroke();
      expect(() => interrupt(h)).not.toThrow();
      expect(reported.mock.calls).toEqual([[boom]]);
      expect(h.masks()).toHaveLength(1);
      h.mo.beginStroke();
      h.mo.release();
      expect(h.masks()).toHaveLength(1);
    });

    it('throws from onAnnotationsChange out of the change, as for any other', () => {
      const h = setup({ onChange: throwing });
      h.mo.beginStroke();
      expect(() => h.actions.setActiveTool('rectangle')).toThrow(boom);
      expect(h.masks()).toHaveLength(1);
      expect(h.changes).toHaveLength(1);
      expect(() => h.setAnnotatorMounted(false)).not.toThrow();
      expect(h.shown()).toBeNull();
      expect(h.changes).toHaveLength(1);
    });
  });

  it('runs against the build of Solid its config names', () => {
    const { env } = import.meta as unknown as { env: Record<string, string | undefined> };
    expect(DEV === undefined).toBe(env['VITE_SOLID_BUILD'] === 'production');
  });
});
