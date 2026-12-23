import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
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
import type { AnnotationId, ToolType } from '@osdlabel/annotation';
import { createImageId, type ImageId, type ImageSource } from '@osdlabel/viewer-api';
import { createAnnotationContextId, type AnnotationContext } from '@osdlabel/annotation-context';
import { DEFAULT_KEYBOARD_SHORTCUTS, type OsdAnnotation } from 'osdlabel';
import { mount, unmountAll } from '../unit/mount.js';

vi.mock('../../src/components/GridView.js', () => ({ default: () => null }));
const { default: Annotator } = await import('../../src/components/Annotator.js');
const { AnnotatorProvider, useAnnotator } = await import('../../src/state/annotator-context.js');
const { createAnnotatorStore } = await import('../../src/state/host-store.js');
type Store = ReturnType<typeof createAnnotatorStore>;
type Value = ReturnType<typeof useAnnotator>;

const img = createImageId('img1');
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
function setUp(store: Store, contexts = [ctx('c1', 2), ctx('c2')]) {
  store.actions.setContexts(contexts);
  store.actions.setActiveContext(contexts[0]!.id);
  store.actions.assignImageToCell(0, img);
}
const counter = (s: Store) => s.getSnapshot().annotationState.changeCounter;
const tick = () => act(() => new Promise<void>((r) => setTimeout(r, 5)));

let warn: ReturnType<typeof vi.spyOn>;
let error: ReturnType<typeof vi.spyOn>;
const errors = () => (error.mock.calls as unknown[][]).map((c) => c.map(String).join(' '));
beforeEach(() => {
  warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  error = vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  unmountAll();
  warn.mockRestore();
  error.mockRestore();
});

describe('a store with no provider', () => {
  it('reads, writes and enforces limits', () => {
    const store = createAnnotatorStore({ initialAnnotations: byImage('a') });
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
    let value: Value | undefined;
    const Probe = () => ((value = useAnnotator()), null);
    mount(
      <AnnotatorProvider store={store}>
        <Probe />
      </AnnotatorProvider>,
    );
    expect(value!.activeInitialCellTransform.rotation).toBe(90);
    rotation = 180;
    act(() => store.actions.resetActiveImageView());
    expect(value!.uiState.cellTransforms[0]!.rotation).toBe(180);
    expect(value!.activeInitialCellTransform.rotation).toBe(180);
  });
  it('survives being put in Immer state', () => {
    const store = createAnnotatorStore();
    const next = produce({ annotator: store, n: 0 }, (d) => {
      d.n = 1;
    });
    expect(next.annotator).toBe(store);
  });
  it('does not share writes with a second store loaded from the same object', () => {
    const shared = byImage('a');
    const [one, two] = [createAnnotatorStore(), createAnnotatorStore()];
    one.actions.loadAnnotations(shared);
    two.actions.loadAnnotations(shared);
    one.actions.addAnnotation(rect('b'));
    expect(Object.keys(two.getSnapshot().annotationState.byImage[img]!)).toEqual(['a']);
    // Immer froze the host's own object on the way in.
    expect(Object.isFrozen(shared[img])).toBe(true);
  });
});

/** Host chrome outside the provider. */
const Header = ({ store }: { store: Store }) => {
  const status = useSyncExternalStore(
    store.subscribe,
    store.getConstraintStatus,
    store.getConstraintStatus,
  );
  return <p>{status.rectangle.currentCount}</p>;
};
const Inner = () => <b>{Object.keys(useAnnotator().annotationState.byImage[img] ?? {}).length}</b>;

describe('a mounted store', () => {
  it('shares state and actions, and outside writes reach both sides, under StrictMode', () => {
    const store = createAnnotatorStore();
    setUp(store);
    let value: Value | undefined;
    const Probe = () => ((value = useAnnotator()), null);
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
    expect(warn).not.toHaveBeenCalled();
    expect(errors()).toEqual([]);
  });
  it('ignores a changed store with one warning', () => {
    const [one, two, three] = [
      createAnnotatorStore(),
      createAnnotatorStore(),
      createAnnotatorStore(),
    ];
    let value: Value | undefined;
    const Probe = () => ((value = useAnnotator()), null);
    const tree = (s: Store) => (
      <AnnotatorProvider store={s}>
        <Probe />
      </AnnotatorProvider>
    );
    const m = mount(tree(one));
    expect(warn).not.toHaveBeenCalled();
    m.rerender(tree(two));
    m.rerender(tree(three));
    expect(value!.actions).toBe(one.actions);
    expect(warn).toHaveBeenCalledTimes(1);
  });
  it('ignores initialAnnotations beside a store, with a warning', () => {
    const store = createAnnotatorStore();
    const props = { store, initialAnnotations: byImage('a'), children: null } as never;
    mount(<AnnotatorProvider {...(props as { store: Store; children: ReactNode })} />);
    expect(store.getSnapshot().annotationState.byImage).toEqual({});
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('ignored with `store`'));
  });
  it('refuses a store it did not make', () => {
    const real = createAnnotatorStore();
    const solid = {
      annotationState: {},
      uiState: {},
      contextState: {},
      constraintStatus() {},
      actions: {},
    };
    for (const bad of [solid, { ...real }, {}]) {
      expect(() =>
        renderToString(<AnnotatorProvider store={bad as never}>{null}</AnnotatorProvider>),
      ).toThrow(/createAnnotatorStore\(\) from this copy/);
    }
  });
  it('warns when two providers share a store, and not when one replaces the other', async () => {
    const store = createAnnotatorStore();
    const m = mount(
      <StrictMode>
        <AnnotatorProvider key="1" store={store}>
          {null}
        </AnnotatorProvider>
      </StrictMode>,
    );
    m.rerender(
      <StrictMode>
        <AnnotatorProvider key="2" store={store}>
          {null}
        </AnnotatorProvider>
      </StrictMode>,
    );
    await tick();
    expect(warn).not.toHaveBeenCalled();
    m.rerender(
      <>
        <AnnotatorProvider key="2" store={store}>
          {null}
        </AnnotatorProvider>
        <AnnotatorProvider key="3" store={store}>
          {null}
        </AnnotatorProvider>
      </>,
    );
    await tick();
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('two providers at once'));
  });
});

describe('React scheduling', () => {
  it('commits no torn frame when a write lands inside a yielding transition', async () => {
    const store = createAnnotatorStore();
    setUp(store);
    const frames: string[] = [];
    let slow = false;
    let wrote = false;
    const Leaf = ({ i }: { i: number }) => {
      const n = Object.keys(useAnnotator().annotationState.byImage[img] ?? {}).length;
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
    let go!: (n: number) => void;
    const App = () => {
      const [k, setK] = useState(0);
      go = setK;
      useLayoutEffect(() => {
        frames.push(div.textContent ?? '');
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
    const div = document.createElement('div');
    const root = createRoot(div);
    await act(async () => root.render(<App />));
    const g = globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean };
    g.IS_REACT_ACT_ENVIRONMENT = false; // real scheduler, so the render yields
    slow = true;
    const seen = new Set<string>();
    const mo = new MutationObserver(() => seen.add(div.textContent ?? ''));
    mo.observe(div, { childList: true, subtree: true, characterData: true });
    startTransition(() => go(1));
    await new Promise((r) => setTimeout(r, 600));
    g.IS_REACT_ACT_ENVIRONMENT = true;
    mo.disconnect();
    expect(wrote).toBe(true);
    for (const f of [...frames, ...seen]) expect(new Set(f).size, f).toBe(1);
    expect(div.textContent).toBe('1'.repeat(31));
    await act(async () => root.unmount());
  });

  it('accepts writes from another component effect, but not from its render', () => {
    const store = createAnnotatorStore();
    setUp(store);
    const InEffect = () => (useEffect(() => store.actions.addAnnotation(rect('e')), []), null);
    const m = mount(
      <>
        <AnnotatorProvider store={store}>
          <Inner />
        </AnnotatorProvider>
        <InEffect />
      </>,
    );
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
    m.rerender(
      <>
        <AnnotatorProvider store={store}>
          <Inner />
        </AnnotatorProvider>
        <InEffect />
        <InRender />
      </>,
    );
    expect(m.container.textContent).toBe('2');
    expect(errors().join()).toContain('Cannot update a component');
  });

  it('keeps the state when a Suspense boundary above hides and shows the tree', async () => {
    const store = createAnnotatorStore();
    setUp(store);
    let release!: (v: string) => void;
    const gate = new Promise<string>((r) => (release = r));
    const Late = ({ on }: { on: boolean }) => (on ? <>{use(gate)}</> : null);
    const tree = (on: boolean) => (
      <Suspense fallback="wait">
        <AnnotatorProvider store={store}>
          <Inner />
        </AnnotatorProvider>
        <Late on={on} />
      </Suspense>
    );
    const div = document.createElement('div');
    const root = createRoot(div);
    await act(async () => root.render(tree(false)));
    await act(async () => root.render(tree(true)));
    expect(div.textContent).toContain('wait');
    await act(async () => store.actions.addAnnotation(rect('a')));
    await act(async () => release('!'));
    await tick();
    expect(div.textContent).toBe('1!');
    await act(async () => root.unmount());
  });
});

describe('<Activity>', () => {
  it('keeps the active context, catches up on reveal, and reports the hidden write once', () => {
    const store = createAnnotatorStore();
    const onAnnotationsChange = vi.fn();
    const tree = (mode: 'visible' | 'hidden') => (
      <Activity mode={mode}>
        <Annotator
          images={images}
          contexts={[ctx('c1'), ctx('c2')]}
          store={store}
          showFilmstrip={false}
          onAnnotationsChange={onAnnotationsChange}
          providerChildren={<Inner />}
        />
      </Activity>
    );
    const m = mount(tree('visible'));
    act(() => store.actions.setActiveContext(createAnnotationContextId('c2')));
    m.rerender(tree('hidden'));
    act(() => store.actions.addAnnotation(rect('a')));
    expect(onAnnotationsChange).toHaveBeenCalledTimes(0);
    m.rerender(tree('visible'));
    expect(store.getSnapshot().contextState.activeContextId).toBe('c2');
    expect(m.container.querySelector('b')!.textContent).toBe('1');
    expect(onAnnotationsChange.mock.calls.length).toMatchInlineSnapshot(`1`);
  });
});

describe('server rendering', () => {
  const tree = (store: Store) => (
    <AnnotatorProvider store={store}>
      <Inner />
    </AnnotatorProvider>
  );
  it('hydrates a store created with the same data', async () => {
    const make = () => createAnnotatorStore({ initialAnnotations: byImage('a') });
    const div = document.createElement('div');
    div.innerHTML = renderToString(tree(make()));
    const client = make();
    const onRecoverableError = vi.fn();
    const root = await act(async () => hydrateRoot(div, tree(client), { onRecoverableError }));
    expect(onRecoverableError).not.toHaveBeenCalled();
    act(() => client.actions.addAnnotation(rect('b')));
    expect(div.textContent).toBe('2');
    act(() => root.unmount());
  });
  it('recovers, with an error, when the client store was written before hydration', async () => {
    const make = () => createAnnotatorStore({ initialAnnotations: byImage('a') });
    const div = document.createElement('div');
    div.innerHTML = renderToString(tree(make()));
    const client = make();
    client.actions.addAnnotation(rect('b'));
    const onRecoverableError = vi.fn();
    const root = await act(async () => hydrateRoot(div, tree(client), { onRecoverableError }));
    expect(onRecoverableError).toHaveBeenCalled();
    expect(div.textContent).toBe('2');
    act(() => root.unmount());
  });
});

describe('remounting <Annotator> on the same store', () => {
  const show = (store: Store, props: Record<string, unknown> = {}) =>
    mount(
      <Annotator
        images={images}
        contexts={[ctx('c1'), ctx('c2')]}
        store={store}
        showFilmstrip={false}
        {...props}
      />,
    );
  const json = (s: Store) => JSON.stringify(s.getSnapshot());

  it('keeps everything but the contexts list', () => {
    const store = createAnnotatorStore();
    const m = show(store);
    const { actions } = store;
    act(() => {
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
    });
    const before = json(store);
    m.unmount();
    show(store);
    expect(json(store)).toBe(before);
  });
  it('falls back to the first context when the active one is gone, and to none with no contexts', () => {
    const store = createAnnotatorStore();
    show(store).unmount();
    store.actions.setActiveContext(createAnnotationContextId('c2'));
    show(store, { contexts: [ctx('c3'), ctx('c1')] }).unmount();
    expect(store.getSnapshot().contextState.activeContextId).toBe('c3');
    show(store, { contexts: [] }).unmount();
    expect(store.getSnapshot().contextState.activeContextId).toBeNull();
  });
  it('applies displayedContextIds when the host passes it', () => {
    const store = createAnnotatorStore();
    store.actions.setDisplayedContexts([createAnnotationContextId('c1')]);
    const tree = (ids?: string[]) => (
      <Annotator
        images={images}
        contexts={[ctx('c1')]}
        store={store}
        showFilmstrip={false}
        displayedContextIds={ids?.map(createAnnotationContextId)}
      />
    );
    const m = mount(tree());
    const shown = () => store.getSnapshot().contextState.displayedContextIds;
    expect(shown()).toEqual(['c1']);
    m.rerender(tree(['c2']));
    expect(shown()).toEqual(['c2']);
    m.rerender(tree());
    expect(shown()).toEqual([]);
  });
  it('calls onAnnotationsChange only for writes made while mounted', () => {
    const store = createAnnotatorStore({ initialAnnotations: byImage('a') });
    const onAnnotationsChange = vi.fn();
    const m = show(store, { onAnnotationsChange });
    expect(onAnnotationsChange).not.toHaveBeenCalled();
    act(() => store.actions.addAnnotation(rect('b')));
    expect(onAnnotationsChange).toHaveBeenCalledTimes(1);
    m.unmount();
    store.actions.addAnnotation(rect('c'));
    show(store, { onAnnotationsChange });
    expect(onAnnotationsChange).toHaveBeenCalledTimes(1);
    act(() => store.actions.addAnnotation(rect('d')));
    expect(onAnnotationsChange).toHaveBeenCalledTimes(2);
    expect(onAnnotationsChange.mock.calls[1]![0]).toHaveLength(4);
  });
  it('StrictMode: does not report the seed as a change', () => {
    const onAnnotationsChange = vi.fn();
    const store = createAnnotatorStore({ initialAnnotations: byImage('a') });
    mount(
      <StrictMode>
        <AnnotatorProvider store={store} onAnnotationsChange={onAnnotationsChange}>
          {null}
        </AnnotatorProvider>
      </StrictMode>,
    );
    expect(onAnnotationsChange).not.toHaveBeenCalled();
  });
});

it('onConstraintChange: called once for the setup of each mount, unlike Solid (as on main)', () => {
  const store = createAnnotatorStore();
  store.actions.assignImageToCell(0, img);
  const calls: number[] = [];
  for (let i = 0; i < 2; i++) {
    const onConstraintChange = vi.fn();
    const m = mount(
      <Annotator
        images={images}
        contexts={[ctx('c1')]}
        store={store}
        showFilmstrip={false}
        onConstraintChange={onConstraintChange}
      />,
    );
    calls.push(onConstraintChange.mock.calls.length);
    m.unmount();
  }
  expect(calls).toEqual([1, 1]);
});

it('a write made while the tree is torn down lands in the store, not in the callback', () => {
  const store = createAnnotatorStore();
  const onAnnotationsChange = vi.fn();
  const heard = vi.fn();
  const CommitsOnUnmount = () => {
    const { actions } = useAnnotator();
    useEffect(() => () => actions.addAnnotation(rect('late')), [actions]);
    return null;
  };
  const m = mount(
    <AnnotatorProvider store={store} onAnnotationsChange={onAnnotationsChange}>
      <CommitsOnUnmount />
    </AnnotatorProvider>,
  );
  store.subscribe(heard);
  m.unmount();
  expect(counter(store)).toBe(1);
  expect(heard).toHaveBeenCalledTimes(1);
  expect(onAnnotationsChange).not.toHaveBeenCalled();
});

it('two providers on one store both handle a shortcut: one key press rotates twice', () => {
  const store = createAnnotatorStore();
  setUp(store);
  mount(
    <>
      <AnnotatorProvider store={store}>{null}</AnnotatorProvider>
      <AnnotatorProvider store={store}>{null}</AnnotatorProvider>
    </>,
  );
  act(
    () =>
      void window.dispatchEvent(
        new KeyboardEvent('keydown', {
          key: DEFAULT_KEYBOARD_SHORTCUTS.rotateCW,
          shiftKey: true,
          bubbles: true,
        }),
      ),
  );
  expect(store.getSnapshot().uiState.cellTransforms[0]!.rotation).toBe(180);
});
