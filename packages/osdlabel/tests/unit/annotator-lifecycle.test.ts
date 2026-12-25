import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AnnotationId } from '@osdlabel/annotation';
import type { ImageId } from '@osdlabel/viewer-api';
import type { OsdAnnotation } from '../../src/types.js';
import type { AnnotationTool } from '@osdlabel/fabric-annotations';
import {
  createAnnotatorLifecycle,
  isSelectionShown,
  retireTool,
} from '../../src/annotator-lifecycle.js';

function fakeTool(deactivate: () => void = () => {}) {
  const calls: string[] = [];
  const tool = {
    cancel: () => void calls.push('cancel'),
    deactivate: () => {
      calls.push('deactivate');
      deactivate();
    },
  } as unknown as AnnotationTool;
  return { tool, calls };
}

describe('retireTool', () => {
  const boom = new Error('boom');
  const throwing = () => {
    throw boom;
  };
  const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
  beforeEach(() => logged.mockClear());
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('only deactivates while the provider stays, and discards first when it goes', () => {
    const lifecycle = createAnnotatorLifecycle();
    const staying = fakeTool();
    retireTool(staying.tool, lifecycle);
    expect(staying.calls).toEqual(['deactivate']);

    lifecycle.unmounting = true;
    const going = fakeTool();
    retireTool(going.tool, lifecycle);
    expect(going.calls).toEqual(['cancel', 'deactivate']);
  });

  it('reports an error as uncaught while the provider stays', () => {
    const reported = vi.fn();
    vi.stubGlobal('reportError', reported);
    retireTool(fakeTool(throwing).tool, createAnnotatorLifecycle());
    expect(reported).toHaveBeenCalledWith(boom);
    expect(logged).not.toHaveBeenCalled();
  });

  it('throws it from a timer where there is no reportError', () => {
    vi.stubGlobal('reportError', undefined);
    vi.useFakeTimers();
    retireTool(fakeTool(throwing).tool, createAnnotatorLifecycle());
    expect(() => vi.runAllTimers()).toThrow(boom);
  });

  it('deactivates even when discarding the stroke throws', () => {
    const lifecycle = createAnnotatorLifecycle();
    lifecycle.unmounting = true;
    const { tool, calls } = fakeTool();
    tool.cancel = throwing;
    retireTool(tool, lifecycle);
    expect(calls).toEqual(['deactivate']);
    expect(logged).toHaveBeenCalledTimes(1);
  });

  it('logs it when the provider is going', () => {
    const lifecycle = createAnnotatorLifecycle();
    lifecycle.unmounting = true;
    retireTool(fakeTool(throwing).tool, lifecycle);
    expect(logged).toHaveBeenCalledTimes(1);
    expect(logged.mock.calls[0]![1]).toBe(boom);
  });
});

describe('replaceAnnotations', () => {
  it('writes between the two calls of each listener, until it unsubscribes', () => {
    const lifecycle = createAnnotatorLifecycle();
    const order: string[] = [];
    const unsubscribe = lifecycle.onAnnotationsReplace(() => {
      order.push('before');
      return () => void order.push('after');
    });
    lifecycle.onAnnotationsReplace(() => undefined);
    lifecycle.replaceAnnotations(() => void order.push('write'));
    expect(order).toEqual(['before', 'write', 'after']);
    unsubscribe();
    lifecycle.replaceAnnotations(() => void order.push('write'));
    expect(order).toEqual(['before', 'write', 'after', 'write']);
  });

  it('survives a listener that throws, before or after the write', () => {
    const reported = vi.fn();
    vi.stubGlobal('reportError', reported);
    const [first, second] = [new Error('before'), new Error('after')];
    const lifecycle = createAnnotatorLifecycle();
    const other = vi.fn();
    lifecycle.onAnnotationsReplace(() => {
      throw first;
    });
    lifecycle.onAnnotationsReplace(() => () => {
      throw second;
    });
    lifecycle.onAnnotationsReplace(() => other);
    const write = vi.fn();
    lifecycle.replaceAnnotations(write);
    expect(write).toHaveBeenCalledTimes(1);
    expect(other).toHaveBeenCalledTimes(1);
    expect(reported.mock.calls).toEqual([[first], [second]]);
    vi.unstubAllGlobals();
  });
});

describe('isSelectionShown', () => {
  const id = 'a1' as AnnotationId;
  const [one, two] = ['img-1', 'img-2'] as [ImageId, ImageId];
  const annotations = {
    byImage: { [one]: { [id]: {} as OsdAnnotation }, [two]: {} },
    changeCounter: 0,
  };
  const ui = (gridAssignments: Record<number, ImageId>, gridColumns = 1) => ({
    selectedAnnotationId: id,
    gridAssignments,
    gridColumns,
    gridRows: 1,
  });

  it('is true only while a cell inside the grid shows the image it is on', () => {
    expect(isSelectionShown(ui({ 0: one }), annotations)).toBe(true);
    expect(isSelectionShown(ui({ 0: two }), annotations)).toBe(false);
    expect(isSelectionShown(ui({ 0: two, 1: one }, 2), annotations)).toBe(true);
    // Kept for a later expand, but outside the grid as it is.
    expect(isSelectionShown(ui({ 0: two, 1: one }), annotations)).toBe(false);
    expect(isSelectionShown(ui({}), annotations)).toBe(false);
  });

  it('is false with nothing selected, an unknown selection or a partial state', () => {
    const shown = ui({ 0: one });
    expect(isSelectionShown({ ...shown, selectedAnnotationId: null }, annotations)).toBe(false);
    expect(
      isSelectionShown({ ...shown, selectedAnnotationId: 'gone' as AnnotationId }, annotations),
    ).toBe(false);
    expect(isSelectionShown({ selectedAnnotationId: id }, annotations)).toBe(false);
  });
});
