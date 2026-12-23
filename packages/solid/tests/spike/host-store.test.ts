import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createComponent,
  createEffect,
  createMemo,
  createRenderEffect,
  createResource,
  createRoot,
  createSignal,
  DEV,
  onCleanup,
  Show,
  startTransition,
  Suspense,
  type JSX,
} from 'solid-js';
import { createStore } from 'solid-js/store';
import { render } from 'solid-js/web';
import type { AnnotationId, ToolType } from '@osdlabel/annotation';
import { createImageId, type ImageId, type ImageSource } from '@osdlabel/viewer-api';
import { createAnnotationContextId, type AnnotationContext } from '@osdlabel/annotation-context';
import { computeConstraintStatus, type OsdAnnotation } from 'osdlabel';
import { DEFAULT_KEYBOARD_SHORTCUTS } from 'osdlabel';

vi.mock('../../src/components/GridView.js', () => ({ default: () => null }));
const { default: Annotator } = await import('../../src/components/Annotator.js');
const { AnnotatorProvider, useAnnotator } = await import('../../src/state/annotator-context.js');
const { createAnnotatorStore } = await import('../../src/state/annotator-store.js');
declare const process: { readonly env: Record<string, string | undefined> };
type Store = ReturnType<typeof createAnnotatorStore>;
type Value = ReturnType<typeof useAnnotator>;

const img = createImageId('img1');
const img2 = createImageId('img2');
const images: readonly ImageSource[] = [{ id: img, tileSource: 'x.png' }];
const ctx = (id: string, maxCount?: number): AnnotationContext => ({
  id: createAnnotationContextId(id),
  label: id,
  tools: [
    { type: 'rectangle', ...(maxCount !== undefined ? { maxCount } : {}) },
    { type: 'circle' },
  ],
});
const annId = (s: string): AnnotationId => s as AnnotationId;
const rect = (
  id: string,
  imageId: ImageId = img,
  contextId = 'c1',
  toolType: ToolType = 'rectangle',
) => ({
  id: annId(id),
  imageId,
  contextId: createAnnotationContextId(contextId),
  toolType,
  geometry: {
    type: 'rectangle' as const,
    origin: { x: 0, y: 0 },
    width: 10,
    height: 10,
    rotation: 0,
  },
  rawAnnotationData: { format: 'fabric' as const, fabricVersion: '7', data: { type: 'Rect' } },
});
const byImage = (...ids: string[]): Record<ImageId, Record<AnnotationId, OsdAnnotation>> => ({
  [img]: Object.fromEntries(ids.map((id) => [id, { ...rect(id), createdAt: '', updatedAt: '' }])),
});
/** What a host with no viewer does to get a meaningful constraint status. */
function setUp(store: Store, contexts = [ctx('c1', 2), ctx('c2')]) {
  store.actions.setContexts(contexts);
  store.actions.setActiveContext(contexts[0]!.id);
  store.actions.assignImageToCell(0, img);
}

let warn: ReturnType<typeof vi.spyOn>;
let container: HTMLDivElement;
const disposers: (() => void)[] = [];
const mount = (view: () => JSX.Element) => {
  const d = render(view, container);
  disposers.push(d);
  return d;
};
/** A provider that hands its context value out. */
const probe = (out: { value?: Value }) => () => ((out.value = useAnnotator()), null);
beforeEach(() => {
  container = document.body.appendChild(document.createElement('div'));
  warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  for (const d of disposers.splice(0)) d();
  container.remove();
  warn.mockRestore();
});
const tick = () => new Promise((r) => setTimeout(r, 5));

it('runs against the build this config names', () => {
  expect(DEV === undefined).toBe(process.env.EXPECT_SOLID_BUILD === 'prod');
});

describe('a store with no provider', () => {
  it('needs no owner and warns about nothing', () => {
    const store = createAnnotatorStore({ initialAnnotations: byImage('a') });
    setUp(store);
    expect(store.constraintStatus().rectangle).toEqual({
      enabled: true,
      currentCount: 1,
      maxCount: 2,
    });
    store.actions.addAnnotation(rect('b'));
    expect(store.constraintStatus().rectangle).toEqual({
      enabled: false,
      currentCount: 2,
      maxCount: 2,
    });
    expect(warn).not.toHaveBeenCalled();
  });

  it('answers every tool as disabled until contexts and an image are set', () => {
    const store = createAnnotatorStore({ initialAnnotations: byImage('a') });
    expect(Object.values(store.constraintStatus()).some((s) => s.enabled)).toBe(false);
  });

  it('keeps the status equal to a fresh computation over random writes', () => {
    const store = createAnnotatorStore();
    const contexts = [ctx('c1', 3), { ...ctx('c2', 2), imageIds: [img2] }];
    let seed = 7;
    const rnd = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
    const pick = <T>(xs: readonly T[]): T => xs[rnd(xs.length)]!;
    for (let i = 0; i < 2000; i++) {
      const id = annId(`r${rnd(8)}`);
      const image = pick([img, img2]);
      pick([
        () =>
          store.actions.addAnnotation(
            rect(
              id,
              image,
              pick(['c1', 'c2']),
              pick(['rectangle', 'circle', 'segmentationBrush'] as const),
            ),
          ),
        () => store.actions.deleteAnnotation(id, image),
        () =>
          store.actions.updateAnnotation(id, image, {
            toolType: pick(['rectangle', 'circle'] as const),
          }),
        () => store.actions.loadAnnotations(byImage('x', 'y')),
        () => store.actions.setContexts(pick([contexts, [contexts[0]!], []])),
        () => store.actions.setActiveContext(pick([contexts[0]!.id, contexts[1]!.id, null])),
        () => store.actions.setGridDimensions(1 + rnd(2), 1),
        () => store.actions.setActiveCell(rnd(3)),
        () => store.actions.assignImageToCell(rnd(2), image),
        () => store.actions.unassignImageFromCell(rnd(2)),
        () => store.actions.setSelectedAnnotation(pick([id, null])),
      ])();
      const ui = store.uiState;
      expect(store.constraintStatus()).toEqual(
        computeConstraintStatus(
          store.contextState,
          store.annotationState,
          ui.gridAssignments[ui.activeCellIndex],
          ui.selectedAnnotationId,
        ),
      );
    }
  });

  it('runs every action without throwing', () => {
    const store = createAnnotatorStore({ initialAnnotations: byImage('a') });
    setUp(store);
    const args: Partial<Record<keyof Store['actions'], unknown[]>> = {
      addAnnotation: [rect('n')],
      updateAnnotation: [annId('a'), img, {}],
      updateAnnotations: [img, []],
      convertAnnotation: [annId('a'), img],
      deleteAnnotation: [annId('zz'), img],
      setContexts: [[ctx('c1')]],
      setDisplayedContexts: [[]],
      loadAnnotations: [byImage('a')],
      setGridDimensions: [2, 2],
      assignImageToCell: [1, img],
      setCellTransform: [0, { rotation: 90 }],
      setActiveImageTransform: [{ rotation: 90 }],
    };
    for (const [name, action] of Object.entries(store.actions)) {
      const call = action as (...a: unknown[]) => void;
      expect(() => call(...(args[name as keyof Store['actions']] ?? [1])), name).not.toThrow();
    }
  });

  it('applies the store getInitialCellTransform with and without a provider', () => {
    let rotation = 90;
    const store = createAnnotatorStore({ getInitialCellTransform: () => ({ rotation }) });
    store.actions.assignImageToCell(0, img);
    expect(store.uiState.cellTransforms[0]!.rotation).toBe(90);
    const out: { value?: Value } = {};
    mount(() =>
      createComponent(AnnotatorProvider, {
        store,
        get children() {
          return createComponent(probe(out), {});
        },
      }),
    );
    expect(out.value!.activeInitialCellTransform.rotation).toBe(90);
    rotation = 180;
    store.actions.resetActiveImageView();
    expect(store.uiState.cellTransforms[0]!.rotation).toBe(180);
    expect(out.value!.activeInitialCellTransform.rotation).toBe(180);
  });

  it('survives being put in a Solid store', () => {
    const store = createAnnotatorStore();
    const [host] = createStore({ annotator: store });
    expect(host.annotator).toBe(store);
  });

  it('does not share writes with a second store loaded from the same object', () => {
    const shared = byImage('a');
    const [one, two] = [createAnnotatorStore(), createAnnotatorStore()];
    one.actions.loadAnnotations(shared);
    two.actions.loadAnnotations(shared);
    one.actions.addAnnotation(rect('b'));
    expect(Object.keys(two.annotationState.byImage[img]!)).toEqual(['a']);
  });
});

describe('a mounted store', () => {
  it('shares state and actions with useAnnotator, and outside writes reach both sides', () => {
    const store = createAnnotatorStore();
    setUp(store);
    const out: { value?: Value } = {};
    mount(() =>
      createComponent(AnnotatorProvider, {
        store,
        get children() {
          return createComponent(probe(out), {});
        },
      }),
    );
    expect(out.value!.actions).toBe(store.actions);
    const header = document.body.appendChild(document.createElement('p'));
    let runs = 0;
    const off = render(
      () =>
        createMemo(
          () => (runs++, `${store.constraintStatus().rectangle.currentCount}`),
        ) as unknown as JSX.Element,
      header,
    );
    expect(header.textContent).toBe('0');
    runs = 0;
    store.actions.addAnnotation(rect('a'));
    expect(header.textContent).toBe('1');
    expect(out.value!.constraintStatus()).toEqual(store.constraintStatus());
    store.actions.setBrushRadius(99);
    store.actions.setActiveTool('rectangle');
    expect(runs).toBe(1);
    off();
    header.remove();
  });

  it('reads an inline store expression once, and says it is not stable', () => {
    let made = 0;
    const out: { value?: Value } = {};
    mount(() =>
      createComponent(AnnotatorProvider, {
        get store() {
          made++;
          return createAnnotatorStore();
        },
        get children() {
          return createComponent(probe(out), {});
        },
      }),
    );
    // Once for the provider, once for the check that warns.
    expect(made).toBe(2);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('a changed `store` is ignored'));
  });

  it('ignores a changed store with a warning', () => {
    const [one, two, three] = [
      createAnnotatorStore(),
      createAnnotatorStore(),
      createAnnotatorStore(),
    ];
    const [store, setStore] = createSignal(one);
    const out: { value?: Value } = {};
    mount(() =>
      createComponent(AnnotatorProvider, {
        get store() {
          return store();
        },
        get children() {
          return createComponent(probe(out), {});
        },
      }),
    );
    expect(warn).not.toHaveBeenCalled();
    setStore(two);
    setStore(three);
    expect(out.value!.actions).toBe(one.actions);
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it('ignores initialAnnotations beside a store, with a warning', () => {
    const store = createAnnotatorStore();
    mount(() =>
      createComponent(AnnotatorProvider, {
        store,
        initialAnnotations: byImage('a'),
        children: null,
      } as never),
    );
    expect(store.annotationState.byImage).toEqual({});
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('ignored with `store`'));
  });

  it('refuses a store it did not make', () => {
    const real = createAnnotatorStore();
    const react = { getSnapshot() {}, subscribe() {}, getConstraintStatus() {}, actions: {} };
    for (const bad of [react, { ...real }, {}]) {
      expect(() =>
        createRoot((d) => {
          try {
            createComponent(AnnotatorProvider, { store: bad as never, children: null });
          } finally {
            d();
          }
        }),
      ).toThrow(/createAnnotatorStore\(\) from this copy/);
    }
  });

  it('warns when two providers share a store, and not when one replaces the other', async () => {
    const store = createAnnotatorStore();
    const [key, setKey] = createSignal(1);
    mount(() =>
      createComponent(Show, {
        get when() {
          return key();
        },
        keyed: true,
        children: () => createComponent(AnnotatorProvider, { store, children: null }),
      } as never),
    );
    setKey(2);
    await tick();
    expect(warn).not.toHaveBeenCalled();
    const second = document.createElement('div');
    disposers.push(
      render(() => createComponent(AnnotatorProvider, { store, children: null }), second),
    );
    await tick();
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('two providers at once'));
  });
});

describe('remounting <Annotator> on the same store', () => {
  const show = (store: Store, props: Record<string, unknown> = {}) =>
    mount(() =>
      createComponent(Annotator, {
        images,
        contexts: [ctx('c1'), ctx('c2')],
        store,
        showFilmstrip: false,
        ...props,
      } as never),
    );

  it('keeps everything but the contexts list', () => {
    const store = createAnnotatorStore();
    const off = show(store);
    const { actions } = store;
    actions.setGridDimensions(2, 1);
    actions.assignImageToCell(1, img);
    actions.setActiveCell(1);
    actions.rotateActiveImageCW();
    actions.addAnnotation(rect('a'));
    actions.setSelectedAnnotation(annId('a'));
    actions.setActiveTool('circle');
    actions.setBrushRadius(33);
    actions.setActiveContext(createAnnotationContextId('c2'));
    actions.setDisplayedContexts([createAnnotationContextId('c1')]);
    const before = JSON.stringify([store.uiState, store.annotationState, store.contextState]);
    off();
    show(store); // new `contexts` objects, equal by id
    expect(JSON.stringify([store.uiState, store.annotationState, store.contextState])).toBe(before);
  });

  it('falls back to the first context when the active one is gone, and to none with no contexts', () => {
    const store = createAnnotatorStore();
    show(store)();
    store.actions.setActiveContext(createAnnotationContextId('c2'));
    show(store, { contexts: [ctx('c3'), ctx('c1')] })();
    expect(store.contextState.activeContextId).toBe('c3');
    show(store, { contexts: [] })();
    expect(store.contextState.activeContextId).toBeNull();
  });

  it('applies displayedContextIds when the host passes it', () => {
    const store = createAnnotatorStore();
    store.actions.setDisplayedContexts([createAnnotationContextId('c1')]);
    const [ids, setIds] = createSignal<string[] | undefined>(undefined);
    mount(() =>
      createComponent(Annotator, {
        images,
        contexts: [ctx('c1')],
        store,
        showFilmstrip: false,
        get displayedContextIds() {
          return ids();
        },
      } as never),
    );
    expect(store.contextState.displayedContextIds).toEqual(['c1']);
    setIds(['c2']);
    expect(store.contextState.displayedContextIds).toEqual(['c2']);
    setIds(undefined);
    expect(store.contextState.displayedContextIds).toEqual([]);
  });

  it('calls onAnnotationsChange only for writes made while mounted', () => {
    const store = createAnnotatorStore({ initialAnnotations: byImage('a') });
    const onAnnotationsChange = vi.fn();
    const off = show(store, { onAnnotationsChange });
    expect(onAnnotationsChange).not.toHaveBeenCalled();
    store.actions.addAnnotation(rect('b'));
    expect(onAnnotationsChange).toHaveBeenCalledTimes(1);
    off();
    store.actions.addAnnotation(rect('c'));
    show(store, { onAnnotationsChange });
    expect(onAnnotationsChange).toHaveBeenCalledTimes(1);
    store.actions.addAnnotation(rect('d'));
    expect(onAnnotationsChange).toHaveBeenCalledTimes(2);
    expect(onAnnotationsChange.mock.calls[1]![0]).toHaveLength(4);
  });
});

it('onConstraintChange: not called for the setup of either mount', () => {
  const store = createAnnotatorStore();
  store.actions.assignImageToCell(0, img);
  const calls: number[] = [];
  for (let i = 0; i < 2; i++) {
    const onConstraintChange = vi.fn();
    const off = mount(() =>
      createComponent(Annotator, {
        images,
        contexts: [ctx('c1')],
        store,
        showFilmstrip: false,
        onConstraintChange,
      } as never),
    );
    calls.push(onConstraintChange.mock.calls.length);
    off();
  }
  expect(calls).toEqual([0, 0]);
});

/** A child that writes as it unmounts, as a brush committing its stroke does (#268). */
const CommitsOnUnmount = () => {
  const { actions } = useAnnotator();
  createEffect(() => onCleanup(() => actions.addAnnotation(rect('late'))));
  return null;
};

describe('a write made while the tree is torn down', () => {
  const setup = () => {
    const store = createAnnotatorStore();
    const onAnnotationsChange = vi.fn();
    const heard = vi.fn();
    const stop = createRoot((d) => {
      createRenderEffect(() => heard(store.annotationState.changeCounter));
      return d;
    });
    disposers.push(stop);
    heard.mockClear();
    const view = () =>
      createComponent(AnnotatorProvider, {
        store,
        onAnnotationsChange,
        get children() {
          return createComponent(CommitsOnUnmount, {});
        },
      });
    const check = () => {
      expect(store.annotationState.byImage[img]?.[annId('late')]).toBeDefined();
      expect(heard).toHaveBeenCalledTimes(1);
      expect(onAnnotationsChange).not.toHaveBeenCalled();
    };
    return { view, check };
  };

  it('lands in the store, reaches the host, and not the callback: root disposal', () => {
    const { view, check } = setup();
    mount(view)();
    check();
  });
  it('the same when a <Show> hides it', () => {
    const { view, check } = setup();
    const [on, setOn] = createSignal(true);
    mount(() =>
      createComponent(Show, {
        get when() {
          return on();
        },
        get children() {
          return view();
        },
      } as never),
    );
    setOn(false);
    check();
  });
  it('the same when a transition replaces it', async () => {
    const { view, check } = setup();
    const [on, setOn] = createSignal(true);
    mount(() =>
      createComponent(Suspense, {
        get children() {
          return createComponent(Show, {
            get when() {
              return on();
            },
            get children() {
              return view();
            },
          } as never);
        },
      }),
    );
    await startTransition(() => setOn(false));
    await tick();
    check();
  });
});

/**
 * Why the store, not the provider, holds getInitialCellTransform. The draft has
 * a mounted provider lend its prop to the store, which means attach on mount,
 * detach on cleanup. A component's onCleanup is not a reliable "detach".
 */
it('a component onCleanup runs before a pending transition lands, in the production build only', async () => {
  const [on, setOn] = createSignal(true);
  let release!: () => void;
  const gate = new Promise<void>((r) => (release = r));
  let detached = false;
  const Old = () => (onCleanup(() => (detached = true)), 'old' as unknown as JSX.Element);
  const Slow = () => {
    const [data] = createResource(() => gate.then(() => 'new'));
    return createMemo(() => data()) as unknown as JSX.Element;
  };
  mount(() =>
    createComponent(Suspense, {
      get children() {
        return createComponent(Show, {
          get when() {
            return on();
          },
          get fallback() {
            return createComponent(Slow, {});
          },
          get children() {
            return createComponent(Old, {});
          },
        } as never);
      },
    }),
  );
  void startTransition(() => setOn(false));
  await tick();
  expect(container.textContent).toBe('old'); // still on screen, still usable
  expect(detached).toBe(process.env.EXPECT_SOLID_BUILD === 'prod');
  release();
  await tick();
  expect(container.textContent).toBe('new');
});

it('two providers on one store both handle a shortcut: one key press rotates twice', () => {
  const store = createAnnotatorStore();
  setUp(store);
  const two = () => [1, 2].map(() => createComponent(AnnotatorProvider, { store, children: null }));
  mount(() => two() as unknown as JSX.Element);
  window.dispatchEvent(
    new KeyboardEvent('keydown', {
      key: DEFAULT_KEYBOARD_SHORTCUTS.rotateCW,
      shiftKey: true,
      bubbles: true,
    }),
  );
  expect(store.uiState.cellTransforms[0]!.rotation).toBe(180);
});
