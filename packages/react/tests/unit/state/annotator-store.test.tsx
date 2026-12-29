import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import {
  act,
  Activity,
  startTransition,
  StrictMode,
  Suspense,
  use,
  useEffect,
  useLayoutEffect,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import { createRoot, hydrateRoot } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { produce } from 'immer';
import { createAnnotationId } from '@osdlabel/annotation';
import { createAnnotationContextId, type AnnotationContext } from '@osdlabel/annotation-context';
import { createImageId, type ImageSource } from '@osdlabel/viewer-api';
import {
  computeConstraintStatus,
  DEFAULT_KEYBOARD_SHORTCUTS,
  type ConstraintStatus,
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
import { byImage, circle, contextId, imageId, rect } from '../fixtures.js';
import { mount, unmountAll, type Mounted } from '../mount.js';

/**
 * A store the host creates and owns (#229): used with no annotator, shown by
 * one, and shown again by the next. Mirrored for Solid in
 * `packages/solid/tests/unit/state/annotator-store.test.ts`, except for what
 * only React has: `<StrictMode>`, `<Suspense>`, `<Activity>`, transitions,
 * writes from effects and from render, and hydration.
 */

// The grid mounts OSD viewers, which jsdom cannot host.
vi.mock('../../../src/components/GridView.js', () => ({ default: () => null }));
const { default: Annotator } = await import('../../../src/components/Annotator.js');

const image2 = createImageId('img2');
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

/** What a host with no annotator does to get a constraint status that says something. */
function setUp(store: AnnotatorStore, contexts = [context('ctx1', 2), context('ctx2')]): void {
  store.actions.setContexts(contexts);
  store.actions.setActiveContext(contexts[0]!.id);
  store.actions.assignImageToCell(0, imageId);
}
const state = (store: AnnotatorStore) => store.getSnapshot();
const ids = (store: AnnotatorStore) =>
  Object.keys(state(store).annotationState.byImage[imageId] ?? {});
/** Lets the check for a second provider, a timer, run. */
const settle = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 5)));

let warn: MockInstance<typeof console.warn>;
let error: MockInstance<typeof console.error>;
const warnings = () => warn.mock.calls.map((c) => String(c[0]));
const errors = () => error.mock.calls.map((c) => c.map(String).join(' '));
beforeEach(() => {
  warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  error = vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  unmountAll();
  warn.mockRestore();
  error.mockRestore();
});

/** Host chrome outside the annotator. */
const Header = ({ store }: { store: AnnotatorStore }) => {
  const status = useSyncExternalStore(
    store.subscribe,
    store.getConstraintStatus,
    store.getConstraintStatus,
  );
  return <p>{status.rectangle.currentCount}</p>;
};
const Inner = () => (
  <b>{Object.keys(useAnnotator().annotationState.byImage[imageId] ?? {}).length}</b>
);

describe('a store with no provider', () => {
  it('starts empty, or with initialAnnotations', () => {
    expect(ids(createAnnotatorStore())).toEqual([]);
    expect(ids(createAnnotatorStore({ initialAnnotations: byImage(rect('a')) }))).toEqual(['a']);
  });

  it('reads, writes and enforces limits', () => {
    const store = createAnnotatorStore({ initialAnnotations: byImage(rect('a')) });
    expect(Object.values(store.getConstraintStatus()).some((s) => s.enabled)).toBe(false);
    setUp(store);
    expect(store.getConstraintStatus().rectangle).toEqual({
      enabled: true,
      currentCount: 1,
      maxCount: 2,
    });
    store.actions.addAnnotation(rect('b'));
    expect(store.getConstraintStatus().rectangle).toEqual({
      enabled: false,
      currentCount: 2,
      maxCount: 2,
    });
    expect(warn).not.toHaveBeenCalled();
  });

  it('keeps the status equal to a fresh computation over random writes', () => {
    const store = createAnnotatorStore();
    const contexts = [context('ctx1', 3), { ...context('ctx2', 2), imageIds: [image2] }];
    let seed = 7;
    const random = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
    const pick = <T,>(xs: readonly T[]): T => xs[random(xs.length)]!;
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
        () => actions.loadAnnotations(byImage(rect('x'), rect('y'))),
        () => actions.setContexts(pick([contexts, [contexts[0]!], []])),
        () => actions.setActiveContext(pick([contextId, context2, null])),
        () => actions.setGridDimensions(1 + random(2), 1),
        () => actions.setActiveCell(random(3)),
        () => actions.assignImageToCell(random(2), image),
        () => actions.unassignImageFromCell(random(2)),
        () => actions.setSelectedAnnotation(pick([createAnnotationId(id), null])),
      ])();
      const { contextState, annotationState, uiState } = state(store);
      expect(store.getConstraintStatus()).toEqual(
        computeConstraintStatus(
          contextState,
          annotationState,
          uiState.gridAssignments[uiState.activeCellIndex],
          uiState.selectedAnnotationId,
        ),
      );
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
    const enabled = () => store.getConstraintStatus().segmentationBrush.enabled;
    const seen: boolean[] = [];
    const Probe = () => {
      seen.push(useAnnotator().constraintStatus.segmentationBrush.enabled);
      return null;
    };
    mount(
      <AnnotatorProvider store={store}>
        <Probe />
      </AnnotatorProvider>,
    );
    expect(enabled()).toBe(false);
    act(() => store.actions.setSelectedAnnotation(createAnnotationId('m')));
    expect(enabled()).toBe(true);
    act(() => store.actions.setSelectedAnnotation(null));
    expect(enabled()).toBe(false);
    expect(seen).toEqual([false, true, false]);
  });

  it('answers with the same status object until something it depends on changes', () => {
    const store = createAnnotatorStore();
    setUp(store);
    const status = store.getConstraintStatus();
    store.actions.setBrushRadius(99);
    store.actions.setActiveTool('rectangle');
    store.actions.rotateActiveImageCW();
    expect(store.getConstraintStatus()).toBe(status);
    store.actions.addAnnotation(rect('a'));
    expect(store.getConstraintStatus()).not.toBe(status);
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
      const before = state(store);
      if (name === 'resetActiveImageView') store.actions.setCellTransform(0, { rotation: 90 });
      expect(() => action(...args), name).not.toThrow();
      // Each of them wrote something, but for the two that find nothing to change.
      if (name !== 'setActiveCell' && name !== 'setActiveContext') {
        expect(state(store), name).not.toBe(before);
      }
    }
    expect(ids(store)).toEqual(['z']);
    expect(warn).not.toHaveBeenCalled();
  });

  it('applies the getInitialCellTransform of the store, with and without a provider', () => {
    let rotation = 90;
    const store = createAnnotatorStore({ getInitialCellTransform: () => ({ rotation }) });
    store.actions.assignImageToCell(0, imageId);
    expect(state(store).uiState.cellTransforms[0]!.rotation).toBe(90);
    let initial: number | undefined;
    const Probe = () => {
      initial = useAnnotator().activeInitialCellTransform.rotation;
      return null;
    };
    mount(
      <AnnotatorProvider store={store}>
        <Probe />
      </AnnotatorProvider>,
    );
    expect(initial).toBe(90);
    rotation = 180;
    act(() => store.actions.resetActiveImageView());
    expect(state(store).uiState.cellTransforms[0]!.rotation).toBe(180);
    expect(initial).toBe(180);
  });

  it('is left as it is in Immer state', () => {
    const store = createAnnotatorStore();
    const next = produce({ annotator: store, n: 0 }, (draft) => {
      draft.n = 1;
    });
    expect(next.annotator).toBe(store);
  });
});

describe('a store given to a provider', () => {
  it('is the state useAnnotator returns, and outside writes reach both sides, once each', () => {
    const store = createAnnotatorStore();
    setUp(store);
    let value: ReturnType<typeof useAnnotator> | undefined;
    const Probe = () => {
      value = useAnnotator();
      return null;
    };
    const m = mount(
      <StrictMode>
        <Header store={store} />
        <AnnotatorProvider store={store}>
          <Inner />
          <Probe />
        </AnnotatorProvider>
      </StrictMode>,
    );
    expect(value!.actions).toBe(store.actions);
    act(() => store.actions.addAnnotation(rect('a')));
    expect(m.container.textContent).toBe('11');
    act(() => value!.actions.addAnnotation(rect('b')));
    expect(m.container.textContent).toBe('22');
    expect(value!.constraintStatus).toBe(store.getConstraintStatus());
    expect(warnings()).toEqual([]);
    expect(errors()).toEqual([]);
  });

  it('ignores a changed store, with one warning', () => {
    const [one, two, three] = [
      createAnnotatorStore(),
      createAnnotatorStore(),
      createAnnotatorStore(),
    ];
    let actions: AnnotatorActions | undefined;
    const Probe = () => {
      ({ actions } = useAnnotator());
      return null;
    };
    const tree = (store: AnnotatorStore) => (
      <StrictMode>
        <AnnotatorProvider store={store}>
          <Probe />
        </AnnotatorProvider>
      </StrictMode>
    );
    const m = mount(tree(one));
    expect(warnings()).toEqual([]);
    m.rerender(tree(two));
    m.rerender(tree(one));
    m.rerender(tree(three));
    expect(actions).toBe(one.actions);
    expect(warnings()).toEqual([expect.stringContaining('`store` that changes after mounting')]);
  });

  it('takes the first of the stores an inline expression makes, and warns', () => {
    const made: AnnotatorStore[] = [];
    let actions: AnnotatorActions | undefined;
    const Probe = () => {
      ({ actions } = useAnnotator());
      return null;
    };
    const App = () => {
      const store = createAnnotatorStore();
      made.push(store);
      return (
        <AnnotatorProvider store={store}>
          <Probe />
        </AnnotatorProvider>
      );
    };
    const m = mount(<App />);
    m.rerender(<App />);
    expect(actions).toBe(made[0]!.actions);
    expect(warnings()).toEqual([expect.stringContaining('`store` that changes after mounting')]);
  });

  it('wins over initialAnnotations and getInitialCellTransform, with one warning', () => {
    const store = createAnnotatorStore();
    // What TypeScript refuses, as a JavaScript host would write it.
    const props = {
      store,
      initialAnnotations: byImage(rect('a')),
      getInitialCellTransform: () => ({ rotation: 90 }),
    } as unknown as AnnotatorProviderWithStoreProps;
    const tree = (
      <StrictMode>
        <AnnotatorProvider {...props}>{null}</AnnotatorProvider>
      </StrictMode>
    );
    mount(tree).rerender(tree);
    act(() => store.actions.assignImageToCell(0, imageId));
    expect(ids(store)).toEqual([]);
    expect(state(store).uiState.cellTransforms[0]?.rotation ?? 0).toBe(0);
    expect(warnings()).toEqual([expect.stringContaining('Pass them to createAnnotatorStore()')]);
  });

  it('is refused unless createAnnotatorStore made it, naming the fix', () => {
    const solid = {
      annotationState: {},
      uiState: {},
      contextState: {},
      constraintStatus() {},
      actions: {},
    };
    // Falsy ones too, as `store={count && store}` would pass; null is no store.
    for (const store of [solid, { ...createAnnotatorStore() }, {}, 0, '']) {
      const render = () =>
        renderToString(
          <AnnotatorProvider store={store as unknown as AnnotatorStore}>{null}</AnnotatorProvider>,
        );
      expect(render).toThrow(TypeError);
      expect(render).toThrow(/createAnnotatorStore\(\) from @osdlabel\/react/);
    }
  });

  it('warns when two providers show it at once, not when one replaces the other', async () => {
    const store = createAnnotatorStore();
    const provider = (key: string) => (
      <AnnotatorProvider key={key} store={store}>
        {null}
      </AnnotatorProvider>
    );
    const m = mount(<StrictMode>{provider('1')}</StrictMode>);
    m.rerender(<StrictMode>{provider('2')}</StrictMode>);
    await settle();
    m.unmount();
    const again = mount(provider('3'));
    act(() => startTransition(() => again.rerender(provider('4'))));
    await settle();
    expect(warnings()).toEqual([]);
    again.rerender([provider('4'), provider('5')]);
    await settle();
    expect(warnings()).toEqual([expect.stringContaining('two annotators at once')]);
  });

  it('is written twice by one key press when two providers show it, as the warning says', () => {
    const store = createAnnotatorStore();
    setUp(store);
    mount(
      <>
        <AnnotatorProvider store={store}>{null}</AnnotatorProvider>
        <AnnotatorProvider store={store}>{null}</AnnotatorProvider>
      </>,
    );
    act(() => {
      window.dispatchEvent(
        new KeyboardEvent('keydown', {
          key: DEFAULT_KEYBOARD_SHORTCUTS.rotateCW,
          shiftKey: true,
          bubbles: true,
        }),
      );
    });
    expect(state(store).uiState.cellTransforms[0]!.rotation).toBe(180);
  });
});

describe('remounting <Annotator> on the same store', () => {
  type Props = Partial<Omit<Parameters<typeof Annotator>[0], 'store'>>;
  const tree = (store: AnnotatorStore, props: Props = {}) => (
    <Annotator
      images={images}
      contexts={[context('ctx1', 2), context('ctx2')]}
      showFilmstrip={false}
      {...(props as object)}
      store={store}
    />
  );
  const show = (store: AnnotatorStore, props: Props = {}): Mounted => mount(tree(store, props));

  it('keeps everything, given new but equal contexts', () => {
    const store = createAnnotatorStore();
    const m = show(store);
    const { actions } = store;
    act(() => {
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
    });
    const before = JSON.stringify(state(store));
    m.unmount();
    expect(JSON.stringify(state(store))).toBe(before);
    show(store);
    expect(JSON.stringify(state(store))).toBe(before);
    expect(state(store).uiState).toMatchObject({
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
    show(store).unmount();
    store.actions.addAnnotation(rect('a'));
    const m = show(store, { providerChildren: <Inner /> });
    expect(m.container.querySelector('b')!.textContent).toBe('1');
  });

  it('activates the first context when the active one is gone, and none without contexts', () => {
    const store = createAnnotatorStore();
    const active = () => state(store).contextState.activeContextId;
    show(store).unmount();
    expect(active()).toBe('ctx1');
    store.actions.setActiveContext(context2);
    show(store, { contexts: [context('ctx3'), context('ctx1')] }).unmount();
    expect(active()).toBe('ctx3');
    show(store, { contexts: [] }).unmount();
    expect(active()).toBeNull();
  });

  it('leaves the displayed contexts alone until the prop is passed, then follows it', () => {
    const store = createAnnotatorStore();
    const displayed = () => state(store).contextState.displayedContextIds;
    store.actions.setDisplayedContexts([contextId]);
    const m = show(store);
    expect(displayed()).toEqual(['ctx1']);
    m.rerender(tree(store, { displayedContextIds: [context2] }));
    expect(displayed()).toEqual(['ctx2']);
    m.rerender(tree(store));
    expect(displayed()).toEqual([]);
  });

  it('calls onAnnotationsChange only for writes made while mounted', () => {
    const store = createAnnotatorStore({ initialAnnotations: byImage(rect('a')) });
    const counts: number[] = [];
    const props: Props = { onAnnotationsChange: (all) => void counts.push(all.length) };
    const m = show(store, props);
    expect(counts).toEqual([]);
    act(() => store.actions.addAnnotation(rect('b')));
    expect(counts).toEqual([2]);
    m.unmount();
    store.actions.addAnnotation(rect('c'));
    show(store, props);
    expect(counts).toEqual([2]);
    act(() => store.actions.addAnnotation(rect('d')));
    expect(counts).toEqual([2, 4]);
  });

  it('calls onConstraintChange once after each mount, and not while unmounted', () => {
    const store = createAnnotatorStore();
    store.actions.assignImageToCell(0, imageId);
    const counts: number[] = [];
    const props: Props = {
      onConstraintChange: (status: ConstraintStatus) =>
        void counts.push(status.rectangle.currentCount),
    };
    const m = show(store, props);
    expect(counts).toEqual([0]);
    act(() => store.actions.addAnnotation(rect('a')));
    expect(counts).toEqual([0, 1]);
    m.unmount();
    store.actions.addAnnotation(rect('b'));
    expect(counts).toEqual([0, 1]);
    show(store, props);
    expect(counts).toEqual([0, 1, 2]);
  });

  it('gives a write made during the unmount to the store and its listeners, not the callbacks', () => {
    const store = createAnnotatorStore();
    setUp(store);
    const onAnnotationsChange = vi.fn();
    const onConstraintChange = vi.fn();
    const WritesOnUnmount = () => {
      const { actions } = useAnnotator();
      useEffect(() => () => actions.addAnnotation(rect('late')), [actions]);
      return null;
    };
    const m = mount(
      <AnnotatorProvider
        store={store}
        onAnnotationsChange={onAnnotationsChange}
        onConstraintChange={onConstraintChange}
      >
        <WritesOnUnmount />
      </AnnotatorProvider>,
    );
    onConstraintChange.mockClear();
    const heard = vi.fn();
    store.subscribe(heard);
    m.unmount();
    expect(ids(store)).toEqual(['late']);
    expect(heard).toHaveBeenCalledTimes(1);
    expect(onAnnotationsChange).not.toHaveBeenCalled();
    expect(onConstraintChange).not.toHaveBeenCalled();
  });
});

describe('React scheduling', () => {
  it('commits no torn frame when a write lands inside a yielding transition', async () => {
    const store = createAnnotatorStore();
    setUp(store);
    const frames = new Set<string>();
    let slow = false;
    let wrote = false;
    const Leaf = ({ i }: { i: number }) => {
      const n = Object.keys(useAnnotator().annotationState.byImage[imageId] ?? {}).length;
      if (slow) {
        const end = performance.now() + 3;
        while (performance.now() < end);
        if (i === 5 && !wrote) {
          wrote = true;
          // Lands between two slices of this render, as a websocket message would.
          queueMicrotask(() => store.actions.addAnnotation(rect('ws')));
        }
      }
      return <i>{n}</i>;
    };
    let go: (n: number) => void = () => {};
    const div = document.createElement('div');
    const App = () => {
      const [k, setK] = useState(0);
      go = setK;
      useLayoutEffect(() => {
        frames.add(div.textContent ?? '');
      });
      return (
        <AnnotatorProvider store={store}>
          <Header store={store} />
          {Array.from({ length: 30 }, (_, i) => (
            <Leaf key={`${k}-${i}`} i={i} />
          ))}
        </AnnotatorProvider>
      );
    };
    const root = createRoot(div);
    await act(async () => root.render(<App />));
    const env = globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean };
    const observer = new MutationObserver(() => frames.add(div.textContent ?? ''));
    try {
      env.IS_REACT_ACT_ENVIRONMENT = false; // The real scheduler, so the render yields.
      slow = true;
      observer.observe(div, { childList: true, subtree: true, characterData: true });
      startTransition(() => go(1));
      await vi.waitFor(() => expect(div.textContent).toBe('1'.repeat(31)), 5000);
    } finally {
      env.IS_REACT_ACT_ENVIRONMENT = true;
      observer.disconnect();
    }
    expect(wrote).toBe(true);
    for (const frame of frames) expect(new Set(frame).size, frame).toBe(1);
    await act(async () => root.unmount());
  });

  it("takes writes from another component's effect, and React objects to one from its render", () => {
    const store = createAnnotatorStore();
    setUp(store);
    const InEffect = () => {
      useEffect(() => store.actions.addAnnotation(rect('e')), []);
      return null;
    };
    const annotator = (
      <AnnotatorProvider store={store}>
        <Inner />
      </AnnotatorProvider>
    );
    const m = mount([<div key="a">{annotator}</div>, <InEffect key="e" />]);
    expect(m.container.textContent).toBe('1');
    expect(errors()).toEqual([]);

    let done = false;
    const InRender = () => {
      if (!done) {
        done = true;
        store.actions.addAnnotation(rect('r'));
      }
      return null;
    };
    m.rerender([<div key="a">{annotator}</div>, <InEffect key="e" />, <InRender key="r" />]);
    expect(m.container.textContent).toBe('2');
    expect(errors().join()).toContain('Cannot update a component');
  });

  it('keeps the state when a <Suspense> above hides the tree and shows it again', async () => {
    const store = createAnnotatorStore();
    setUp(store);
    let release: (text: string) => void = () => {};
    const gate = new Promise<string>((resolve) => (release = resolve));
    const Late = ({ on }: { on: boolean }) => (on ? <>{use(gate)}</> : null);
    const tree = (on: boolean) => (
      <Suspense fallback="wait">
        <AnnotatorProvider store={store}>
          <Inner />
        </AnnotatorProvider>
        <Late on={on} />
      </Suspense>
    );
    const m = mount(tree(false));
    await act(async () => m.rerender(tree(true)));
    expect(m.container.textContent).toContain('wait');
    await act(async () => store.actions.addAnnotation(rect('a')));
    await act(async () => release('!'));
    await settle();
    expect(m.container.textContent).toBe('1!');
    expect(warnings()).toEqual([]);
  });

  it('keeps the active context over an <Activity> hidden and shown, and catches up', async () => {
    const store = createAnnotatorStore();
    const onAnnotationsChange = vi.fn();
    const tree = (mode: 'visible' | 'hidden') => (
      <Activity mode={mode}>
        <Annotator
          images={images}
          contexts={[context('ctx1'), context('ctx2')]}
          store={store}
          showFilmstrip={false}
          onAnnotationsChange={onAnnotationsChange}
          providerChildren={<Inner />}
        />
      </Activity>
    );
    const m = mount(tree('visible'));
    act(() => store.actions.setActiveContext(context2));
    m.rerender(tree('hidden'));
    act(() => store.actions.addAnnotation(rect('a')));
    expect(onAnnotationsChange).not.toHaveBeenCalled();
    m.rerender(tree('visible'));
    expect(state(store).contextState.activeContextId).toBe('ctx2');
    expect(m.container.querySelector('b')!.textContent).toBe('1');
    // Hidden, the annotator stays mounted, so unlike a remount it reports this.
    expect(onAnnotationsChange).toHaveBeenCalledTimes(1);
    await settle();
    expect(warnings()).toEqual([]);
  });
});

describe('server rendering', () => {
  const tree = (store: AnnotatorStore): ReactNode => (
    <AnnotatorProvider store={store}>
      <Inner />
    </AnnotatorProvider>
  );
  const make = () => createAnnotatorStore({ initialAnnotations: byImage(rect('a')) });
  async function hydrate(client: AnnotatorStore) {
    const div = document.createElement('div');
    div.innerHTML = renderToString(tree(make()));
    const onRecoverableError = vi.fn();
    const root = await act(async () => hydrateRoot(div, tree(client), { onRecoverableError }));
    return { div, onRecoverableError, unmount: () => act(() => root.unmount()) };
  }

  it('hydrates a store created with the same data', async () => {
    const client = make();
    const { div, onRecoverableError, unmount } = await hydrate(client);
    expect(onRecoverableError).not.toHaveBeenCalled();
    act(() => client.actions.addAnnotation(rect('b')));
    expect(div.textContent).toBe('2');
    unmount();
  });

  it('recovers, reporting it, when the client store was written before hydration', async () => {
    const client = make();
    client.actions.addAnnotation(rect('b'));
    const { div, onRecoverableError, unmount } = await hydrate(client);
    expect(onRecoverableError).toHaveBeenCalled();
    expect(div.textContent).toBe('2');
    unmount();
  });
});
