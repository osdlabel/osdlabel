import { describe, it, expect, afterEach } from 'vitest';
import { createComponent, createSignal, untrack } from 'solid-js';
import { render } from 'solid-js/web';
import { createImageId, type CellTransform, type ImageId } from '@osdlabel/viewer-api';
import {
  AnnotatorProvider,
  useAnnotator,
  type AnnotatorProviderProps,
} from '../../../src/state/annotator-context.js';
import { ViewControls } from '../../../src/components/ViewControls.js';

/**
 * Whether the view controls offer a reset (#256). The button is shown only when
 * a reset would change the active cell: against the cell's initial transform
 * (the provider's `getInitialCellTransform`), not the default. Through the real
 * provider, since the comparison is wired through it. React covers the same in
 * its `components/view-controls.test.tsx`.
 */
describe('ViewControls reset button', () => {
  const IMG_A = createImageId('img-a');
  const stored: Partial<Record<ImageId, Partial<CellTransform>>> = {
    [IMG_A]: { rotation: 90 },
  };

  let dispose: (() => void) | undefined;
  afterEach(() => {
    dispose?.();
    dispose = undefined;
    document.body.innerHTML = '';
  });

  type Getter = AnnotatorProviderProps['getInitialCellTransform'];

  function setup(initial?: Getter) {
    const [getter, setGetter] = createSignal<Getter>(initial);
    let annotator: ReturnType<typeof useAnnotator> | undefined;
    const container = document.createElement('div');
    document.body.append(container);
    dispose = render(
      () =>
        createComponent(AnnotatorProvider, {
          get getInitialCellTransform() {
            return getter();
          },
          get children() {
            // Untracked, as a component body is (see useAnnotationTool.config.test.ts).
            untrack(() => {
              annotator = useAnnotator();
            });
            return createComponent(ViewControls, {});
          },
        }),
      container,
    );
    expect(annotator).toBeDefined();
    const resetShown = () => container.querySelector('[data-testid="view-reset"]') !== null;
    return { annotator: annotator!, actions: annotator!.actions, resetShown, setGetter };
  }

  it('with getInitialCellTransform: hidden at the initial transform, shown otherwise', () => {
    const { actions, resetShown } = setup((id) => stored[id]);
    actions.assignImageToCell(0, IMG_A);
    // Already at its stored orientation: a reset would do nothing.
    expect(resetShown()).toBe(false);

    actions.rotateActiveImageCW();
    expect(resetShown()).toBe(true);

    // At identity, which is not this image's initial transform.
    actions.setActiveImageTransform({ rotation: 0 });
    expect(resetShown()).toBe(true);

    actions.resetActiveImageView();
    expect(resetShown()).toBe(false);
  });

  it('follows a change to getInitialCellTransform', () => {
    const { annotator, actions, resetShown, setGetter } = setup((id) => stored[id]);
    actions.assignImageToCell(0, IMG_A);
    expect(resetShown()).toBe(false);

    // A new function with an equal result changes nothing downstream.
    const before = annotator.activeInitialCellTransform;
    setGetter(() => () => ({ rotation: 90 }));
    expect(annotator.activeInitialCellTransform).toBe(before);

    setGetter(() => () => ({ rotation: 180 }));
    expect(resetShown()).toBe(true);
  });

  it('without the prop: shown exactly when the cell differs from the default', () => {
    const { actions, resetShown } = setup();
    actions.assignImageToCell(0, IMG_A);
    expect(resetShown()).toBe(false);

    actions.rotateActiveImageCW();
    expect(resetShown()).toBe(true);

    actions.resetActiveImageView();
    expect(resetShown()).toBe(false);

    actions.toggleActiveImageNegative();
    expect(resetShown()).toBe(true);
  });
});
