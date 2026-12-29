import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, Activity, StrictMode, useEffect, useLayoutEffect, type ReactNode } from 'react';
import { createAnnotationId } from '@osdlabel/annotation';
import { createAnnotationContextId, type AnnotationContext } from '@osdlabel/annotation-context';
import { createImageId, type ImageSource } from '@osdlabel/viewer-api';
import { createAnnotationFromGeometry } from 'osdlabel';
import { useAnnotationTool } from '../../../src/hooks/useAnnotationTool.js';
import { AnnotatorProvider, useAnnotator } from '../../../src/state/annotator-context.js';
import { mount, unmountAll } from '../mount.js';

/**
 * An annotator given no `store`, which keeps to what it did before it could be
 * given one (#229). What differs with a store the host owns, whose state a mount
 * must keep, is in `state/annotator-store.test.tsx`. Mirrored for Solid in
 * `packages/solid/tests/unit/components/annotator-private-store.test.ts`; when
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

let latest: ReturnType<typeof useAnnotator> | undefined;
const contextState = () => latest!.store.getSnapshot().contextState;
type Actions = ReturnType<typeof useAnnotator>['actions'];
/** A child of the annotator that sets something up in a layout effect. */
const Child = ({ setUp }: { setUp?: ((actions: Actions) => void) | undefined }) => {
  const value = useAnnotator();
  latest = value;
  // Once per mount.
  useLayoutEffect(() => setUp?.(value.actions), []);
  return null;
};
const annotator = (setUp?: (actions: Actions) => void, beside?: ReactNode) => (
  <Annotator
    images={images}
    contexts={contexts}
    showFilmstrip={false}
    providerChildren={
      <>
        <Child setUp={setUp} />
        {beside}
      </>
    }
  />
);

afterEach(unmountAll);

describe('an annotator without a store', () => {
  const custom = (a: Actions) => {
    a.setActiveContext(ctx2);
    a.setDisplayedContexts([ctx2]);
  };
  const DEFAULT = { activeContextId: ctx1, displayedContextIds: [] };

  it.each([
    ['', annotator(custom)],
    [' under StrictMode', <StrictMode key="strict">{annotator(custom)}</StrictMode>],
  ])(
    'starts at the first context and displays no other, whatever a child set before%s',
    (_n, ui) => {
      mount(ui);
      expect(contextState()).toMatchObject(DEFAULT);
    },
  );

  it('starts there again when an <Activity> shows it again', () => {
    const tree = (mode: 'visible' | 'hidden') => <Activity mode={mode}>{annotator()}</Activity>;
    const m = mount(tree('visible'));
    act(() => custom(latest!.actions));
    expect(contextState()).toMatchObject({ activeContextId: ctx2, displayedContextIds: [ctx2] });
    m.rerender(tree('hidden'));
    m.rerender(tree('visible'));
    expect(contextState()).toMatchObject(DEFAULT);
  });

  it('keeps a tool a child chose before the contexts that enable it were there', () => {
    const Cell = () => {
      useAnnotationTool(undefined, imageId, true);
      return null;
    };
    mount(
      annotator(
        (a) => {
          a.assignImageToCell(0, imageId);
          a.setActiveTool('rectangle');
        },
        <Cell />,
      ),
    );
    expect(latest!.uiState.activeTool).toBe('rectangle');
  });

  it('still leaves a tool the contexts do not enable', () => {
    const Cell = () => {
      useAnnotationTool(undefined, imageId, true);
      return null;
    };
    mount(
      annotator(
        (a) => {
          a.assignImageToCell(0, imageId);
          a.setActiveTool('circle');
        },
        <Cell />,
      ),
    );
    expect(latest!.uiState.activeTool).toBe('select');
  });

  it('keeps a tool set by one child while another has yet to set the contexts', () => {
    // Each in its mount effect, the cell's in between.
    const InEffect = ({ run }: { run: (actions: Actions) => void }) => {
      const { actions } = useAnnotator();
      // Once per mount.
      useEffect(() => run(actions), []);
      return null;
    };
    const Cell = () => {
      useAnnotationTool(undefined, imageId, true);
      return null;
    };
    mount(
      <AnnotatorProvider>
        <Child />
        <InEffect run={(a) => a.setActiveTool('rectangle')} />
        <Cell />
        <InEffect
          run={(a) => {
            a.setContexts([...contexts]);
            a.setActiveContext(ctx1);
            a.assignImageToCell(0, imageId);
          }}
        />
      </AnnotatorProvider>,
    );
    expect(latest!.uiState.activeTool).toBe('rectangle');
  });

  // With a store of the host's, whose latest status must agree, it stays; in Solid it
  // always does.
  it('leaves a tool at its limit, though a child raises the limit in the same pass', () => {
    const limited = (maxCount: number): AnnotationContext[] => [
      { id: ctx1, label: '1', tools: [{ type: 'rectangle', maxCount }] },
    ];
    const Raises = () => {
      const { actions, constraintStatus } = useAnnotator();
      const { currentCount } = constraintStatus.rectangle;
      useEffect(() => {
        if (currentCount === 1) actions.setContexts(limited(2));
      }, [currentCount, actions]);
      return null;
    };
    const Cell = () => {
      useAnnotationTool(undefined, imageId, true);
      return null;
    };
    mount(
      <AnnotatorProvider>
        <Child
          setUp={(a) => {
            a.setContexts(limited(1));
            a.setActiveContext(ctx1);
            a.assignImageToCell(0, imageId);
            a.setActiveTool('rectangle');
          }}
        />
        <Raises />
        <Cell />
      </AnnotatorProvider>,
    );
    expect(latest!.uiState.activeTool).toBe('rectangle');
    act(() => latest!.actions.addAnnotation(rect('a')));
    expect(latest!.constraintStatus.rectangle).toMatchObject({ enabled: true, maxCount: 2 });
    expect(latest!.uiState.activeTool).toBe('select');
  });

  it('does not report a write a child makes as it unmounts', () => {
    const onAnnotationsChange = vi.fn();
    const Late = () => {
      const { actions } = useAnnotator();
      useEffect(() => () => actions.addAnnotation(rect('late')), [actions]);
      return null;
    };
    mount(
      <AnnotatorProvider onAnnotationsChange={onAnnotationsChange}>
        <Late />
      </AnnotatorProvider>,
    ).unmount();
    expect(onAnnotationsChange).not.toHaveBeenCalled();
  });
});
