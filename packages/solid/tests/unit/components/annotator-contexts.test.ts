import { describe, it, expect, vi, afterEach } from 'vitest';
import { createComponent, createSignal, untrack } from 'solid-js';
import { createStore } from 'solid-js/store';
import { render } from 'solid-js/web';
import type { ToolType } from '@osdlabel/annotation';
import { createImageId, type ImageSource } from '@osdlabel/viewer-api';
import {
  createAnnotationContextId,
  type AnnotationContext,
  type AnnotationContextId,
} from '@osdlabel/annotation-context';

// The grid mounts OSD viewers, which jsdom cannot host, and is not under test.
vi.mock('../../../src/components/GridView.js', () => ({
  default: () => document.createElement('div'),
}));

const { default: Annotator } = await import('../../../src/components/Annotator.js');
const { useAnnotator } = await import('../../../src/state/annotator-context.js');

/**
 * What `<Annotator>` follows of the contexts a host gives it, in both of
 * Solid's builds. React's part, which has no store to follow, is in its
 * `components/annotator.test.tsx`.
 */
const images: readonly ImageSource[] = [{ id: createImageId('img-1'), tileSource: 'x.png' }];
const ctx1 = createAnnotationContextId('ctx-1');
const ctx2 = createAnnotationContextId('ctx-2');
/** A context as a host's store holds it, whose fields its setter can reach. */
interface StoredContext extends Omit<AnnotationContext, 'tools'> {
  tools: { type: ToolType; maxCount: number }[];
}
const context = (id: AnnotationContextId, label = 'One'): StoredContext => ({
  id,
  label,
  tools: [{ type: 'rectangle', maxCount: 5 }],
});

let dispose: (() => void) | undefined;
afterEach(() => {
  dispose?.();
  dispose = undefined;
});

function mount(
  contexts: () => readonly AnnotationContext[],
  displayed: () => readonly AnnotationContextId[] | undefined = () => undefined,
) {
  let ctx: ReturnType<typeof useAnnotator> | undefined;
  dispose = render(
    () =>
      createComponent(Annotator, {
        images,
        get contexts() {
          return contexts();
        },
        get displayedContextIds() {
          return displayed();
        },
        get providerChildren() {
          untrack(() => (ctx = useAnnotator()));
          return null;
        },
      }),
    document.createElement('div'),
  );
  return ctx!;
}

describe('<Annotator>', () => {
  it('reads contexts once, and follows displayedContextIds', () => {
    const [contexts, setContexts] = createSignal([context(ctx1)]);
    const [displayed, setDisplayed] = createSignal([ctx1]);
    const { contextState } = mount(contexts, displayed);
    setContexts([context(ctx1, 'Two')]);
    setDisplayed([ctx1, ctx2]);
    expect(contextState.contexts[0]!.label).toBe('One');
    expect(contextState.displayedContextIds).toEqual([ctx1, ctx2]);
  });

  it('follows a write into a context that is in a store, but not the list of them', () => {
    const [store, setStore] = createStore({ contexts: [context(ctx1)], ids: [ctx1] });
    const { contextState, constraintStatus, actions } = mount(
      () => store.contexts,
      () => store.ids,
    );
    actions.assignImageToCell(0, images[0]!.id);
    setStore('contexts', 0, 'tools', 0, { maxCount: 1 });
    expect(contextState.contexts[0]!.tools[0]!.maxCount).toBe(1);
    expect(constraintStatus().rectangle.maxCount).toBe(1);
    setStore('contexts', 1, context(ctx2));
    expect(contextState.contexts).toHaveLength(1);
    setStore('ids', 1, ctx2);
    expect(contextState.displayedContextIds).toEqual([ctx1, ctx2]);
  });
});
