import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AnnotationTool } from '@osdlabel/fabric-annotations';
import { createAnnotatorLifecycle, retireTool } from '../../src/annotator-lifecycle.js';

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

  it('logs it when the provider is going', () => {
    const lifecycle = createAnnotatorLifecycle();
    lifecycle.unmounting = true;
    retireTool(fakeTool(throwing).tool, lifecycle);
    expect(logged).toHaveBeenCalledTimes(1);
    expect(logged.mock.calls[0]![1]).toBe(boom);
  });
});

describe('onAnnotationsReplaced', () => {
  it('calls each listener until it unsubscribes', () => {
    const lifecycle = createAnnotatorLifecycle();
    const listener = vi.fn();
    const unsubscribe = lifecycle.onAnnotationsReplaced(listener);
    lifecycle.notifyAnnotationsReplaced();
    unsubscribe();
    lifecycle.notifyAnnotationsReplaced();
    expect(listener).toHaveBeenCalledTimes(1);
  });
});
