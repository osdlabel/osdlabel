import { act } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { FabricOverlay } from '@osdlabel/fabric-osd';
import type { AnnotationContext } from '@osdlabel/annotation-context';
import { ellipseTool } from '@osdlabel/ellipse';
import Toolbar from '../../../src/components/Toolbar.js';
import { useAnnotationTool } from '../../../src/hooks/useAnnotationTool.js';
import { contextId, imageId } from '../fixtures.js';
import { unmountAll } from '../mount.js';
import { renderAnnotator, type ProviderProps } from '../render-annotator.js';

/**
 * A tool from a package outside osdlabel, given to the provider as `tools`.
 * Mirrored by Solid's `components/registered-tool.test.ts`.
 */

const context: AnnotationContext = {
  id: contextId,
  label: 'Test',
  tools: [{ type: 'ellipse', maxCount: 1 }],
};

type Listener = (event: unknown) => void;

/** An overlay whose canvas the test presses on, at image points. */
function makeOverlay() {
  const listeners = new Map<string, Listener>();
  const canvas = {
    on: (event: string, listener: Listener) => void listeners.set(event, listener),
    off: () => {},
    add: () => {},
    remove: () => {},
    requestRenderAll: () => {},
    getObjects: () => [],
    getActiveObject: () => undefined,
    discardActiveObject: () => {},
  };
  const setMode = vi.fn();
  const overlay = {
    canvas,
    setMode,
    imageToScreen: (p: unknown) => p,
    getImageSize: () => ({ width: 100, height: 100 }),
    onDoubleClick: () => () => {},
    onPointerCancel: () => () => {},
  } as unknown as FabricOverlay;
  const fire = (event: string, x: number, y: number, shiftKey = false) =>
    listeners.get(event)?.({ e: { shiftKey }, scenePoint: { x, y } });
  return { overlay, setMode, fire };
}

function setup(props: ProviderProps) {
  const { overlay, setMode, fire } = makeOverlay();
  function Cell() {
    useAnnotationTool(overlay, imageId, true);
    return null;
  }
  const h = renderAnnotator(
    props,
    <>
      <Toolbar />
      <Cell />
    </>,
  );
  h.run((actions) => {
    actions.setContexts([context]);
    actions.setActiveContext(contextId);
    actions.assignImageToCell(0, imageId);
  });
  const drag = (shiftKey = false) =>
    act(() => {
      fire('mouse:down', 10, 20);
      fire('mouse:move', 50, 40, shiftKey);
      fire('mouse:up', 50, 40, shiftKey);
    });
  return {
    setMode,
    drag,
    activeTool: () => h.current.uiState.activeTool,
    annotations: () => Object.values(h.current.annotationState.byImage[imageId] ?? {}),
    button: () => document.querySelector<HTMLButtonElement>('[data-testid="tool-ellipse"]')!,
    click: (el: HTMLElement) => act(() => el.click()),
    press: (key: string) =>
      act(
        () =>
          void document.body.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true })),
      ),
  };
}

describe('a tool given to the provider', () => {
  afterEach(unmountAll);

  it('is offered under its own label, with its count', () => {
    const h = setup({ tools: [ellipseTool] });
    expect(h.button().textContent).toBe('Ellipse 0/1');
    expect(h.button().disabled).toBe(false);
  });

  it('draws its geometry, and stops at its limit', () => {
    const h = setup({ tools: [ellipseTool] });
    h.click(h.button());
    expect(h.setMode).toHaveBeenLastCalledWith('annotation');
    h.drag();
    expect(h.annotations()).toHaveLength(1);
    expect(h.annotations()[0]).toMatchObject({
      toolType: 'ellipse',
      geometry: {
        type: 'ellipse',
        center: { x: 30, y: 30 },
        radiusX: 20,
        radiusY: 10,
        rotation: 0,
      },
    });
    expect(h.button().textContent).toBe('Ellipse 1/1');
    expect(h.button().disabled).toBe(true);
    expect(h.activeTool()).toBe('select');
  });

  it('draws a circle with Shift held', () => {
    const h = setup({ tools: [ellipseTool] });
    h.click(h.button());
    h.drag(true);
    expect(h.annotations()[0]?.geometry).toMatchObject({
      center: { x: 20, y: 30 },
      radiusX: 10,
      radiusY: 10,
    });
  });

  it('has its default shortcut', () => {
    const h = setup({ tools: [ellipseTool] });
    h.press('e');
    expect(h.activeTool()).toBe('ellipse');
  });

  it('has the shortcut the host gives it instead', () => {
    const h = setup({ tools: [ellipseTool], keyboardShortcuts: { ellipseTool: 'o' } });
    h.press('e');
    expect(h.activeTool()).toBe(null);
    h.press('o');
    expect(h.activeTool()).toBe('ellipse');
  });

  it('is shown disabled when a context names it and nobody registered it', () => {
    const h = setup({});
    expect(h.button().textContent).toBe('ellipse 0');
    expect(h.button().disabled).toBe(true);
    h.press('e');
    expect(h.activeTool()).toBe(null);
  });
});
