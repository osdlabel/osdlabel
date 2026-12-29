import { describe, it, expect, vi, afterEach } from 'vitest';
import { createComponent, createMemo, createSignal, onMount, untrack, type JSX } from 'solid-js';
import { render } from 'solid-js/web';
import { createAnnotationId } from '@osdlabel/annotation';
import { createAnnotationContextId, type AnnotationContext } from '@osdlabel/annotation-context';
import { createImageId } from '@osdlabel/viewer-api';
import { createAnnotationFromGeometry, type ConstraintStatus, type OsdAnnotation } from 'osdlabel';
import {
  AnnotatorProvider,
  useAnnotator,
  type AnnotatorProviderProps,
} from '../../../src/state/annotator-context.js';

// The grid mounts OSD viewers, which jsdom cannot host.
vi.mock('../../../src/components/GridView.js', () => ({ default: () => null }));
const { default: Annotator } = await import('../../../src/components/Annotator.js');

/**
 * When the provider calls the host. React's counterpart is
 * `state/host-callbacks.test.tsx`, which adds the `<StrictMode>` and
 * `<Activity>` cases Solid has no equivalent of.
 */

const imageId = createImageId('img-1');
const contextA = createAnnotationContextId('ctx-a');
const contexts: AnnotationContext[] = [
  { id: contextA, label: 'A', tools: [{ type: 'rectangle', maxCount: 2 }] },
];
const rect = (id: string) =>
  createAnnotationFromGeometry(
    { type: 'rectangle', origin: { x: 0, y: 0 }, width: 10, height: 10, rotation: 0 },
    { id: createAnnotationId(id), imageId, contextId: contextA, toolType: 'rectangle' },
  );
const byImage = (...annotations: ReturnType<typeof rect>[]) => ({
  [imageId]: Object.fromEntries(
    annotations.map((a): [string, OsdAnnotation] => [a.id, { ...a, createdAt: '', updatedAt: '' }]),
  ),
});

type Actions = ReturnType<typeof useAnnotator>['actions'];
type HostProps = Omit<AnnotatorProviderProps, 'children'> & {
  /** Called as the child component's body runs. */
  readonly onChildRun?: (a: Actions) => void;
  readonly onChildMount?: (a: Actions) => void;
};
let actions: Actions | undefined;
let dispose: (() => void) | undefined;
const run = (fn: (a: Actions) => void): void => fn(actions!);

/** Mounts a provider with a child that calls `onChildMount` in its `onMount`. */
function mountProvider({ onChildRun, onChildMount, ...props }: HostProps): void {
  dispose = render(
    () =>
      createComponent(AnnotatorProvider, {
        ...props,
        get children() {
          return untrack(() => {
            const ctx = useAnnotator();
            actions = ctx.actions;
            onChildRun?.(ctx.actions);
            onMount(() => onChildMount?.(ctx.actions));
            return null;
          });
        },
      }),
    document.createElement('div'),
  );
}

afterEach(() => {
  dispose?.();
  dispose = undefined;
});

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
    mountProvider({ initialAnnotations: byImage(rect('a1')), onAnnotationsChange });
    expect(counts).toEqual([]);
    run((a) => a.addAnnotation(rect('a2')));
    run((a) => a.loadAnnotations({}));
    expect(counts).toEqual([2, 0]);
  });

  it('reports a load a child makes as it mounts, once', () => {
    const { counts, onAnnotationsChange } = recorder();
    mountProvider({
      onAnnotationsChange,
      onChildMount: (a) => a.loadAnnotations(byImage(rect('a1'))),
    });
    expect(counts).toEqual([1]);
  });
});

describe('onConstraintChange', () => {
  const recorder = () => {
    const calls: ConstraintStatus[] = [];
    return {
      calls,
      onConstraintChange: (status: ConstraintStatus) => void calls.push({ ...status }),
    };
  };
  const setUp = (a: Actions) => {
    a.assignImageToCell(0, imageId);
    a.setContexts(contexts);
    a.setActiveContext(contextA);
  };

  const ENABLED = { enabled: true, currentCount: 0, maxCount: 2 };

  /** An `<Annotator>` with `contexts`, and a child that calls `onChildMount` in its `onMount`. */
  const mountAnnotator = (
    onConstraintChange: (status: ConstraintStatus) => void,
    onChildMount?: (a: Actions) => void,
  ) => {
    dispose = render(
      () =>
        createComponent(Annotator, {
          images: [{ id: imageId, tileSource: 'x.png' }],
          contexts,
          onConstraintChange,
          get providerChildren() {
            return untrack(() => {
              const ctx = useAnnotator();
              actions = ctx.actions;
              onMount(() => onChildMount?.(ctx.actions));
              return null;
            });
          },
        }),
      document.createElement('div'),
    );
  };

  const DISABLED = { enabled: false, currentCount: 0, maxCount: null };
  /** What each call said of the rectangle tool. */
  const rectangles = (calls: readonly ConstraintStatus[]) => calls.map((s) => s.rectangle);
  /** Lets the call a mount queues, and what children queue, run. */
  const settle = async () => void (await Promise.resolve());

  it('is called once after mounting <Annotator>, image shown', async () => {
    const { calls, onConstraintChange } = recorder();
    mountAnnotator(onConstraintChange, (a) => a.assignImageToCell(0, imageId));
    await settle();
    expect(rectangles(calls)).toEqual([ENABLED]);

    run((a) => a.addAnnotation(rect('a1')));
    expect(rectangles(calls)).toEqual([ENABLED, { ...ENABLED, currentCount: 1 }]);
  });

  it('is called once after mounting <Annotator> without an image, then with one', async () => {
    const { calls, onConstraintChange } = recorder();
    mountAnnotator(onConstraintChange);
    await settle();
    expect(rectangles(calls)).toEqual([DISABLED]);
    run((a) => a.assignImageToCell(0, imageId));
    expect(rectangles(calls)).toEqual([DISABLED, ENABLED]);
  });

  it('is called once after mounting with nothing set up', async () => {
    const { calls, onConstraintChange } = recorder();
    mountProvider({ onConstraintChange });
    await settle();
    expect(rectangles(calls)).toEqual([DISABLED]);
  });

  it('is called once after mounting at the limit', async () => {
    const { calls, onConstraintChange } = recorder();
    mountProvider({
      initialAnnotations: byImage(rect('a1'), rect('a2')),
      onConstraintChange,
      onChildMount: setUp,
    });
    await settle();
    expect(rectangles(calls)).toEqual([{ enabled: false, currentCount: 2, maxCount: 2 }]);
  });

  // Whichever side of the provider's own effects a child's setup lands on.
  it.each<[string, Pick<HostProps, 'onChildRun' | 'onChildMount'>]>([
    ['synchronously', { onChildRun: setUp }],
    ['in onMount', { onChildMount: setUp }],
    ['a microtask after its body', { onChildRun: (a) => queueMicrotask(() => setUp(a)) }],
    ['a microtask after onMount', { onChildMount: (a) => queueMicrotask(() => setUp(a)) }],
  ])('is called once for what a child sets up %s, then once per change', async (_name, child) => {
    const { calls, onConstraintChange } = recorder();
    mountProvider({ onConstraintChange, ...child });
    await settle();
    expect(rectangles(calls)).toEqual([ENABLED]);

    run((a) => a.addAnnotation(rect('a1')));
    run((a) => a.addAnnotation(rect('a2')));
    expect(rectangles(calls).slice(1)).toEqual([
      { enabled: true, currentCount: 1, maxCount: 2 },
      { enabled: false, currentCount: 2, maxCount: 2 },
    ]);
  });

  it('is called again for what a child mounted later sets up', async () => {
    const { calls, onConstraintChange } = recorder();
    const [shown, setShown] = createSignal(false);
    const Late = () => {
      const ctx = useAnnotator();
      onMount(() => setUp(ctx.actions));
      return null;
    };
    dispose = render(
      () =>
        createComponent(AnnotatorProvider, {
          onConstraintChange,
          get children() {
            // As `<Show>` would.
            return createMemo(() =>
              shown() ? createComponent(Late, {}) : null,
            ) as unknown as JSX.Element;
          },
        }),
      document.createElement('div'),
    );
    await settle();
    expect(rectangles(calls)).toEqual([DISABLED]);
    setShown(true);
    expect(rectangles(calls)).toEqual([DISABLED, ENABLED]);
  });

  it('is not called by a write that leaves the status as it was', async () => {
    const { calls, onConstraintChange } = recorder();
    mountProvider({
      initialAnnotations: byImage(rect('a1')),
      onConstraintChange,
      onChildMount: setUp,
    });
    await settle();
    calls.length = 0;
    run((a) => a.updateAnnotation(createAnnotationId('a1'), imageId, { label: 'moved' }));
    run((a) => a.setDisplayedContexts([contextA]));
    run((a) => a.setContexts([...contexts]));
    run((a) => a.setActiveTool('select'));
    expect(calls).toEqual([]);

    run((a) => a.setActiveContext(null));
    expect(rectangles(calls)).toEqual([DISABLED]);
  });

  it('is not called for an annotator removed before it has settled', async () => {
    const { calls, onConstraintChange } = recorder();
    mountProvider({ onConstraintChange, onChildMount: setUp });
    dispose!();
    await settle();
    expect(calls).toEqual([]);
  });
});
