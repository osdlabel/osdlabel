import { describe, it, expect, vi, afterEach } from 'vitest';
import { act, Activity, StrictMode, useEffect, type ReactNode } from 'react';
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

  it.each(wraps)(
    'is called once at mount for the contexts <Annotator> is given, with an image shown%s',
    (_name, wrap) => {
      const { calls, onConstraintChange } = recorder();
      mount(wrap(annotator(onConstraintChange, (a) => a.assignImageToCell(0, imageId))));
      expect(calls.map((s) => s.rectangle)).toEqual([ENABLED]);

      run((a) => a.addAnnotation(rect('a1')));
      expect(calls).toHaveLength(2);
      expect(calls[1]!.rectangle).toEqual({ ...ENABLED, currentCount: 1 });
    },
  );

  it.each(wraps)(
    'is called with the image, not before, when <Annotator> mounts without one%s',
    (_name, wrap) => {
      // No tool can be used without an image, which is the status it starts with.
      const { calls, onConstraintChange } = recorder();
      mount(wrap(annotator(onConstraintChange)));
      expect(calls).toEqual([]);
      run((a) => a.assignImageToCell(0, imageId));
      expect(calls.map((s) => s.rectangle)).toEqual([ENABLED]);
    },
  );

  it.each(wraps)('is not called when nothing sets a context%s', (_name, wrap) => {
    const { calls, onConstraintChange } = recorder();
    mount(wrap(tree({ onConstraintChange })));
    expect(calls).toEqual([]);
  });

  // The two timings must not differ: a host cannot be expected to know which
  // side of the provider's own effect its setup lands on.
  const later = (a: AnnotatorActions) => queueMicrotask(() => act(() => setUp(a)));
  it.each<[string, (a: AnnotatorActions) => void, (node: ReactNode) => ReactNode]>([
    ['as it mounts', setUp, plain],
    ['as it mounts, under <StrictMode>', setUp, strict],
    ['a microtask later', later, plain],
    ['a microtask later, under <StrictMode>', later, strict],
  ])(
    'is called once for what a child sets up %s, then once per change',
    async (_name, child, wrap) => {
      const { calls, onConstraintChange } = recorder();
      mount(wrap(tree({ onConstraintChange, onMount: child })));
      await Promise.resolve();
      expect(calls.map((s) => s.rectangle)).toEqual([ENABLED]);

      run((a) => a.addAnnotation(rect('a1')));
      run((a) => a.addAnnotation(rect('a2')));
      expect(calls.slice(1).map((s) => s.rectangle)).toEqual([
        { enabled: true, currentCount: 1, maxCount: 2 },
        { enabled: false, currentCount: 2, maxCount: 2 },
      ]);
    },
  );

  it('is called for what a child mounted later sets up', () => {
    const { calls, onConstraintChange } = recorder();
    const at = (shown: boolean) => (
      <AnnotatorProvider onConstraintChange={onConstraintChange}>
        {shown && <Child onMount={setUp} />}
      </AnnotatorProvider>
    );
    const m = mount(at(false));
    expect(calls).toEqual([]);
    m.rerender(at(true));
    expect(calls.map((s) => s.rectangle)).toEqual([ENABLED]);
  });

  it('is not called by a write that leaves the status as it was', () => {
    const { calls, onConstraintChange } = recorder();
    mount(tree({ initialAnnotations: one, onConstraintChange, onMount: setUp }));
    calls.length = 0;
    run((a) => a.updateAnnotation(createAnnotationId('a1'), imageId, { label: 'moved' }));
    run((a) => a.setDisplayedContexts([contextId]));
    run((a) => a.setContexts([...contexts]));
    run((a) => a.setActiveTool('select'));
    expect(calls).toEqual([]);

    run((a) => a.setActiveContext(null));
    expect(calls).toHaveLength(1);
    expect(calls[0]!.rectangle.enabled).toBe(false);
  });

  it('is called once across an <Activity> that hides and reveals it', () => {
    const { calls, onConstraintChange } = recorder();
    const at = (mode: 'visible' | 'hidden') => (
      <Activity mode={mode}>{tree({ onConstraintChange, onMount: setUp })}</Activity>
    );
    // Hidden from the start: nothing has been set up, so nothing is reported.
    const m = mount(at('hidden'));
    expect(calls).toEqual([]);
    m.rerender(at('visible'));
    m.rerender(at('hidden'));
    m.rerender(at('visible'));
    expect(calls.map((s) => s.rectangle)).toEqual([ENABLED]);
  });
});
