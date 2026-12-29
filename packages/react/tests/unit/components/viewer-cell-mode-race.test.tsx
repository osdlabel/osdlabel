import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act } from 'react';
import { createAnnotationContextId } from '@osdlabel/annotation-context';
import { renderAnnotator } from '../render-annotator.js';
import { unmountAll } from '../mount.js';
import { byImage, imageId, rect } from '../fixtures.js';

/**
 * The React counterpart of Solid's `components/viewer-cell-mode-race.test.ts`,
 * run against the real provider. A rebuild builds its objects asynchronously
 * and adds them together once all have settled. `setMode` sweeps only what is
 * on the canvas and does nothing for an unchanged mode, so an object given the
 * mode before it was added kept a mode that changed in between (#153).
 */

/** A canvas object as far as the interaction mode is concerned. */
interface FakeObject {
  id?: string;
  selectable: boolean;
  evented: boolean;
  _readOnly?: boolean;
  set(key: string, value: unknown): void;
}
const objects: FakeObject[] = [];
const fakeCanvas = {
  getObjects: () => objects,
  add: vi.fn((...added: FakeObject[]) => objects.push(...added)),
  remove: vi.fn((...removed: FakeObject[]) => {
    for (const o of removed) {
      const at = objects.indexOf(o);
      if (at >= 0) objects.splice(at, 1);
    }
  }),
  on: vi.fn(),
  off: vi.fn(),
  requestRenderAll: vi.fn(),
  discardActiveObject: vi.fn(),
  getActiveObject: () => undefined,
};

/** Per annotation id, what its object build waits on before resolving. */
const buildGates = new Map<string, Promise<void>>();
/** Ids whose object build has resolved. */
const built: string[] = [];

/** Captures the OSD `'open'` handler so the test can fire it. */
const openHandlers: (() => void)[] = [];

const fakeViewer = {
  addHandler: vi.fn((event: string, handler: () => void) => {
    if (event === 'open') openHandlers.push(handler);
  }),
  removeHandler: vi.fn(),
  close: vi.fn(),
  destroy: vi.fn(),
  world: { getItemCount: () => 0, getItemAt: () => undefined },
  viewport: {},
};

vi.mock('openseadragon', () => ({ default: () => fakeViewer }));

/**
 * The overlay's mode contract, as `FabricOverlay` keeps it: `setMode` sweeps
 * what is on the canvas, once, and does nothing for the mode it is already in.
 */
type Mode = 'navigation' | 'annotation' | 'paint';
let mode: Mode = 'navigation';
const applyModeToObject = (obj: FakeObject, readOnly: boolean): void => {
  const interactive = mode === 'annotation' && !readOnly;
  obj.selectable = interactive;
  obj.evented = interactive;
};
const setMode = (next: Mode): void => {
  if (next === mode) return;
  mode = next;
  for (const obj of objects) applyModeToObject(obj, obj._readOnly === true);
};

vi.mock('@osdlabel/fabric-osd', () => ({
  FabricOverlay: class {
    destroy = vi.fn();
    canvas = fakeCanvas;
    applyViewTransform = vi.fn();
    applyImageFilters = vi.fn();
    applyModeToObject = applyModeToObject;
    onSync = () => () => {};
    onPointerCancel = () => () => {};
    setMode = setMode;
    overlayElement = null;
  },
  DecorationLayer: class {
    destroy = vi.fn();
    setDecorations = vi.fn();
    onDomDecorations = vi.fn(() => () => {});
  },
}));

vi.mock('@osdlabel/osd-helper', async () => ({
  ...(await vi.importActual<typeof import('@osdlabel/osd-helper')>('@osdlabel/osd-helper')),
  // The stub viewer has no drawer to correct; `prepareViewer` has its own tests.
  prepareViewer: vi.fn(),
  DEFAULT_VIEWER_OPTIONS: {},
  openImage: vi.fn(),
}));

vi.mock('@osdlabel/fabric-annotations', async () => {
  const actual = await vi.importActual<typeof import('@osdlabel/fabric-annotations')>(
    '@osdlabel/fabric-annotations',
  );
  return {
    ...actual,
    createFabricObjectFromRawData: vi.fn(
      async (annotation: Parameters<typeof actual.createFabricObjectFromRawData>[0]) => {
        await buildGates.get(annotation.id);
        // Fabric's own defaults: interactive until the overlay says otherwise.
        const obj: FakeObject = {
          id: annotation.id,
          selectable: true,
          evented: true,
          set(key, value) {
            (obj as unknown as Record<string, unknown>)[key] = value;
          },
        };
        built.push(annotation.id);
        return obj as unknown as Awaited<ReturnType<typeof actual.createFabricObjectFromRawData>>;
      },
    ),
  };
});

vi.mock('../../../src/hooks/useAnnotationTool.js', () => ({
  useAnnotationTool: () => undefined,
}));

const { default: ViewerCell } = await import('../../../src/components/ViewerCell.js');

const activeContext = createAnnotationContextId('ctx-active');
const otherContext = createAnnotationContextId('ctx-other');

function mountCell(): void {
  const h = renderAnnotator(
    {
      initialAnnotations: byImage(
        rect('early', { contextId: activeContext }),
        rect('other-context', { contextId: otherContext }),
        rect('late', { contextId: activeContext }),
      ),
    },
    <ViewerCell
      imageSource={{ id: imageId, tileSource: 'x.png' }}
      isActive
      cellIndex={0}
      onActivate={() => {}}
    />,
  );
  h.run((a) => {
    a.setContexts([
      { id: activeContext, label: 'Active', tools: [{ type: 'rectangle' }] },
      { id: otherContext, label: 'Other', tools: [{ type: 'rectangle' }] },
    ]);
    a.setActiveContext(activeContext);
    a.setDisplayedContexts([otherContext]);
  });
  act(() => openHandlers[0]!());
}

/** Interaction flags by id, for every annotation object on the canvas. */
const flags = () =>
  Object.fromEntries(objects.map((o) => [o.id, { selectable: o.selectable, evented: o.evented }]));
const INERT = { selectable: false, evented: false };
const INTERACTIVE = { selectable: true, evented: true };

describe('ViewerCell applies the mode current when its objects land (#153)', () => {
  beforeEach(() => {
    objects.length = 0;
    openHandlers.length = 0;
    built.length = 0;
    buildGates.clear();
    mode = 'navigation';
  });
  afterEach(unmountAll);

  /**
   * Mounts the cell in `from`, holds the last annotation's build open until
   * the others have resolved, and switches to `to` in between.
   */
  async function switchModeMidRebuild(from: Mode, to: Mode): Promise<void> {
    let release: () => void = () => {};
    buildGates.set('late', new Promise<void>((resolve) => (release = resolve)));
    setMode(from);
    mountCell();
    await vi.waitFor(() => expect(built).toEqual(['early', 'other-context']));
    // Nothing is on the canvas yet, so the mode switch's sweep finds no object.
    expect(objects).toHaveLength(0);
    setMode(to);
    release();
    await vi.waitFor(() => expect(objects).toHaveLength(3));
  }

  it('leaves nothing draggable when paint mode begins mid-rebuild', async () => {
    await switchModeMidRebuild('annotation', 'paint');
    expect(flags()).toEqual({ early: INERT, 'other-context': INERT, late: INERT });
  });

  it('makes the active context interactive when annotation mode begins mid-rebuild', async () => {
    await switchModeMidRebuild('navigation', 'annotation');
    // A displayed context that is not the active one stays inert in any mode.
    expect(flags()).toEqual({ early: INTERACTIVE, 'other-context': INERT, late: INTERACTIVE });
  });
});
