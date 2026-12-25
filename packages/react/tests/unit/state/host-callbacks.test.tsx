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

  it.each(wraps)('is not called for the contexts <Annotator> is mounted with%s', (_name, wrap) => {
    const { calls, onConstraintChange } = recorder();
    mount(
      wrap(
        <Annotator
          images={[{ id: imageId, tileSource: 'x.png' }]}
          contexts={contexts}
          onConstraintChange={onConstraintChange}
          providerChildren={<Child onMount={(a) => a.assignImageToCell(0, imageId)} />}
        />,
      ),
    );
    expect(calls).toEqual([]);

    run((a) => a.addAnnotation(rect('a1')));
    expect(calls).toHaveLength(1);
    expect(calls[0]!.rectangle).toEqual({ enabled: true, currentCount: 1, maxCount: 2 });
  });

  it.each(wraps)(
    'is not called for what a child sets up as it mounts, and then once per change%s',
    (_name, wrap) => {
      const { calls, onConstraintChange } = recorder();
      mount(wrap(tree({ onConstraintChange, onMount: setUp })));
      expect(calls).toEqual([]);

      run((a) => a.addAnnotation(rect('a1')));
      run((a) => a.addAnnotation(rect('a2')));
      expect(calls.map((s) => s.rectangle)).toEqual([
        { enabled: true, currentCount: 1, maxCount: 2 },
        { enabled: false, currentCount: 2, maxCount: 2 },
      ]);
    },
  );

  it('is not called by a write that leaves the status as it was', () => {
    const { calls, onConstraintChange } = recorder();
    mount(tree({ initialAnnotations: one, onConstraintChange, onMount: setUp }));
    run((a) => a.updateAnnotation(createAnnotationId('a1'), imageId, { label: 'moved' }));
    run((a) => a.setDisplayedContexts([contextId]));
    run((a) => a.setContexts([...contexts]));
    run((a) => a.setActiveTool('select'));
    expect(calls).toEqual([]);

    run((a) => a.setActiveContext(null));
    expect(calls).toHaveLength(1);
    expect(calls[0]!.rectangle.enabled).toBe(false);
  });

  it('is not called when an <Activity> reveals it again with nothing changed', () => {
    const { calls, onConstraintChange } = recorder();
    const at = (mode: 'visible' | 'hidden') => (
      <Activity mode={mode}>{tree({ onConstraintChange, onMount: setUp })}</Activity>
    );
    const m = mount(at('visible'));
    m.rerender(at('hidden'));
    m.rerender(at('visible'));
    expect(calls).toEqual([]);
  });
});
