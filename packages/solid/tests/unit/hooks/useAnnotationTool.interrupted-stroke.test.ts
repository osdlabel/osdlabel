import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import {
  createComponent,
  createMemo,
  createRoot,
  createSignal,
  onCleanup,
  untrack,
  type Accessor,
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
function setup(onChange?: () => void) {
  const mo = createMockOverlay();
  const [active, setActive] = createSignal(true);
  const [image, setImage] = createSignal<ImageId | undefined>(imageId);
  const [cellMounted, setCellMounted] = createSignal(true);
  const [annotatorMounted, setAnnotatorMounted] = createSignal(true);
  const [shortcuts, setShortcuts] = createSignal<Partial<KeyboardShortcutMap>>({});
  const [brushOptions, setBrushOptions] = createSignal<BrushOptions>({});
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
    shown = showWhile(annotatorMounted, () =>
      createComponent(AnnotatorProvider, {
        get keyboardShortcuts() {
          return shortcuts();
        },
        get brushOptions() {
          return brushOptions();
        },
        onAnnotationsChange: (annotations) => {
          changes.push(annotations);
          onChange?.();
        },
        get children() {
          untrack(() => {
            annotator = useAnnotator();
            annotator.actions.setContexts([
              {
                id: brushContext,
                label: 'Brush',
                tools: [{ type: 'segmentationBrush' }, { type: 'rectangle' }],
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

  it('reaches the host when the whole annotator unmounts', () => {
    // The commit lands while the provider is being torn down, after its own
    // change effect has gone: without a last notice the host never hears of
    // the stroke, and the state holding it is gone.
    const h = setup();
    h.mo.beginStroke();
    expect(h.changes).toHaveLength(0);
    h.setAnnotatorMounted(false);
    expect(h.changes).toHaveLength(1);
    expect(h.changes[0]).toHaveLength(1);
    expect(h.changes[0]![0]!.geometry.type).toBe('mask');
  });

  it('tells the host nothing at unmount when nothing was left to say', () => {
    const h = setup();
    h.mo.beginStroke();
    h.mo.release();
    expect(h.changes).toHaveLength(1);
    h.setAnnotatorMounted(false);
    expect(h.changes).toHaveLength(1);
  });

  describe('with a host handler that throws', () => {
    const boom = new Error('host handler failed');
    const throwing = () => {
      throw boom;
    };
    let logged: ReturnType<typeof vi.spyOn>;
    beforeEach(() => {
      logged = vi.spyOn(console, 'error').mockImplementation(() => {});
    });
    afterEach(() => logged.mockRestore());

    // Two ways out, which reach the handler differently: a host's own
    // `<Show>` removes the annotator inside a Solid update, when the change
    // effect is already dead, and disposing the root runs outside one, when
    // that effect is still alive and runs inside the cell's cleanup.
    it.each([
      ['the host removes the annotator', (h: Setup) => void h.setAnnotatorMounted(false)],
      ['the root is disposed', () => dispose!()],
    ])('unmounts whole when %s, and logs the error once', (_name, unmount) => {
      const h = setup(throwing);
      h.mo.beginStroke();
      expect(() => unmount(h)).not.toThrow();

      expect(h.changes).toHaveLength(1);
      expect(logged).toHaveBeenCalledTimes(1);
      expect(logged).toHaveBeenCalledWith(
        'onAnnotationsChange threw while the annotator unmounted',
        boom,
      );
      // The teardown ran to its end: nothing listens, and the host moved on.
      h.mo.beginStroke();
      press('b');
      expect(h.masks()).toHaveLength(1);
      dispose!();
      expect(h.hostCleanup).toHaveBeenCalledTimes(1);
    });

    it('takes the annotator off the screen', () => {
      const h = setup(throwing);
      h.mo.beginStroke();
      h.setAnnotatorMounted(false);
      expect(h.shown()).toBeNull();
    });

    it('still throws out of the change while mounted', () => {
      const h = setup(throwing);
      h.mo.beginStroke();
      expect(() => h.mo.release()).toThrow(boom);
      expect(h.masks()).toHaveLength(1);
      expect(logged).not.toHaveBeenCalled();
      // Told once: the unmount does not repeat a failed report.
      h.setAnnotatorMounted(false);
      expect(h.changes).toHaveLength(1);
      expect(logged).not.toHaveBeenCalled();
    });
  });
});
