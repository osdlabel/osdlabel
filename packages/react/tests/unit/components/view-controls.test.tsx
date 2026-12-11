import { describe, it, expect, afterEach } from 'vitest';
import { createImageId, type CellTransform, type ImageId } from '@osdlabel/viewer-api';
import { ViewControls } from '../../../src/components/ViewControls.js';
import { unmountAll } from '../mount.js';
import { renderAnnotator, type ProviderProps } from '../render-annotator.js';

/**
 * The React counterpart of Solid's `components/view-controls.test.ts`: the
 * reset button is shown only when a reset would change the active cell,
 * compared against the cell's initial transform (the provider's
 * `getInitialCellTransform`), not the default (#256). Through the real
 * provider, whose `activeInitialCellTransform` is memoised by value.
 */
describe('ViewControls reset button', () => {
  const IMG_A = createImageId('img-a');
  const stored: Partial<Record<ImageId, Partial<CellTransform>>> = {
    [IMG_A]: { rotation: 90 },
  };

  afterEach(() => {
    unmountAll();
  });

  function setup(props: ProviderProps = {}) {
    const h = renderAnnotator(props, <ViewControls />);
    const resetShown = () => document.querySelector('[data-testid="view-reset"]') !== null;
    return { h, resetShown };
  }

  it('with getInitialCellTransform: hidden at the initial transform, shown otherwise', () => {
    const { h, resetShown } = setup({ getInitialCellTransform: (id) => stored[id] });
    h.run((a) => a.assignImageToCell(0, IMG_A));
    // Already at its stored orientation: a reset would do nothing.
    expect(resetShown()).toBe(false);

    h.run((a) => a.rotateActiveImageCW());
    expect(resetShown()).toBe(true);

    // At identity, which is not this image's initial transform.
    h.run((a) => a.setActiveImageTransform({ rotation: 0 }));
    expect(resetShown()).toBe(true);

    h.run((a) => a.resetActiveImageView());
    expect(resetShown()).toBe(false);
  });

  it('follows a change to getInitialCellTransform', () => {
    const { h, resetShown } = setup({ getInitialCellTransform: (id) => stored[id] });
    h.run((a) => a.assignImageToCell(0, IMG_A));
    expect(resetShown()).toBe(false);

    // A new inline function with an equal result changes nothing downstream.
    const before = h.current.activeInitialCellTransform;
    h.rerender({ getInitialCellTransform: () => ({ rotation: 90 }) });
    expect(h.current.activeInitialCellTransform).toBe(before);

    h.rerender({ getInitialCellTransform: () => ({ rotation: 180 }) });
    expect(resetShown()).toBe(true);
  });

  it('without the prop: shown exactly when the cell differs from the default', () => {
    const { h, resetShown } = setup();
    h.run((a) => a.assignImageToCell(0, IMG_A));
    expect(resetShown()).toBe(false);

    h.run((a) => a.rotateActiveImageCW());
    expect(resetShown()).toBe(true);

    h.run((a) => a.resetActiveImageView());
    expect(resetShown()).toBe(false);

    h.run((a) => a.toggleActiveImageNegative());
    expect(resetShown()).toBe(true);
  });
});
