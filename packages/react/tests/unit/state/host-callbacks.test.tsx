import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  act,
  Activity,
  Component,
  StrictMode,
  useEffect,
  useLayoutEffect,
  useState,
  type ReactNode,
} from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import {
  AnnotatorProvider,
  useAnnotator,
  type AnnotatorProviderProps,
} from '../../../src/state/annotator-context.js';
import { createAnnotationId } from '@osdlabel/annotation';
import type { AnnotationContext } from '@osdlabel/annotation-context';
import type { ConstraintStatus } from 'osdlabel';
import { mount, unmountAll } from '../mount.js';
import { byImage, contextId, imageId, rect } from '../fixtures.js';
import type { AnnotatorActions } from '../render-annotator.js';

// The grid mounts OSD viewers, which jsdom cannot host.
vi.mock('../../../src/components/GridView.js', () => ({ default: () => null }));
const { default: Annotator } = await import('../../../src/components/Annotator.js');

/**
 * When the provider calls the host. Solid's counterpart is
 * `state/host-callbacks.test.ts`; the `<StrictMode>` and `<Activity>` cases
 * are React's alone, since nothing in Solid runs an effect a second time with
 * nothing changed.
 */

const one = byImage(rect('a1'));
const two = byImage(rect('a1'), rect('a2'));

/** Calls `onMount` in an effect as it mounts, as a host component would. */
function Child({ onMount }: { readonly onMount?: ((a: AnnotatorActions) => void) | undefined }) {
  const { actions } = useAnnotator();
  useEffect(() => {
    onMount?.(actions);
  }, []);
  latestActions = actions;
  return null;
}
let latestActions: AnnotatorActions | undefined;
const run = (fn: (a: AnnotatorActions) => void) => act(() => fn(latestActions!));

type HostProps = Omit<AnnotatorProviderProps, 'children'> & {
  readonly onMount?: ((a: AnnotatorActions) => void) | undefined;
};
const tree = ({ onMount, ...props }: HostProps): ReactNode => (
  <AnnotatorProvider {...props}>
    <Child onMount={onMount} />
  </AnnotatorProvider>
);

afterEach(unmountAll);

describe('onAnnotationsChange', () => {
  /** How many annotations each call reported, in order. */
  const recorder = () => {
    const counts: number[] = [];
    return {
      counts,
      onAnnotationsChange: (all: readonly unknown[]) => void counts.push(all.length),
    };
  };

  it('is not called at mount, and once per change', () => {
    const { counts, onAnnotationsChange } = recorder();
    mount(tree({ initialAnnotations: one, onAnnotationsChange }));
    expect(counts).toEqual([]);
    run((a) => a.addAnnotation(rect('a2')));
    run((a) => a.loadAnnotations({}));
    expect(counts).toEqual([2, 0]);
  });

  it('reports a load a child makes as it mounts, once', () => {
    const { counts, onAnnotationsChange } = recorder();
    mount(tree({ onAnnotationsChange, onMount: (a) => a.loadAnnotations(one) }));
    expect(counts).toEqual([1]);
  });

  it('is not called at mount under <StrictMode>', () => {
    const { counts, onAnnotationsChange } = recorder();
    mount(<StrictMode>{tree({ initialAnnotations: one, onAnnotationsChange })}</StrictMode>);
    expect(counts).toEqual([]);
    run((a) => a.addAnnotation(rect('a2')));
    expect(counts).toEqual([2]);
  });

  it('never reports a state older than the store holds, under <StrictMode>', () => {
    // StrictMode runs the child's load twice before anything re-renders: two
    // real writes, both of one annotation. The rendered state is still empty
    // then, and reporting it after the first would tell the host to save an
    // empty document.
    const { counts, onAnnotationsChange } = recorder();
    mount(
      <StrictMode>
        {tree({ onAnnotationsChange, onMount: (a) => a.loadAnnotations(one) })}
      </StrictMode>,
    );
    expect(counts).toEqual([1, 1]);
  });

  it('is not called when an <Activity> reveals it again with nothing changed', () => {
    const { counts, onAnnotationsChange } = recorder();
    const at = (mode: 'visible' | 'hidden') => (
      <Activity mode={mode}>{tree({ initialAnnotations: one, onAnnotationsChange })}</Activity>
    );
    const m = mount(at('visible'));
    m.rerender(at('hidden'));
    m.rerender(at('visible'));
    expect(counts).toEqual([]);
  });

  it('never reports a state older than the store holds, across an <Activity>', () => {
    const { counts, onAnnotationsChange } = recorder();
    const at = (mode: 'visible' | 'hidden') => (
      <Activity mode={mode}>
        {tree({ onAnnotationsChange, onMount: (a) => a.loadAnnotations(one) })}
      </Activity>
    );
    // Hidden from the start: its effects first run when it is revealed.
    const m = mount(at('hidden'));
    expect(counts).toEqual([]);
    m.rerender(at('visible'));
    m.rerender(at('hidden'));
    m.rerender(at('visible'));
    // The child loads each time it is revealed.
    expect(counts).toEqual([1, 1]);
  });

  it('reports a change made while an <Activity> hid it, once revealed', () => {
    const { counts, onAnnotationsChange } = recorder();
    const at = (mode: 'visible' | 'hidden') => (
      <Activity mode={mode}>{tree({ initialAnnotations: one, onAnnotationsChange })}</Activity>
    );
    const m = mount(at('visible'));
    m.rerender(at('hidden'));
    run((a) => a.loadAnnotations(two));
    m.rerender(at('visible'));
    expect(counts).toEqual([2]);
  });
});

describe('onConstraintChange', () => {
  const contexts: AnnotationContext[] = [
    { id: contextId, label: 'A', tools: [{ type: 'rectangle', maxCount: 2 }] },
  ];
  const recorder = () => {
    const calls: ConstraintStatus[] = [];
    return { calls, onConstraintChange: (status: ConstraintStatus) => void calls.push(status) };
  };
  const setUp = (a: AnnotatorActions) => {
    a.assignImageToCell(0, imageId);
    a.setContexts(contexts);
    a.setActiveContext(contextId);
  };
  const plain = (node: ReactNode) => node;
  const strict = (node: ReactNode) => <StrictMode>{node}</StrictMode>;
  const wraps: [string, (node: ReactNode) => ReactNode][] = [
    ['', plain],
    [', under <StrictMode>', strict],
  ];

  const ENABLED = { enabled: true, currentCount: 0, maxCount: 2 };

  /** An `<Annotator>` with `contexts`, and a child that calls `onMount` in its mount effect. */
  const annotator = (
    onConstraintChange: (status: ConstraintStatus) => void,
    onMount?: (a: AnnotatorActions) => void,
  ) => (
    <Annotator
      images={[{ id: imageId, tileSource: 'x.png' }]}
      contexts={contexts}
      onConstraintChange={onConstraintChange}
      providerChildren={<Child onMount={onMount} />}
    />
  );

  const DISABLED = { enabled: false, currentCount: 0, maxCount: null };
  /** What each call said of the rectangle tool. */
  const rectangles = (calls: readonly ConstraintStatus[]) => calls.map((s) => s.rectangle);
  /** Lets what children queue run. */
  const settle = () => act(async () => void (await Promise.resolve()));

  it.each(wraps)(
    'is called once after mounting <Annotator>, image shown%s',
    async (_name, wrap) => {
      const { calls, onConstraintChange } = recorder();
      mount(wrap(annotator(onConstraintChange, (a) => a.assignImageToCell(0, imageId))));
      expect(rectangles(calls)).toEqual([ENABLED]);

      run((a) => a.addAnnotation(rect('a1')));
      expect(rectangles(calls)).toEqual([ENABLED, { ...ENABLED, currentCount: 1 }]);
    },
  );

  it.each(wraps)(
    'is called once after mounting <Annotator> without an image, then with one%s',
    async (_name, wrap) => {
      const { calls, onConstraintChange } = recorder();
      mount(wrap(annotator(onConstraintChange)));
      expect(rectangles(calls)).toEqual([DISABLED]);
      run((a) => a.assignImageToCell(0, imageId));
      expect(rectangles(calls)).toEqual([DISABLED, ENABLED]);
    },
  );

  it.each(wraps)('is called once after mounting with nothing set up%s', async (_name, wrap) => {
    const { calls, onConstraintChange } = recorder();
    mount(wrap(tree({ onConstraintChange })));
    await settle();
    expect(rectangles(calls)).toEqual([DISABLED]);
  });

  it.each(wraps)('is called once after mounting at the limit%s', async (_name, wrap) => {
    const { calls, onConstraintChange } = recorder();
    mount(wrap(tree({ initialAnnotations: two, onConstraintChange, onMount: setUp })));
    await settle();
    expect(rectangles(calls)).toEqual([{ enabled: false, currentCount: 2, maxCount: 2 }]);
  });

  // Whichever side of the provider's own effects a child's setup lands on.
  const inLayoutEffect = (onConstraintChange: (status: ConstraintStatus) => void) => {
    function LayoutChild() {
      const { actions } = useAnnotator();
      latestActions = actions;
      useLayoutEffect(() => setUp(actions), [actions]);
      return null;
    }
    return (
      <AnnotatorProvider onConstraintChange={onConstraintChange}>
        <LayoutChild />
      </AnnotatorProvider>
    );
  };
  const inMountEffect = (onConstraintChange: (status: ConstraintStatus) => void) =>
    tree({ onConstraintChange, onMount: setUp });
  it.each(
    wraps.flatMap(([name, wrap]) => [
      { name: `synchronously${name}`, wrap, host: inLayoutEffect },
      { name: `in a mount effect${name}`, wrap, host: inMountEffect },
    ]),
  )(
    'is called once for what a child sets up $name, then once per change',
    async ({ wrap, host }) => {
      const { calls, onConstraintChange } = recorder();
      mount(wrap(host(onConstraintChange)));
      expect(rectangles(calls)).toEqual([ENABLED]);

      run((a) => a.addAnnotation(rect('a1')));
      run((a) => a.addAnnotation(rect('a2')));
      expect(rectangles(calls).slice(1)).toEqual([
        { enabled: true, currentCount: 1, maxCount: 2 },
        { enabled: false, currentCount: 2, maxCount: 2 },
      ]);
    },
  );

  it.each(wraps)(
    'is called at mount, then for what a child sets up a microtask later%s',
    async (_name, wrap) => {
      // Not waited for: the first call is part of the mounting.
      const { calls, onConstraintChange } = recorder();
      mount(wrap(tree({ onConstraintChange, onMount: (a) => queueMicrotask(() => setUp(a)) })));
      expect(rectangles(calls)).toEqual([DISABLED]);
      await settle();
      expect(rectangles(calls)).toEqual([DISABLED, ENABLED]);
    },
  );

  it.each(wraps)('is called by the time flushSync returns%s', async (_name, wrap) => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', false);
    const { calls, onConstraintChange } = recorder();
    const root = createRoot(document.createElement('div'));
    flushSync(() =>
      root.render(wrap(annotator(onConstraintChange, (a) => a.assignImageToCell(0, imageId)))),
    );
    expect(rectangles(calls)).toEqual([ENABLED]);
    root.unmount();
    vi.unstubAllGlobals();
  });

  it('may set the state of the host, with no update left outside act', async () => {
    const logged = vi.spyOn(console, 'error');
    function Host() {
      const [enabled, setEnabled] = useState<boolean>();
      return (
        <>
          <output>{String(enabled)}</output>
          {annotator(
            (status) => setEnabled(status.rectangle.enabled),
            (a) => a.assignImageToCell(0, imageId),
          )}
        </>
      );
    }
    const m = mount(<Host />);
    expect(m.container.querySelector('output')!.textContent).toBe('true');
    await settle();
    expect(logged).not.toHaveBeenCalled();
    logged.mockRestore();
  });

  it('leaves an error the host throws at mount to its error boundary', () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
    class Boundary extends Component<{ readonly children: ReactNode }> {
      override state = { message: '' };
      static getDerivedStateFromError(error: Error) {
        return { message: error.message };
      }
      override render() {
        return this.state.message || this.props.children;
      }
    }
    const throwing = () => {
      throw new Error('host callback failed');
    };
    const m = mount(<Boundary>{annotator(throwing)}</Boundary>);
    expect(m.container.textContent).toBe('host callback failed');
    logged.mockRestore();
  });

  it('is called again for what a child mounted later sets up', async () => {
    const { calls, onConstraintChange } = recorder();
    const at = (shown: boolean) => (
      <AnnotatorProvider onConstraintChange={onConstraintChange}>
        {shown && <Child onMount={setUp} />}
      </AnnotatorProvider>
    );
    const m = mount(at(false));
    await settle();
    expect(rectangles(calls)).toEqual([DISABLED]);
    m.rerender(at(true));
    expect(rectangles(calls)).toEqual([DISABLED, ENABLED]);
  });

  it('is not called by a write that leaves the status as it was', async () => {
    const { calls, onConstraintChange } = recorder();
    mount(tree({ initialAnnotations: one, onConstraintChange, onMount: setUp }));
    await settle();
    calls.length = 0;
    run((a) => a.updateAnnotation(createAnnotationId('a1'), imageId, { label: 'moved' }));
    run((a) => a.setDisplayedContexts([contextId]));
    run((a) => a.setContexts([...contexts]));
    run((a) => a.setActiveTool('select'));
    expect(calls).toEqual([]);

    run((a) => a.setActiveContext(null));
    expect(rectangles(calls)).toEqual([DISABLED]);
  });

  it('is called once for an annotator removed right after it mounted', async () => {
    const { calls, onConstraintChange } = recorder();
    mount(tree({ onConstraintChange, onMount: setUp })).unmount();
    await settle();
    expect(rectangles(calls)).toEqual([ENABLED]);
  });

  describe('with an <Activity>', () => {
    const hosted = (onConstraintChange: (status: ConstraintStatus) => void) =>
      function at(mode: 'visible' | 'hidden') {
        return <Activity mode={mode}>{tree({ onConstraintChange, onMount: setUp })}</Activity>;
      };

    it('is called once when first shown, and not when shown again', async () => {
      const { calls, onConstraintChange } = recorder();
      const at = hosted(onConstraintChange);
      const m = mount(at('hidden'));
      await settle();
      expect(calls).toEqual([]);
      for (const mode of ['visible', 'hidden', 'visible'] as const) {
        m.rerender(at(mode));
        await settle();
        expect(rectangles(calls)).toEqual([ENABLED]);
      }
    });

    it('is called once when hidden right after it is first shown', async () => {
      const { calls, onConstraintChange } = recorder();
      const at = hosted(onConstraintChange);
      const m = mount(at('visible'));
      m.rerender(at('hidden'));
      await settle();
      m.rerender(at('visible'));
      await settle();
      expect(rectangles(calls)).toEqual([ENABLED]);
    });

    it('is called when shown again if the status changed while hidden', async () => {
      const { calls, onConstraintChange } = recorder();
      const at = hosted(onConstraintChange);
      const m = mount(at('visible'));
      await settle();
      m.rerender(at('hidden'));
      run((a) => a.addAnnotation(rect('a1')));
      await settle();
      expect(rectangles(calls)).toEqual([ENABLED]);
      m.rerender(at('visible'));
      await settle();
      expect(rectangles(calls)).toEqual([ENABLED, { ...ENABLED, currentCount: 1 }]);
    });
  });
});
