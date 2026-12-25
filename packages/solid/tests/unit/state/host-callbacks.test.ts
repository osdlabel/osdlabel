import { describe, it, expect, vi, afterEach } from 'vitest';
import { createComponent, onMount, untrack } from 'solid-js';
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
  readonly onChildMount?: (a: Actions) => void;
};
let actions: Actions | undefined;
let dispose: (() => void) | undefined;
const run = (fn: (a: Actions) => void): void => fn(actions!);

/** Mounts a provider with a child that calls `onChildMount` in its `onMount`. */
function mountProvider({ onChildMount, ...props }: HostProps): void {
  dispose = render(
    () =>
      createComponent(AnnotatorProvider, {
        ...props,
        get children() {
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

  it('is not called for the contexts <Annotator> is mounted with', () => {
    const { calls, onConstraintChange } = recorder();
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
              onMount(() => ctx.actions.assignImageToCell(0, imageId));
              return null;
            });
          },
        }),
      document.createElement('div'),
    );
    expect(calls).toEqual([]);

    run((a) => a.addAnnotation(rect('a1')));
    expect(calls).toHaveLength(1);
    expect(calls[0]!.rectangle).toEqual({ enabled: true, currentCount: 1, maxCount: 2 });
  });

  it('is not called for what a child sets up as it mounts, and then once per change', () => {
    const { calls, onConstraintChange } = recorder();
    mountProvider({ onConstraintChange, onChildMount: setUp });
    expect(calls).toEqual([]);

    run((a) => a.addAnnotation(rect('a1')));
    run((a) => a.addAnnotation(rect('a2')));
    expect(calls.map((s) => s.rectangle)).toEqual([
      { enabled: true, currentCount: 1, maxCount: 2 },
      { enabled: false, currentCount: 2, maxCount: 2 },
    ]);
  });

  it('is not called by a write that leaves the status as it was', () => {
    const { calls, onConstraintChange } = recorder();
    mountProvider({
      initialAnnotations: byImage(rect('a1')),
      onConstraintChange,
      onChildMount: setUp,
    });
    run((a) => a.updateAnnotation(createAnnotationId('a1'), imageId, { label: 'moved' }));
    run((a) => a.setDisplayedContexts([contextA]));
    run((a) => a.setContexts([...contexts]));
    run((a) => a.setActiveTool('select'));
    expect(calls).toEqual([]);

    run((a) => a.setActiveContext(null));
    expect(calls).toHaveLength(1);
    expect(calls[0]!.rectangle.enabled).toBe(false);
  });
});
