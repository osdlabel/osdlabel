import { afterEach, describe, expect, it, vi } from 'vitest';
import { createComponent, createEffect, onCleanup, untrack, type JSX } from 'solid-js';
import { render } from 'solid-js/web';
import { createAnnotationId } from '@osdlabel/annotation';
import { createAnnotationContextId, type AnnotationContext } from '@osdlabel/annotation-context';
import { createImageId, type ImageSource } from '@osdlabel/viewer-api';
import { createAnnotationFromGeometry } from 'osdlabel';
import { useAnnotationTool } from '../../../src/hooks/useAnnotationTool.js';
import {
  AnnotatorProvider,
  useAnnotator,
  type AnnotatorProviderProps,
} from '../../../src/state/annotator-context.js';

/**
 * An annotator given no `store`, which keeps to what it did before it could be
 * given one (#229). What differs with a store the host owns, whose state a mount
 * must keep, is in `state/annotator-store.test.ts`. Mirrored for React in
 * `packages/react/tests/unit/components/annotator-private-store.test.tsx`; when
 * a child's setup lands differs, and so do some of the tests.
 */

// The grid mounts OSD viewers, which jsdom cannot host.
vi.mock('../../../src/components/GridView.js', () => ({ default: () => null }));
const { default: Annotator } = await import('../../../src/components/Annotator.js');

const imageId = createImageId('img-1');
const images: readonly ImageSource[] = [{ id: imageId, tileSource: 'x.png' }];
const [ctx1, ctx2] = [createAnnotationContextId('ctx-1'), createAnnotationContextId('ctx-2')];
const contexts: readonly AnnotationContext[] = [ctx1, ctx2].map((id) => ({
  id,
  label: id,
  tools: [{ type: 'rectangle' }],
}));
const rect = (id: string) =>
  createAnnotationFromGeometry(
    { type: 'rectangle', origin: { x: 0, y: 0 }, width: 10, height: 10, rotation: 0 },
    { id: createAnnotationId(id), imageId, contextId: ctx1, toolType: 'rectangle' },
  );

type Value = ReturnType<typeof useAnnotator>;
let latest: Value | undefined;
let dispose: (() => void) | undefined;
afterEach(() => {
  dispose?.();
  dispose = undefined;
});

/** Mounts an `<Annotator>` whose child runs `setUp` in its body. */
function mountAnnotator(setUp?: (value: Value) => void): void {
  dispose = render(
    () =>
      createComponent(Annotator, {
        images,
        contexts,
        showFilmstrip: false,
        get providerChildren() {
          return untrack(() => {
            latest = useAnnotator();
            setUp?.(latest);
            return null;
          });
        },
      }),
    document.createElement('div'),
  );
}
/** Mounts a bare provider whose child runs `setUp` in its body. */
function mountProvider(
  setUp: (value: Value) => void,
  props: Omit<AnnotatorProviderProps, 'children'> = {},
): void {
  dispose = render(
    () =>
      createComponent(AnnotatorProvider, {
        ...props,
        get children() {
          return untrack(() => {
            latest = useAnnotator();
            setUp(latest);
            return null as unknown as JSX.Element;
          });
        },
      }),
    document.createElement('div'),
  );
}

describe('an annotator without a store', () => {
  it('displays no other context, whatever a child set before, whose active context stays', () => {
    // A child's body runs after the contexts are set, and before the effect that
    // follows `displayedContextIds`.
    mountAnnotator(({ actions }) => {
      actions.setActiveContext(ctx2);
      actions.setDisplayedContexts([ctx2]);
    });
    expect(latest!.contextState).toMatchObject({ activeContextId: ctx2, displayedContextIds: [] });
  });

  it('keeps a tool a child chose, which only the contexts enable', () => {
    mountAnnotator(({ actions }) => {
      actions.assignImageToCell(0, imageId);
      actions.setActiveTool('rectangle');
      useAnnotationTool(
        () => undefined,
        () => imageId,
        () => true,
      );
    });
    expect(latest!.uiState.activeTool).toBe('rectangle');
  });

  it("runs a child's effect on the constraint status before onAnnotationsChange", () => {
    const order: string[] = [];
    mountProvider(
      ({ actions, constraintStatus }) => {
        actions.setContexts([...contexts]);
        actions.setActiveContext(ctx1);
        actions.assignImageToCell(0, imageId);
        createEffect(() => {
          order.push(`child ${constraintStatus().rectangle.currentCount}`);
        });
      },
      { onAnnotationsChange: (all) => void order.push(`host ${all.length}`) },
    );
    expect(order).toEqual(['child 0']);
    const run = (write: (actions: Value['actions']) => void) => {
      order.length = 0;
      write(latest!.actions);
      return [...order];
    };
    const a = createAnnotationId('a');
    expect(run((x) => x.addAnnotation(rect('a')))).toEqual(['child 1', 'host 1']);
    expect(run((x) => x.updateAnnotation(a, imageId, { label: 'x' }))).toEqual([
      'child 1',
      'host 1',
    ]);
    expect(run((x) => x.deleteAnnotation(a, imageId))).toEqual(['child 0', 'host 0']);
    expect(run((x) => x.loadAnnotations({}))).toEqual(['child 0', 'host 0']);
  });

  it('leaves the constraint status alone when annotations change with no image shown', () => {
    let runs = 0;
    mountProvider(({ actions, constraintStatus }) => {
      actions.setContexts([...contexts]);
      actions.setActiveContext(ctx1);
      createEffect(() => {
        constraintStatus();
        runs += 1;
      });
    });
    runs = 0;
    latest!.actions.addAnnotation(rect('a'));
    expect(runs).toBe(0);
  });

  // React lets go of the tool: it judges by the status it rendered, before the child's write.
  it('keeps a tool at its limit when a child raises the limit in the same pass', () => {
    const limited = (maxCount: number): AnnotationContext[] => [
      { id: ctx1, label: '1', tools: [{ type: 'rectangle', maxCount }] },
    ];
    mountProvider(({ actions, constraintStatus }) => {
      actions.setContexts(limited(1));
      actions.setActiveContext(ctx1);
      actions.assignImageToCell(0, imageId);
      actions.setActiveTool('rectangle');
      createEffect(() => {
        const { currentCount, maxCount } = constraintStatus().rectangle;
        if (currentCount === 1 && maxCount === 1) actions.setContexts(limited(2));
      });
      useAnnotationTool(
        () => undefined,
        () => imageId,
        () => true,
      );
    });
    expect(latest!.uiState.activeTool).toBe('rectangle');
    latest!.actions.addAnnotation(rect('a'));
    expect(latest!.constraintStatus().rectangle).toMatchObject({ enabled: true, maxCount: 2 });
    expect(latest!.uiState.activeTool).toBe('rectangle');
  });

  // What did change without a store: React never made this call.
  it('does not report a write a child makes as it unmounts', () => {
    const onAnnotationsChange = vi.fn();
    mountProvider(
      ({ actions }) => {
        createEffect(() => onCleanup(() => actions.addAnnotation(rect('late'))));
      },
      { onAnnotationsChange },
    );
    dispose!();
    dispose = undefined;
    expect(onAnnotationsChange).not.toHaveBeenCalled();
  });
});
