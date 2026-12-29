import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import {
  batch,
  createComponent,
  createEffect,
  createMemo,
  createRenderEffect,
  createResource,
  createRoot,
  createSignal,
  onCleanup,
  Show,
  startTransition,
  Suspense,
  untrack,
  type JSX,
} from 'solid-js';
import { createStore } from 'solid-js/store';
import { render } from 'solid-js/web';
import { createAnnotationId, type AnnotationId, type ToolType } from '@osdlabel/annotation';
import {
  createAnnotationContextId,
  type AnnotationContext,
  type CountScope,
} from '@osdlabel/annotation-context';
import { createImageId, type ImageId, type ImageSource } from '@osdlabel/viewer-api';
import {
  computeConstraintStatus,
  createAnnotationFromGeometry,
  DEFAULT_KEYBOARD_SHORTCUTS,
  type ConstraintStatus,
  type OsdAnnotation,
} from 'osdlabel';
import {
  AnnotatorProvider,
  useAnnotator,
  type AnnotatorProviderWithStoreProps,
} from '../../../src/state/annotator-context.js';
import {
  createAnnotatorStore,
  type AnnotatorActions,
  type AnnotatorStore,
} from '../../../src/state/annotator-store.js';

/**
 * A store the host creates and owns (#229): used with no annotator, shown by
 * one, and shown again by the next. Mirrored for React in
 * `packages/react/tests/unit/state/annotator-store.test.tsx`; what only Solid
 * has are owners and tracking scopes, and its three ways to unmount a tree. Run
 * against Solid's production build too, which cleans up in another order.
 */

// The grid mounts OSD viewers, which jsdom cannot host.
vi.mock('../../../src/components/GridView.js', () => ({ default: () => null }));
const { default: Annotator } = await import('../../../src/components/Annotator.js');

const imageId = createImageId('img1');
const image2 = createImageId('img2');
const contextId = createAnnotationContextId('ctx1');
const context2 = createAnnotationContextId('ctx2');
const images: readonly ImageSource[] = [{ id: imageId, tileSource: 'x.png' }];
const context = (id: string, maxCount?: number): AnnotationContext => ({
  id: createAnnotationContextId(id),
  label: id,
  tools: [
    { type: 'rectangle', ...(maxCount !== undefined ? { maxCount } : {}) },
    { type: 'circle' },
  ],
});
type Where = Partial<Pick<OsdAnnotation, 'imageId' | 'contextId'>>;
const rect = (id: string, where: Where = {}) =>
  createAnnotationFromGeometry(
    { type: 'rectangle', origin: { x: 0, y: 0 }, width: 10, height: 10, rotation: 0 },
    { id: createAnnotationId(id), imageId, contextId, toolType: 'rectangle', ...where },
  );
const circle = (id: string, where: Where = {}) =>
  createAnnotationFromGeometry(
    { type: 'circle', center: { x: 50, y: 50 }, radius: 10 },
    { id: createAnnotationId(id), imageId, contextId, toolType: 'circle', ...where },
  );
const byImage = (
  ...annotations: ReturnType<typeof rect>[]
): Record<ImageId, Record<AnnotationId, OsdAnnotation>> => ({
  [imageId]: Object.fromEntries(
    annotations.map((a): [string, OsdAnnotation] => [a.id, { ...a, createdAt: '', updatedAt: '' }]),
  ),
});

/** Tools as a host's own store holds them, whose fields its setter can reach. */
const hostTools = (
  maxCount: number,
): { type: ToolType; maxCount: number; countScope?: CountScope }[] => [
  { type: 'rectangle', maxCount },
  { type: 'circle', maxCount },
];

/** What a host with no annotator does to get a constraint status that says something. */
function setUp(store: AnnotatorStore, contexts = [context('ctx1', 2), context('ctx2')]): void {
  store.actions.setContexts(contexts);
  store.actions.setActiveContext(contexts[0]!.id);
  store.actions.assignImageToCell(0, imageId);
}
const ids = (store: AnnotatorStore) => Object.keys(store.annotationState.byImage[imageId] ?? {});
const json = (store: AnnotatorStore) =>
  JSON.stringify([store.annotationState, store.uiState, store.contextState]);
/** Lets the check for a second provider, a timer, run. */
const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 5));

let warn: MockInstance<typeof console.warn>;
let container: HTMLDivElement;
const warnings = () => warn.mock.calls.map((c) => String(c[0]));
const disposers: (() => void)[] = [];
const mount = (view: () => JSX.Element, into = container): (() => void) => {
  const dispose = render(view, into);
  disposers.push(dispose);
  return dispose;
};
beforeEach(() => {
  container = document.body.appendChild(document.createElement('div'));
  warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  for (const dispose of disposers.splice(0)) dispose();
  container.remove();
  warn.mockRestore();
});

type Value = ReturnType<typeof useAnnotator>;
/** A provider on `store` whose child hands its context value to `onChild`. */
const provider = (
  store: AnnotatorStore | (() => AnnotatorStore),
  onChild?: (value: Value) => JSX.Element | void,
  props: Partial<Omit<AnnotatorProviderWithStoreProps, 'store' | 'children'>> = {},
) =>
  createComponent(AnnotatorProvider, {
    ...props,
    get store() {
      return typeof store === 'function' ? store() : store;
    },
    get children() {
      return untrack(() => onChild?.(useAnnotator()) ?? null) as JSX.Element;
    },
  });
/** As `<Show when={when()}>` in JSX. */
const show = (when: () => unknown, children: () => JSX.Element) =>
  createComponent(Show, {
    get when() {
      return when();
    },
    get children() {
      return children();
    },
  } as Parameters<typeof Show>[0]);
const count = (store: Pick<AnnotatorStore, 'annotationState'>) =>
  createMemo(() => String(Object.keys(store.annotationState.byImage[imageId] ?? {}).length));

describe('a store with no provider', () => {
  it('starts empty, or with initialAnnotations', () => {
    expect(ids(createAnnotatorStore())).toEqual([]);
    expect(ids(createAnnotatorStore({ initialAnnotations: byImage(rect('a')) }))).toEqual(['a']);
  });

  it('reads, writes and enforces limits, with no owner and no warning', () => {
    const store = createAnnotatorStore({ initialAnnotations: byImage(rect('a')) });
    expect(Object.values(store.constraintStatus()).some((s) => s.enabled)).toBe(false);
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

  it('keeps the status equal to a fresh computation over random writes', () => {
    const store = createAnnotatorStore();
    // In Solid stores of the host's, which it writes with no action called.
    const [contexts, setContexts] = createStore([
      { ...context('ctx1', 3), tools: hostTools(3) },
      { ...context('ctx2', 2), tools: hostTools(2), imageIds: [image2] },
    ]);
    const [annotations, setAnnotations] = createStore(byImage(rect('x'), rect('y')));
    // An effect reading the status is told of every change of it.
    let followed: ConstraintStatus | undefined;
    disposers.push(
      createRoot((dispose) => {
        createEffect(() => (followed = store.constraintStatus()));
        return dispose;
      }),
    );
    let seed = 7;
    const random = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
    const pick = <T>(xs: readonly T[]): T => xs[random(xs.length)]!;
    const { actions } = store;
    for (let i = 0; i < 2000; i++) {
      const id = `r${random(8)}`;
      const image = pick([imageId, image2]);
      const where = { imageId: image, contextId: pick([contextId, context2]) };
      pick([
        () => actions.addAnnotation(pick([rect, circle])(id, where)),
        () => actions.deleteAnnotation(createAnnotationId(id), image),
        () => actions.convertAnnotation(createAnnotationId(id), image),
        () =>
          actions.updateAnnotation(createAnnotationId(id), image, {
            toolType: pick(['rectangle', 'circle', 'segmentationBrush'] as const),
          }),
        () => actions.loadAnnotations(pick([annotations, byImage(rect('x'), rect('y'))])),
        () =>
          setAnnotations(imageId, createAnnotationId(pick(['x', 'y'])), {
            toolType: pick(['rectangle', 'circle'] as const),
          }),
        () => setContexts(random(2), 'tools', random(2), { maxCount: 1 + random(3) }),
        () =>
          setContexts(random(2), 'tools', random(2), {
            countScope: pick(['per-image', 'global'] as const),
          }),
        () => setContexts(random(2), 'tools', pick([hostTools(2), hostTools(1).slice(1)])),
        () => setContexts(1, 'imageIds', pick([[image2], [imageId, image2], [imageId]])),
        () => actions.setContexts(pick([[...contexts], [contexts[0]!], []])),
        () => actions.setActiveContext(pick([contextId, context2, null])),
        () => actions.setGridDimensions(1 + random(2), 1),
        () => actions.setActiveCell(random(3)),
        () => actions.assignImageToCell(random(2), image),
        () => actions.unassignImageFromCell(random(2)),
        () => actions.setSelectedAnnotation(pick([createAnnotationId(id), null])),
      ])();
      const { contextState, annotationState, uiState } = store;
      const fresh = computeConstraintStatus(
        contextState,
        annotationState,
        uiState.gridAssignments[uiState.activeCellIndex],
        uiState.selectedAnnotationId,
      );
      expect(store.constraintStatus()).toEqual(fresh);
      expect(followed).toEqual(fresh);
    }
  });

  it('follows the selection: a mask selected at the limit of the brush keeps it enabled', () => {
    const store = createAnnotatorStore();
    setUp(store, [
      { ...context('ctx1'), tools: [{ type: 'segmentationBrush', maxCount: 1 }] },
      context('ctx2'),
    ]);
    store.actions.addAnnotation({
      ...rect('m'),
      toolType: 'segmentationBrush',
      geometry: { type: 'mask', origin: { x: 0, y: 0 }, width: 1, height: 1, pixelCount: 1 },
    });
    const seen: Record<'store' | 'provider', boolean[]> = { store: [], provider: [] };
    mount(() =>
      provider(store, ({ constraintStatus }) => {
        createEffect(() => {
          seen.provider.push(constraintStatus().segmentationBrush.enabled);
        });
        createEffect(() => {
          seen.store.push(store.constraintStatus().segmentationBrush.enabled);
        });
      }),
    );
    store.actions.setSelectedAnnotation(createAnnotationId('m'));
    expect(store.constraintStatus().segmentationBrush.enabled).toBe(true);
    store.actions.setSelectedAnnotation(null);
    expect(store.constraintStatus().segmentationBrush.enabled).toBe(false);
    expect(seen).toEqual({ store: [false, true, false], provider: [false, true, false] });
  });

  it('answers with the same status object until something it depends on changes', () => {
    const store = createAnnotatorStore();
    setUp(store);
    const status = store.constraintStatus();
    store.actions.setBrushRadius(99);
    store.actions.setActiveTool('rectangle');
    store.actions.rotateActiveImageCW();
    expect(store.constraintStatus()).toBe(status);
    store.actions.addAnnotation(rect('a'));
    expect(store.constraintStatus()).not.toBe(status);
  });

  it('re-runs a tracking scope that reads the status for the writes it depends on, only', () => {
    const store = createAnnotatorStore();
    setUp(store);
    const counts: number[] = [];
    disposers.push(
      createRoot((dispose) => {
        createEffect(() => void counts.push(store.constraintStatus().rectangle.currentCount));
        // A second reader finds the answer cached, and must be subscribed all the same.
        createEffect(() => void counts.push(store.constraintStatus().rectangle.currentCount));
        return dispose;
      }),
    );
    const runs = (write: (actions: AnnotatorActions) => void) => {
      counts.length = 0;
      write(store.actions);
      return [...counts];
    };
    expect(counts).toEqual([0, 0]);
    expect(runs((a) => a.addAnnotation(rect('a')))).toEqual([1, 1]);
    expect(runs((a) => a.setSelectedAnnotation(createAnnotationId('a')))).toEqual([1, 1]);
    expect(runs((a) => a.setActiveContext(context2))).toEqual([0, 0]);
    expect(runs((a) => a.setContexts([context('ctx2')]))).toEqual([0, 0]);
    expect(runs((a) => a.assignImageToCell(0, image2))).toEqual([0, 0]);

    expect(runs((a) => a.setBrushRadius(40))).toEqual([]);
    expect(runs((a) => a.setActiveTool('circle'))).toEqual([]);
    expect(runs((a) => a.rotateActiveImageCW())).toEqual([]);
    expect(runs((a) => a.setDisplayedContexts([contextId]))).toEqual([]);
    expect(runs((a) => a.assignImageToCell(3, imageId))).toEqual([]);
  });

  it('answers for the latest writes while a transition that made them is pending', async () => {
    const store = createAnnotatorStore();
    setUp(store, [
      { ...context('ctx1'), imageIds: [imageId] },
      { ...context('ctx2', 7), imageIds: [image2] },
    ]);
    // A tracked reader of both, so that the transition holds their old values back,
    // and a resource that keeps it pending.
    let release: (text: string) => void = () => {};
    const gate = new Promise<string>((resolve) => (release = resolve));
    mount(() =>
      createComponent(Suspense, {
        get children() {
          const [late] = createResource(
            () => store.contextState.activeContextId === context2,
            () => gate,
          );
          return createMemo(
            () => `${String(store.constraintStatus().rectangle.maxCount)} ${late() ?? ''}`,
          ) as unknown as JSX.Element;
        },
      }),
    );
    const shown = container.textContent;
    const done = startTransition(() => {
      store.actions.assignImageToCell(0, image2);
      store.actions.setActiveContext(context2);
    });
    await settle();
    expect(container.textContent).toBe(shown); // Still pending.
    expect(store.constraintStatus().rectangle).toEqual({
      enabled: true,
      currentCount: 0,
      maxCount: 7,
    });
    release('done');
    await done;
    expect(container.textContent).toBe('7 done');
  });

  it('outlives the component that made it and the one that read it first', () => {
    let store: AnnotatorStore | undefined;
    createRoot((dispose) => {
      store = createAnnotatorStore();
      setUp(store);
      createEffect(() => void store!.constraintStatus());
      dispose();
    });
    store!.actions.addAnnotation(rect('a'));
    store!.actions.addAnnotation(rect('b'));
    expect(store!.constraintStatus().rectangle.currentCount).toBe(2);
  });

  it('is not made again because the annotations it started from changed', () => {
    const [document, setDocument] = createStore(byImage(rect('a')));
    let made = 0;
    disposers.push(
      createRoot((dispose) => {
        createMemo(() => {
          made += 1;
          return createAnnotatorStore({ initialAnnotations: document });
        });
        return dispose;
      }),
    );
    setDocument(imageId, createAnnotationId('b'), { ...document[imageId]!['a' as AnnotationId]! });
    expect(made).toBe(1);
  });

  it('is followed from outside any component by a root of its own', () => {
    // The recipe in the guide, for code that would `subscribe` in React.
    const store = createAnnotatorStore({ initialAnnotations: byImage(rect('a')) });
    const saved: string[][] = [];
    const stop = createRoot((dispose) => {
      let savedCounter = untrack(() => store.annotationState.changeCounter);
      createEffect(() => {
        const { changeCounter } = store.annotationState;
        if (changeCounter === savedCounter) return;
        savedCounter = changeCounter;
        saved.push(untrack(() => ids(store)));
      });
      return dispose;
    });
    expect(saved).toEqual([]);
    store.actions.setActiveTool('rectangle');
    store.actions.addAnnotation(rect('b'));
    batch(() => {
      store.actions.addAnnotation(rect('c'));
      store.actions.addAnnotation(rect('d'));
    });
    expect(saved).toEqual([
      ['a', 'b'],
      ['a', 'b', 'c', 'd'],
    ]);
    stop();
    store.actions.addAnnotation(rect('e'));
    expect(saved).toHaveLength(2);
    expect(warn).not.toHaveBeenCalled();
  });

  it('runs every action, and none throws', () => {
    const a = createAnnotationId('a');
    const c = createAnnotationId('c');
    // Typed by the actions themselves, so a new one has to be listed here.
    const calls: { [K in keyof AnnotatorActions]: Parameters<AnnotatorActions[K]> } = {
      addAnnotation: [rect('n')],
      updateAnnotation: [a, imageId, { label: 'x' }],
      updateAnnotations: [imageId, [{ id: a, patch: { label: 'y' } }]],
      convertAnnotation: [c, imageId],
      deleteAnnotation: [createAnnotationId('n'), imageId],
      setActiveTool: ['circle'],
      setBrushRadius: [20],
      adjustBrushRadius: [1],
      setBrushErasing: [true],
      setActiveViewerControl: ['tone'],
      setGridDimensions: [2, 1],
      assignImageToCell: [1, image2],
      unassignImageFromCell: [1],
      setActiveCell: [0],
      setSelectedAnnotation: [a],
      setContexts: [[context('ctx1'), context('ctx2')]],
      setActiveContext: [contextId],
      setDisplayedContexts: [[context2]],
      rotateActiveImageCW: [],
      rotateActiveImageCCW: [],
      flipActiveImageH: [],
      flipActiveImageV: [],
      toggleActiveImageNegative: [],
      increaseActiveImageExposure: [],
      decreaseActiveImageExposure: [],
      setActiveImageExposure: [0.5],
      increaseActiveImageContrast: [],
      decreaseActiveImageContrast: [],
      setActiveImageContrast: [0.5],
      setCellTransform: [0, { rotation: 90 }],
      setActiveImageTransform: [{ rotation: 180 }],
      resetActiveImageView: [],
      loadAnnotations: [byImage(rect('z'))],
    };
    const store = createAnnotatorStore({ initialAnnotations: byImage(rect('a'), circle('c')) });
    setUp(store, [context('ctx1')]);
    expect(Object.keys(calls).sort()).toEqual(Object.keys(store.actions).sort());
    for (const [name, args] of Object.entries(calls)) {
      const action = store.actions[name as keyof AnnotatorActions] as (...a: unknown[]) => void;
      const before = json(store);
      if (name === 'resetActiveImageView') store.actions.setCellTransform(0, { rotation: 90 });
      expect(() => action(...args), name).not.toThrow();
      // Each of them wrote something, but for the two that find nothing to change.
      if (name !== 'setActiveCell' && name !== 'setActiveContext') {
        expect(json(store), name).not.toBe(before);
      }
    }
    expect(ids(store)).toEqual(['z']);
    expect(warn).not.toHaveBeenCalled();
  });

  it('applies the getInitialCellTransform of the store, with and without a provider', () => {
    let rotation = 90;
    const store = createAnnotatorStore({ getInitialCellTransform: () => ({ rotation }) });
    store.actions.assignImageToCell(0, imageId);
    expect(store.uiState.cellTransforms[0]!.rotation).toBe(90);
    let value: Value | undefined;
    mount(() => provider(store, (v) => void (value = v)));
    expect(value!.activeInitialCellTransform.rotation).toBe(90);
    rotation = 180;
    store.actions.resetActiveImageView();
    expect(store.uiState.cellTransforms[0]!.rotation).toBe(180);
    expect(value!.activeInitialCellTransform.rotation).toBe(180);
  });

  it('is left as it is in a Solid store', () => {
    const store = createAnnotatorStore();
    const [host] = createStore({ annotator: store });
    expect(host.annotator).toBe(store);
  });
});

describe('a store given to a provider', () => {
  it('is the state useAnnotator returns, and outside writes reach both sides, once each', () => {
    const store = createAnnotatorStore();
    setUp(store);
    let value: Value | undefined;
    mount(
      () =>
        [
          createMemo(() => String(store.constraintStatus().rectangle.currentCount)),
          provider(store, (v) => {
            value = v;
            return count(v) as unknown as JSX.Element;
          }),
        ] as unknown as JSX.Element,
    );
    expect(value!.actions).toBe(store.actions);
    store.actions.addAnnotation(rect('a'));
    expect(container.textContent).toBe('11');
    value!.actions.addAnnotation(rect('b'));
    expect(container.textContent).toBe('22');
    expect(value!.constraintStatus()).toEqual(store.constraintStatus());
    expect(warnings()).toEqual([]);
  });

  it('ignores a changed store, with one warning', () => {
    const [one, two, three] = [
      createAnnotatorStore(),
      createAnnotatorStore(),
      createAnnotatorStore(),
    ];
    const [store, setStore] = createSignal(one);
    let actions: AnnotatorActions | undefined;
    mount(() => provider(store, (v) => void ({ actions } = v)));
    expect(warnings()).toEqual([]);
    setStore(two);
    setStore(one);
    setStore(three);
    expect(actions).toBe(one.actions);
    expect(warnings()).toEqual([expect.stringContaining('`store` that changes after mounting')]);
  });

  it('takes the first of the stores an inline expression makes, and warns', () => {
    const made: AnnotatorStore[] = [];
    let actions: AnnotatorActions | undefined;
    // `store={createAnnotatorStore()}` compiles to a getter, run on each read.
    mount(() =>
      provider(
        () => {
          const store = createAnnotatorStore();
          made.push(store);
          return store;
        },
        (v) => void ({ actions } = v),
      ),
    );
    expect(actions).toBe(made[0]!.actions);
    // Once for the provider, and once for the check that warns.
    expect(made).toHaveLength(2);
    expect(warnings()).toEqual([expect.stringContaining('`store` that changes after mounting')]);
  });

  it('wins over initialAnnotations and getInitialCellTransform, with one warning', () => {
    const store = createAnnotatorStore();
    // What TypeScript refuses, as a JavaScript host would write it.
    const props = {
      store,
      initialAnnotations: byImage(rect('a')),
      getInitialCellTransform: () => ({ rotation: 90 }),
      children: null,
    } as unknown as AnnotatorProviderWithStoreProps;
    mount(() => createComponent(AnnotatorProvider, props));
    store.actions.assignImageToCell(0, imageId);
    expect(ids(store)).toEqual([]);
    expect(store.uiState.cellTransforms[0]?.rotation ?? 0).toBe(0);
    expect(warnings()).toEqual([expect.stringContaining('Pass them to createAnnotatorStore()')]);
  });

  it('is refused unless createAnnotatorStore made it, naming the fix', () => {
    const react = { getSnapshot() {}, subscribe() {}, getConstraintStatus() {}, actions: {} };
    // Falsy ones too, as `store={count() && store}` would pass; null is no store.
    for (const store of [react, { ...createAnnotatorStore() }, {}, 0, '']) {
      const mountIt = () =>
        createRoot((dispose) => {
          try {
            provider(store as unknown as AnnotatorStore);
          } finally {
            dispose();
          }
        });
      expect(mountIt).toThrow(TypeError);
      expect(mountIt).toThrow(/createAnnotatorStore\(\) from @osdlabel\/solid/);
    }
  });

  it('warns when two providers show it at once, not when one replaces the other', async () => {
    const store = createAnnotatorStore();
    const [key, setKey] = createSignal(1);
    mount(() =>
      createComponent(Suspense, {
        get children() {
          return createComponent(Show, {
            get when() {
              return key();
            },
            keyed: true,
            // The function form of a keyed <Show>: a new provider per key.
            children: ((_key: number) => provider(store)) as unknown as JSX.Element,
          });
        },
      }),
    );
    setKey(2);
    await settle();
    await startTransition(() => void setKey(3));
    await settle();
    expect(warnings()).toEqual([]);
    mount(() => provider(store), document.createElement('div'));
    await settle();
    expect(warnings()).toEqual([expect.stringContaining('two annotators at once')]);
  });

  it('is written twice by one key press when two providers show it, as the warning says', () => {
    const store = createAnnotatorStore();
    setUp(store);
    mount(() => [provider(store), provider(store)] as unknown as JSX.Element);
    window.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: DEFAULT_KEYBOARD_SHORTCUTS.rotateCW,
        shiftKey: true,
        bubbles: true,
      }),
    );
    expect(store.uiState.cellTransforms[0]!.rotation).toBe(180);
  });
});

describe('remounting <Annotator> on the same store', () => {
  type Props = Partial<Omit<Parameters<typeof Annotator>[0], 'store'>>;
  /** Mounts an annotator on `store`. `props` is merged as `{...props}` in JSX, keeping getters. */
  const showOn = (store: AnnotatorStore, props: Props = {}) =>
    mount(() =>
      createComponent(
        Annotator,
        Object.defineProperties(
          {
            images,
            contexts: [context('ctx1', 2), context('ctx2')],
            showFilmstrip: false,
            store,
          },
          Object.getOwnPropertyDescriptors(props),
        ),
      ),
    );

  it('keeps everything, given new but equal contexts', () => {
    const store = createAnnotatorStore();
    const unmount = showOn(store);
    const { actions } = store;
    actions.setGridDimensions(2, 1);
    actions.assignImageToCell(1, imageId);
    actions.setActiveCell(1);
    actions.rotateActiveImageCW();
    actions.addAnnotation(rect('a'));
    actions.setSelectedAnnotation(createAnnotationId('a'));
    actions.setActiveContext(context2);
    actions.setActiveTool('circle');
    actions.setBrushRadius(33);
    actions.setBrushErasing(true);
    actions.setDisplayedContexts([contextId]);
    const before = json(store);
    unmount();
    expect(json(store)).toBe(before);
    showOn(store);
    expect(json(store)).toBe(before);
    expect(store.uiState).toMatchObject({
      activeCellIndex: 1,
      activeTool: 'circle',
      brushRadius: 33,
      brushErasing: true,
      selectedAnnotationId: 'a',
    });
    expect(warnings()).toEqual([]);
  });

  it('shows a write made while it was unmounted', () => {
    const store = createAnnotatorStore();
    showOn(store)();
    store.actions.addAnnotation(rect('a'));
    showOn(store, {
      get providerChildren() {
        const b = document.createElement('b');
        const text = count(untrack(useAnnotator));
        createRenderEffect(() => (b.textContent = text()));
        return b;
      },
    });
    expect(container.querySelector('b')!.textContent).toBe('1');
  });

  it('activates the first context when the active one is gone, and none without contexts', () => {
    const store = createAnnotatorStore();
    const active = () => store.contextState.activeContextId;
    showOn(store)();
    expect(active()).toBe('ctx1');
    store.actions.setActiveContext(context2);
    showOn(store, { contexts: [context('ctx3'), context('ctx1')] })();
    expect(active()).toBe('ctx3');
    showOn(store, { contexts: [] })();
    expect(active()).toBeNull();
  });

  it('leaves the displayed contexts alone until the prop is passed, then follows it', () => {
    const store = createAnnotatorStore();
    const displayed = () => store.contextState.displayedContextIds;
    store.actions.setDisplayedContexts([contextId]);
    const [passed, setPassed] = createSignal<(typeof contextId)[] | undefined>(undefined);
    showOn(store, {
      get displayedContextIds() {
        return passed();
      },
    });
    expect(displayed()).toEqual(['ctx1']);
    setPassed([context2]);
    expect(displayed()).toEqual(['ctx2']);
    setPassed(undefined);
    expect(displayed()).toEqual([]);
  });

  it('calls onAnnotationsChange only for writes made while mounted', () => {
    const store = createAnnotatorStore({ initialAnnotations: byImage(rect('a')) });
    const counts: number[] = [];
    const props: Props = { onAnnotationsChange: (all) => void counts.push(all.length) };
    const unmount = showOn(store, props);
    expect(counts).toEqual([]);
    store.actions.addAnnotation(rect('b'));
    expect(counts).toEqual([2]);
    unmount();
    store.actions.addAnnotation(rect('c'));
    showOn(store, props);
    expect(counts).toEqual([2]);
    store.actions.addAnnotation(rect('d'));
    expect(counts).toEqual([2, 4]);
  });

  it('calls onConstraintChange once after each mount, and not while unmounted', async () => {
    const store = createAnnotatorStore();
    store.actions.assignImageToCell(0, imageId);
    const counts: number[] = [];
    const props: Props = {
      onConstraintChange: (status: ConstraintStatus) =>
        void counts.push(status.rectangle.currentCount),
    };
    const unmount = showOn(store, props);
    await Promise.resolve();
    expect(counts).toEqual([0]);
    store.actions.addAnnotation(rect('a'));
    expect(counts).toEqual([0, 1]);
    unmount();
    store.actions.addAnnotation(rect('b'));
    expect(counts).toEqual([0, 1]);
    showOn(store, props);
    await Promise.resolve();
    expect(counts).toEqual([0, 1, 2]);
  });

  describe('gives a write made during the unmount to the store and its readers, not the callbacks', () => {
    async function setUpUnmount() {
      const store = createAnnotatorStore();
      setUp(store);
      const heard = vi.fn();
      disposers.push(
        createRoot((dispose) => {
          createRenderEffect(() => heard(store.annotationState.changeCounter));
          return dispose;
        }),
      );
      const onAnnotationsChange = vi.fn();
      const onConstraintChange = vi.fn();
      const view = () =>
        provider(
          store,
          ({ actions }) => {
            createEffect(() => onCleanup(() => actions.addAnnotation(rect('late'))));
          },
          { onAnnotationsChange, onConstraintChange },
        );
      const check = () => {
        expect(ids(store)).toEqual(['late']);
        expect(heard).toHaveBeenCalledTimes(1);
        expect(onAnnotationsChange).not.toHaveBeenCalled();
        expect(onConstraintChange).not.toHaveBeenCalled();
      };
      /** After the mount's own call of `onConstraintChange`. */
      const mounted = async () => {
        await settle();
        expect(onConstraintChange).toHaveBeenCalledTimes(1);
        onConstraintChange.mockClear();
        heard.mockClear();
      };
      return { view, mounted, check };
    }

    it('when the root is disposed', async () => {
      const { view, mounted, check } = await setUpUnmount();
      const unmount = mount(view);
      await mounted();
      unmount();
      check();
    });

    it('when a <Show> hides it', async () => {
      const { view, mounted, check } = await setUpUnmount();
      const [on, setOn] = createSignal(true);
      mount(() => show(on, view));
      await mounted();
      setOn(false);
      check();
    });

    it('when a transition removes it', async () => {
      const { view, mounted, check } = await setUpUnmount();
      const [on, setOn] = createSignal(true);
      mount(() =>
        createComponent(Suspense, {
          get children() {
            return show(on, view);
          },
        }),
      );
      await mounted();
      await startTransition(() => void setOn(false));
      await settle();
      check();
    });
  });
});
