import { describe, it, expect, afterEach } from 'vitest';
import { act, Activity, StrictMode, useEffect, type ReactNode } from 'react';
import {
  AnnotatorProvider,
  useAnnotator,
  type AnnotatorProviderProps,
} from '../../../src/state/annotator-context.js';
import { mount, unmountAll } from '../mount.js';
import { byImage, rect } from '../fixtures.js';
import type { AnnotatorActions } from '../render-annotator.js';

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
