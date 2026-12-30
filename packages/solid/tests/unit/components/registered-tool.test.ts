import { createComponent, untrack } from 'solid-js';
import { render } from 'solid-js/web';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { FabricOverlay } from '@osdlabel/fabric-osd';
import { createImageId } from '@osdlabel/viewer-api';
import { createAnnotationContextId, type AnnotationContext } from '@osdlabel/annotation-context';
import { ellipseTool } from '@osdlabel/ellipse';
import Toolbar from '../../../src/components/Toolbar.js';
import { useAnnotationTool } from '../../../src/hooks/useAnnotationTool.js';
import {
  AnnotatorProvider,
  useAnnotator,
  type AnnotatorProviderProps,
} from '../../../src/state/annotator-context.js';

/**
 * A tool from a package outside osdlabel, given to the provider as `tools`.
 * Mirrored by React's `components/registered-tool.test.tsx`.
 */

const imageId = createImageId('img1');
const contextId = createAnnotationContextId('ctx1');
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

let unmount: (() => void) | undefined;

function setup(props: Omit<AnnotatorProviderProps, 'children'>) {
  const { overlay, setMode, fire } = makeOverlay();
  const container = document.createElement('div');
  document.body.append(container);
  let annotator: ReturnType<typeof useAnnotator> | undefined;
  const dispose = render(
    () =>
      createComponent(AnnotatorProvider, {
        ...props,
        get children() {
          return untrack(() => {
            annotator = useAnnotator();
            annotator.actions.setContexts([context]);
            annotator.actions.setActiveContext(contextId);
            annotator.actions.assignImageToCell(0, imageId);
            useAnnotationTool(
              () => overlay,
              () => imageId,
              () => true,
            );
            return createComponent(Toolbar, {});
          });
        },
      }),
    container,
  );
  unmount = () => {
    dispose();
    container.remove();
  };
  const drag = (shiftKey = false) => {
    fire('mouse:down', 10, 20);
    fire('mouse:move', 50, 40, shiftKey);
    fire('mouse:up', 50, 40, shiftKey);
  };
  return {
    setMode,
    drag,
    activeTool: () => annotator!.uiState.activeTool,
    annotations: () => Object.values(annotator!.annotationState.byImage[imageId] ?? {}),
    button: () => document.querySelector<HTMLButtonElement>('[data-testid="tool-ellipse"]')!,
    click: (el: HTMLElement) => el.click(),
    press: (key: string) =>
      void document.body.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true })),
  };
}

describe('a tool given to the provider', () => {
  afterEach(() => {
    unmount?.();
    unmount = undefined;
  });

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
