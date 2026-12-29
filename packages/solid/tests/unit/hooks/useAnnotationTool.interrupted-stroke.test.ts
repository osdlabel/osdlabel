import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import {
  createComponent,
  createMemo,
  createRenderEffect,
  createResource,
  createRoot,
  createSignal,
  DEV,
  onCleanup,
  startTransition,
  Suspense,
  untrack,
  batch,
  ErrorBoundary,
  type Accessor,
  type JSX,
} from 'solid-js';
import { DEV as STORE_DEV } from 'solid-js/store';
import type { FabricOverlay } from '@osdlabel/fabric-osd';
import type { AnnotationId } from '@osdlabel/annotation';
import { createImageId, type ImageId, type KeyboardShortcutMap } from '@osdlabel/viewer-api';
import { createAnnotationContextId, type AnnotationContext } from '@osdlabel/annotation-context';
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

type ByImage = Record<ImageId, Record<AnnotationId, OsdAnnotation>>;
/** The brush's context, one mask at most. */
const LIMITED: AnnotationContext[] = [
  {
    id: brushContext,
    label: 'Brush',
    tools: [{ type: 'segmentationBrush', maxCount: 1 }],
  },
];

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
    getActiveObject: () => undefined,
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
    extendStroke: () => emit('mouse:move', 200, 50),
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
    /**
     * What the annotator is mounted under: a `<Suspense>`, which is what makes
     * transitions real, or an `<ErrorBoundary>`.
     */
    readonly under?: 'suspense' | 'error-boundary' | undefined;
  } = {},
) {
  const mo = createMockOverlay();
  const [active, setActive] = createSignal(true);
  const [image, setImage] = createSignal<ImageId | undefined>(imageId);
  const [cellMounted, setCellMounted] = createSignal(true);
  const [annotatorMounted, setAnnotatorMounted] = createSignal(true);
  /** A new value mounts a fresh annotator, as a keyed `<Show>` does. */
  const [annotatorKey, setAnnotatorKey] = createSignal(1);
  const [failing, setFailing] = createSignal(false);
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
      showWhile(
        () => annotatorKey() > 0 && annotatorMounted(),
        () =>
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
                // A remounted annotator stays idle: only the first one is under test.
                if (annotator) return;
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
    if (host.under) {
      const child = () => createMemo(annotatorTree()) as unknown as JSX.Element;
      const boundary =
        host.under === 'suspense'
          ? createComponent(Suspense, {
              get children() {
                return child();
              },
            })
          : createComponent(ErrorBoundary, {
              fallback: null,
              get children() {
                const annotatorView = child();
                createMemo(() => {
                  if (failing()) throw new Error('a sibling failed');
                });
                return annotatorView;
              },
            });
      // Read, as an insertion into the DOM would.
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
    setAnnotatorKey,
    failBeside: () => setFailing(true),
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

  describe('with annotations loaded under it', () => {
    const width = (m: OsdAnnotation | undefined) =>
      m?.geometry.type === 'mask' ? m.geometry.width : 0;
    /** What a host gets back from its server: equal, sharing no object. */
    const echo = (byImage: ByImage): ByImage => JSON.parse(JSON.stringify(byImage)) as ByImage;
    /** A first mask saved, and a second stroke open that widens it. */
    function refining() {
      const h = setup();
      h.mo.beginStroke();
      h.mo.release();
      const saved = echo(h.stored());
      expect(width(h.masks()[0])).toBe(64);
      h.mo.beginStroke();
      h.mo.continueStroke();
      return { h, saved };
    }

    it('refining a mask that comes back unchanged, is committed by its release', () => {
      const { h, saved } = refining();
      h.actions.loadAnnotations(saved);
      h.mo.release();
      expect(h.masks()).toHaveLength(1);
      expect(width(h.masks()[0])).toBe(124);
    });

    it('creating a mask, is committed by its release', () => {
      const h = setup();
      h.mo.beginStroke();
      h.actions.loadAnnotations({});
      h.mo.continueStroke();
      h.mo.release();
      expect(width(h.masks()[0])).toBe(124);
    });

    it.each<[string, (saved: ByImage) => ByImage]>([
      ['is gone', () => ({})],
      ['is on another image', (saved) => ({ [otherImageId]: saved[imageId]! })],
      ['has other pixels', (saved) => edited(saved, (mask) => void (mask.data['counts'] = 'AAE='))],
      ['has another tint', (saved) => edited(saved, (mask) => void (mask.data['fill'] = '#f00'))],
      [
        'is in another context',
        (saved) => edited(saved, (_mask, ann) => void (ann['contextId'] = noBrushContext)),
      ],
    ])('is dropped when the mask it refines %s', (_name, change) => {
      const { h, saved } = refining();
      const next = change(saved);
      // Copied before the load: a store may adopt `next` as its own data, and a
      // stroke wrongly committed would then change both sides.
      const expected = echo(next);
      h.actions.loadAnnotations(next);
      h.mo.continueStroke();
      h.mo.release();
      expect(echo(h.stored())).toEqual(expected);
    });

    it('creating a mask, is dropped when the load fills the limit of its context', () => {
      const h = setup();
      h.actions.setContexts(LIMITED);
      h.mo.beginStroke();
      h.mo.release();
      const saved = echo(h.stored());
      const [id] = Object.keys(saved[imageId]!) as [AnnotationId];
      const loaded = echo(saved);

      // Emptied, the selection goes too, and the next stroke makes a new mask.
      h.actions.loadAnnotations({});
      expect(h.uiState.selectedAnnotationId).toBeNull();
      h.mo.beginStroke();
      h.mo.continueStroke();
      h.actions.loadAnnotations(loaded);
      h.mo.release();
      expect(echo(h.stored())).toEqual(saved);

      // The same with the brush kept on by a selection made in that very load.
      const again = echo(saved);
      h.actions.loadAnnotations({});
      h.actions.setActiveTool('segmentationBrush');
      h.mo.beginStroke();
      batch(() => {
        h.actions.loadAnnotations(again);
        h.actions.setSelectedAnnotation(id);
      });
      h.mo.release();
      expect(echo(h.stored())).toEqual(saved);
    });

    it('is dropped by a release in another context with the brush', () => {
      const { h, saved } = refining();
      h.actions.loadAnnotations(saved);
      h.actions.setActiveContext(secondBrushContext);
      h.mo.release();
      expect(width(h.masks()[0])).toBe(64);
    });

    it('keeps the selection of an annotation the load brings back, on any image', () => {
      const { h, saved } = refining();
      const id = h.uiState.selectedAnnotationId;
      expect(id).not.toBeNull();
      h.actions.loadAnnotations({ [otherImageId]: saved[imageId]! });
      expect(h.uiState.selectedAnnotationId).toBe(id);
    });

    /** `saved` with its one mask changed. */
    function edited(
      saved: ByImage,
      change: (raw: { data: Record<string, unknown> }, ann: Record<string, unknown>) => void,
    ): ByImage {
      const next = echo(saved);
      const [ann] = Object.values(next[imageId]!);
      change(
        ann!.rawAnnotationData as unknown as { data: Record<string, unknown> },
        ann as unknown as Record<string, unknown>,
      );
      return next;
    }

    // Kept by the load, since it may be the same document; dropped by what
    // follows, since it may not.
    it.each<[string, (h: Setup) => void]>([
      ['another image in the cell', (h) => h.setImage(otherImageId)],
      ['another tool', (h) => h.actions.setActiveTool('rectangle')],
      ['a context without the brush', (h) => h.actions.setActiveContext(noBrushContext)],
      ['another active cell', (h) => h.setActive(false)],
      ['the cell unmounting', (h) => h.setCellMounted(false)],
    ])('is dropped by %s after the load', (_name, interrupt) => {
      const { h, saved } = refining();
      h.actions.loadAnnotations(saved);
      interrupt(h);
      h.mo.release();
      expect(width(h.masks()[0])).toBe(64);

      const creating = setup();
      creating.mo.beginStroke();
      creating.actions.loadAnnotations({});
      interrupt(creating);
      creating.mo.release();
      expect(creating.stored()).toEqual({});
    });

    it('leaves the next stroke to be committed by an interruption as usual', () => {
      const { h, saved } = refining();
      h.actions.loadAnnotations(saved);
      h.mo.release();
      h.mo.beginStroke();
      h.mo.extendStroke();
      h.actions.setActiveTool('rectangle');
      expect(width(h.masks()[0])).toBeGreaterThan(124);
    });

    it('does not subscribe a host effect that loads to the annotations', () => {
      const { h, saved } = refining();
      let runs = 0;
      const stop = createRoot((d) => {
        createRenderEffect(() => {
          runs += 1;
          h.actions.loadAnnotations(saved);
        });
        return d;
      });
      h.mo.release();
      expect(width(h.masks()[0])).toBe(124);
      expect(runs).toBe(1);
      stop();
    });
  });

  /** Caps the mask so that the stroke `beginStroke` paints coarsens it. */
  const COARSENS = { maxCells: 1_024 } as const;

  describe('when the whole annotator unmounts', () => {
    // The ways out differ in the order Solid cleans up: see the markers in
    // `AnnotatorProvider`. A development build hides the transition's order,
    // since a component has an owner of its own there, so this file also runs
    // against the production build (`vitest.config.production.ts`).
    type Under = 'suspense' | 'error-boundary' | undefined;
    const waysOut: readonly [string, Under, (h: Setup) => unknown][] = [
      ['removed by the host', undefined, (h) => h.setAnnotatorMounted(false)],
      ['removed by the host under <Suspense>', 'suspense', (h) => h.setAnnotatorMounted(false)],
      [
        'removed in a transition',
        'suspense',
        (h) => startTransition(() => void h.setAnnotatorMounted(false)),
      ],
      [
        'its cell removed with it',
        undefined,
        (h) =>
          batch(() => {
            h.setCellMounted(false);
            h.setAnnotatorMounted(false);
          }),
      ],
      ['replaced by a fresh one, as a keyed <Show> does', undefined, (h) => h.setAnnotatorKey(2)],
      ['removed by an error beside it', 'error-boundary', (h) => h.failBeside()],
      ['the root disposed', undefined, () => dispose!()],
      ['the root disposed under <Suspense>', 'suspense', () => dispose!()],
    ];

    it.each(waysOut)('drops the stroke and calls no host: %s', async (name, under, leave) => {
      const callback = vi.fn();
      const onConstraintChange = vi.fn();
      const h = setup({
        under,
        onChange: callback,
        onConstraintChange,
        brushOptions: { ...COARSENS, onCoarsen: callback, onCapacityExceeded: callback },
      });
      // The call every mount makes to `onConstraintChange`.
      await Promise.resolve();
      h.mo.beginStroke();
      callback.mockClear();
      onConstraintChange.mockClear();
      const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
      await leave(h);

      expect(h.stored()).toEqual({});
      expect(callback).not.toHaveBeenCalled();
      // A fresh annotator reports its own mount, and nothing of the old one's.
      const isReplaced = name.startsWith('replaced');
      expect(onConstraintChange).toHaveBeenCalledTimes(isReplaced ? 1 : 0);
      // The frameworks log the error beside it; the tool must log none.
      expect(logged).not.toHaveBeenCalledWith(
        expect.stringContaining('a tool failed to deactivate'),
        expect.anything(),
      );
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
      const h = setup({ under: 'suspense' });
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
    // `solid-js/web` exports no such flag, so nothing here checks that one.
    const { env } = import.meta as unknown as { env: Record<string, string | undefined> };
    const production = env['VITE_SOLID_BUILD'] === 'production';
    expect(DEV === undefined).toBe(production);
    expect(STORE_DEV === undefined).toBe(production);
  });
});
