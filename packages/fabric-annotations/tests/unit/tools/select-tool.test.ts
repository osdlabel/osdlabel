import { describe, it, expect, beforeEach, afterEach, vi, type Mock } from 'vitest';
import { SelectTool } from '../../../src/tools/select-tool.js';
import { RectangleTool } from '../../../src/tools/rectangle-tool.js';
import type { ToolOverlay } from '../../../src/types.js';
import type { ToolCallbacks } from '../../../src/tools/base-tool.js';
import { buildFabricObjectFromGeometry } from '../../../src/build-fabric-object.js';
import {
  finishRebuild,
  reconcileSelection,
  removeForRebuild,
  selectAfterRebuild,
} from '../../../src/canvas-selection.js';
import { getFabricOptions } from '../../../src/fabric-utils.js';
import {
  createAnnotationId,
  DEFAULT_ANNOTATION_STYLE,
  type AnnotationId,
  type BaseAnnotation,
  type VectorGeometry,
} from '@osdlabel/annotation';
import { createImageId } from '@osdlabel/viewer-api';
import type { KeyboardShortcutMap } from '@osdlabel/viewer-api';
import { createAnnotationContextId } from '@osdlabel/annotation-context';
import { ActiveSelection, FabricObject, Polygon, type Canvas } from 'fabric';
import { MASK_RAW_FORMAT, type MaskRawAnnotationData } from '@osdlabel/annotation';
import { BoundedDenseMaskBuffer, encodeCanonical, stampCircle } from '@osdlabel/mask';
import { buildMaskFabricObject } from '../../../src/mask-fabric-object.js';
import { createTestKeyboardShortcuts, createMockToolOverlay } from '../test-helpers.js';
import {
  click,
  controlNames,
  controlPoint,
  disposeCanvases,
  forward,
  gesture,
  openCanvas,
} from '../canvas-harness.js';

describe('SelectTool', () => {
  let tool: SelectTool;
  let mockOverlay: ToolOverlay;
  let mockCanvas: {
    on: ReturnType<typeof vi.fn>;
    off: ReturnType<typeof vi.fn>;
    discardActiveObject: ReturnType<typeof vi.fn>;
    requestRenderAll: ReturnType<typeof vi.fn>;
    getActiveObject: ReturnType<typeof vi.fn>;
    getActiveObjects: ReturnType<typeof vi.fn>;
    remove: ReturnType<typeof vi.fn>;
  };
  let mockCallbacks: ToolCallbacks;
  // Fabric supports multiple handlers per event, so capture arrays and fire all
  // (the SelectTool and its PolyVertexEditor both subscribe to some events).
  let capturedHandlers: Record<string, Array<(...args: unknown[]) => void>>;
  const fire = (eventName: string, arg: unknown) => {
    for (const handler of capturedHandlers[eventName] ?? []) handler(arg);
  };
  const imageId = createImageId('test-image-select');
  const contextId = createAnnotationContextId('test-context');
  const mockShortcuts: KeyboardShortcutMap = createTestKeyboardShortcuts();

  beforeEach(() => {
    vi.clearAllMocks();
    capturedHandlers = {};

    mockCanvas = {
      on: vi.fn().mockImplementation((eventName: string, handler: (...args: unknown[]) => void) => {
        (capturedHandlers[eventName] ??= []).push(handler);
      }),
      off: vi.fn(),
      discardActiveObject: vi.fn(),
      requestRenderAll: vi.fn(),
      getActiveObject: vi.fn(),
      getActiveObjects: vi.fn().mockReturnValue([]),
      remove: vi.fn(),
    };

    mockOverlay = createMockToolOverlay(mockCanvas);

    mockCallbacks = {
      getActiveContextId: () => contextId,
      getToolConstraint: (type) => ({ type }),
      canAddAnnotation: () => true,
      addAnnotation: vi.fn(),
      updateAnnotation: vi.fn(),
      deleteAnnotation: vi.fn(),
      setSelectedAnnotation: vi.fn(),
      getAnnotation: vi.fn().mockReturnValue(undefined),
    };

    tool = new SelectTool();
  });

  it('should attach event listeners on activate', () => {
    tool.activate(mockOverlay, imageId, mockCallbacks, mockShortcuts);
    expect(mockCanvas.on).toHaveBeenCalledWith('selection:created', expect.any(Function));
    expect(mockCanvas.on).toHaveBeenCalledWith('selection:cleared', expect.any(Function));
  });

  it('should detach event listeners on deactivate', () => {
    tool.activate(mockOverlay, imageId, mockCallbacks, mockShortcuts);
    tool.deactivate();
    expect(mockCanvas.off).toHaveBeenCalledWith('selection:created', expect.any(Function));
    expect(mockCanvas.off).toHaveBeenCalledWith('selection:cleared', expect.any(Function));
    expect(mockCanvas.discardActiveObject).toHaveBeenCalled();
  });

  it('should trigger setSelectedAnnotation on selection:created with single object', () => {
    tool.activate(mockOverlay, imageId, mockCallbacks, mockShortcuts);

    const annId = createAnnotationId('ann-1');
    const mockObj = { id: annId } as unknown as FabricObject;
    // The tool reads what is selected from the canvas, as Fabric has it by
    // the time it fires the event.
    mockCanvas.getActiveObjects.mockReturnValue([mockObj]);

    fire('selection:created', { selected: [mockObj] });

    expect(mockCallbacks.setSelectedAnnotation).toHaveBeenCalledWith(annId);
  });

  it('should trigger setSelectedAnnotation(null) on selection:created with multiple objects', () => {
    tool.activate(mockOverlay, imageId, mockCallbacks, mockShortcuts);

    const mockObj1 = { id: createAnnotationId('ann-1') } as unknown as FabricObject;
    const mockObj2 = { id: createAnnotationId('ann-2') } as unknown as FabricObject;
    mockCanvas.getActiveObjects.mockReturnValue([mockObj1, mockObj2]);

    fire('selection:created', { selected: [mockObj1, mockObj2] });

    expect(mockCallbacks.setSelectedAnnotation).toHaveBeenCalledWith(null);
  });

  it('should trigger setSelectedAnnotation(null) on selection:cleared', () => {
    tool.activate(mockOverlay, imageId, mockCallbacks, mockShortcuts);

    fire('selection:cleared', { deselected: [] });

    expect(mockCallbacks.setSelectedAnnotation).toHaveBeenCalledWith(null);
  });

  it('should trigger deleteAnnotation on Delete key', () => {
    tool.activate(mockOverlay, imageId, mockCallbacks, mockShortcuts);

    const annId = createAnnotationId('ann-1');
    const mockObj = { id: annId, type: 'rect' } as unknown as FabricObject;

    mockCanvas.getActiveObjects.mockReturnValue([mockObj]);

    tool.onKeyDown({ key: 'Delete' } as KeyboardEvent);

    expect(mockCallbacks.deleteAnnotation).toHaveBeenCalledWith(annId, imageId);
    expect(mockCanvas.discardActiveObject).toHaveBeenCalled();
  });

  it('should trigger deleteAnnotation on Backspace key', () => {
    tool.activate(mockOverlay, imageId, mockCallbacks, mockShortcuts);

    const annId = createAnnotationId('ann-2');
    const mockObj = { id: annId, type: 'circle' } as unknown as FabricObject;

    mockCanvas.getActiveObjects.mockReturnValue([mockObj]);

    tool.onKeyDown({ key: 'Backspace' } as KeyboardEvent);

    expect(mockCallbacks.deleteAnnotation).toHaveBeenCalledWith(annId, imageId);
  });
});

/**
 * The select tool on a real Fabric canvas, driven through pointer events the
 * way `FabricOverlay` forwards them: what a multi-selection (an
 * `ActiveSelection`) can do. Fabric bakes a selection's transform into each
 * member when it dissolves, so a selection that could be stretched would skew
 * a rotated rectangle and turn a circle into an ellipse, neither of which an
 * annotation's geometry can describe.
 */
describe('SelectTool multi-selection, on a real canvas', () => {
  const imageId = createImageId('img');
  const contextId = createAnnotationContextId('ctx');

  afterEach(disposeCanvases);

  function callbacks(): ToolCallbacks & {
    setSelectedAnnotation: Mock<(id: AnnotationId | null) => void>;
  } {
    return {
      getActiveContextId: () => contextId,
      getToolConstraint: (type) => ({ type }),
      canAddAnnotation: () => true,
      addAnnotation: vi.fn(),
      updateAnnotation: vi.fn(),
      deleteAnnotation: vi.fn(),
      setSelectedAnnotation: vi.fn<(id: AnnotationId | null) => void>(),
      getAnnotation: vi.fn().mockReturnValue(undefined),
    };
  }

  function shape(canvas: Canvas, id: string, geometry: VectorGeometry): FabricObject {
    const object = buildFabricObjectFromGeometry(
      geometry,
      getFabricOptions(DEFAULT_ANNOTATION_STYLE, id),
    );
    canvas.add(object);
    return object;
  }

  /** A rectangle turned 30° and a circle, side by side, with the select tool active. */
  function setUp() {
    const canvas = openCanvas();
    const rect = shape(canvas, 'rect', {
      type: 'rectangle',
      origin: { x: 100, y: 100 },
      width: 120,
      height: 60,
      rotation: 30,
    });
    const circle = shape(canvas, 'circle', {
      type: 'circle',
      center: { x: 400, y: 160 },
      radius: 50,
    });
    const tool = new SelectTool();
    const cb = callbacks();
    tool.activate(createMockToolOverlay(canvas), imageId, cb, createTestKeyboardShortcuts());
    return { canvas, rect, circle, tool, cb };
  }

  function activeSelection(canvas: Canvas): ActiveSelection {
    const active = canvas.getActiveObject();
    expect(active, 'a multi-selection is active').toBeInstanceOf(ActiveSelection);
    return active as ActiveSelection;
  }

  it('turns drag-box selection on while active, and off again when deactivated', () => {
    const { canvas, tool } = setUp();
    expect(canvas.selection).toBe(true);
    tool.deactivate();
    expect(canvas.selection).toBe(false);
  });

  it('a drag-box selection has corner and rotation handles only, and cannot skew', () => {
    const { canvas } = setUp();
    // As the overlay used to leave it in annotation mode, so the drag-box runs
    // whatever the tool does with the flag.
    canvas.selection = true;
    gesture(canvas, { x: 20, y: 20 }, { x: 520, y: 300 });

    const selection = activeSelection(canvas);
    expect(
      selection
        .getObjects()
        .map((o) => o.id)
        .sort(),
    ).toEqual(['circle', 'rect']);
    expect(controlNames(selection)).toEqual(['bl', 'br', 'mtr', 'tl', 'tr']);
    expect(selection.lockSkewingX).toBe(true);
    expect(selection.lockSkewingY).toBe(true);
  });

  it('a corner scales the selection uniformly, even with Shift held', () => {
    const { canvas, rect, circle } = setUp();
    canvas.selection = true;
    gesture(canvas, { x: 20, y: 20 }, { x: 520, y: 300 });
    const selection = activeSelection(canvas);

    // Far more to the right than down, with Shift: a free corner would stretch it.
    const from = controlPoint(selection, 'br');
    gesture(canvas, from, { x: from.x + 120, y: from.y + 10 }, { shiftKey: true });

    expect(selection.scaleX).toBeGreaterThan(1.05);
    expect(selection.scaleY).toBeCloseTo(selection.scaleX, 9);
    expect(selection.skewX).toBe(0);
    expect(selection.skewY).toBe(0);

    // Dissolved, the members carry it as an equal scale and no skew.
    canvas.discardActiveObject();
    expect(rect.scaleY).toBeCloseTo(rect.scaleX, 9);
    expect(rect.skewX).toBeCloseTo(0, 9);
    expect(rect.angle).toBeCloseTo(30, 9);
    expect(circle.scaleY).toBeCloseTo(circle.scaleX, 9);
  });

  it('a Shift+click selection is the same group, and names no single annotation', () => {
    const { canvas, cb } = setUp();
    canvas.selection = true;
    click(canvas, { x: 400, y: 160 });
    expect(canvas.getActiveObject()?.id).toBe('circle');
    expect(cb.setSelectedAnnotation).toHaveBeenLastCalledWith('circle');

    // The rectangle's centre: inside it at any rotation.
    click(canvas, { x: 160, y: 130 }, { shiftKey: true });

    const selection = activeSelection(canvas);
    expect(
      selection
        .getObjects()
        .map((o) => o.id)
        .sort(),
    ).toEqual(['circle', 'rect']);
    expect(controlNames(selection)).toEqual(['bl', 'br', 'mtr', 'tl', 'tr']);
    // Fabric reports only the newly added member on `selection:updated`; two
    // annotations are selected, so neither is "the" selected one.
    expect(cb.setSelectedAnnotation).toHaveBeenLastCalledWith(null);
  });

  /** A painted disc of mask between the rectangle and the circle, as the cell renders one. */
  function mask(canvas: Canvas): FabricObject {
    const buffer = new BoundedDenseMaskBuffer({ imageWidth: 800, imageHeight: 600 });
    stampCircle(buffer, 260.5, 200.5, 40, 1);
    const data = encodeCanonical(buffer.snapshot());
    const raw: MaskRawAnnotationData = {
      format: MASK_RAW_FORMAT,
      data: { ...data, ...(data.downsample !== undefined ? { downsample: data.downsample } : {}) },
    };
    const object = buildMaskFabricObject(raw, { id: 'mask' });
    expect(object, 'the mask rasterizes').not.toBeNull();
    canvas.add(object!);
    return object!;
  }

  function placement(object: FabricObject) {
    const { left, top, scaleX, scaleY, angle, skewX, skewY } = object;
    return { left, top, scaleX, scaleY, angle, skewX, skewY };
  }

  // A mask is locked against transforms, but Fabric checks only the target's
  // locks, and a multi-selection's target is the group: a mask inside one
  // moved, scaled and rotated with it while its geometry and pixels did not.
  it('a drag-box leaves a mask out of the selection it forms', () => {
    const { canvas, cb } = setUp();
    const m = mask(canvas);
    gesture(canvas, { x: 20, y: 20 }, { x: 520, y: 300 });

    const selection = activeSelection(canvas);
    expect(
      selection
        .getObjects()
        .map((o) => o.id)
        .sort(),
    ).toEqual(['circle', 'rect']);
    expect(m.group).toBeUndefined();
    expect(controlNames(selection)).toEqual(['bl', 'br', 'mtr', 'tl', 'tr']);
    expect(cb.setSelectedAnnotation).toHaveBeenLastCalledWith(null);
  });

  it('a group drag moves the shapes and leaves the mask where it is painted', () => {
    const { canvas, rect } = setUp();
    const m = mask(canvas);
    const before = placement(m);
    const rectBefore = rect.getCenterPoint();
    gesture(canvas, { x: 20, y: 20 }, { x: 520, y: 300 });
    activeSelection(canvas);

    // From inside the selection (the circle's centre), 60 px right and 40 down.
    gesture(canvas, { x: 400, y: 160 }, { x: 460, y: 200 });
    canvas.discardActiveObject();

    expect(rect.getCenterPoint().x).toBeCloseTo(rectBefore.x + 60, 6);
    expect(rect.getCenterPoint().y).toBeCloseTo(rectBefore.y + 40, 6);
    expect(placement(m)).toEqual(before);
  });

  it('a selection left with one member selects that member alone', () => {
    const { canvas, cb } = setUp();
    mask(canvas);
    // Around the mask and the rectangle, clear of the circle.
    gesture(canvas, { x: 20, y: 20 }, { x: 320, y: 260 });

    const active = canvas.getActiveObject();
    expect(active?.id).toBe('rect');
    expect(active).not.toBeInstanceOf(ActiveSelection);
    expect(cb.setSelectedAnnotation).toHaveBeenLastCalledWith('rect');
  });

  it('once deactivated, a drawing drag across shapes selects none of them', () => {
    const { canvas, tool } = setUp();
    // Whoever turned the drag-box on, the select tool turns it off on its way out.
    canvas.selection = true;
    tool.deactivate();
    const rectangleTool = new RectangleTool();
    rectangleTool.activate(
      createMockToolOverlay(canvas),
      imageId,
      callbacks(),
      createTestKeyboardShortcuts(),
    );

    gesture(canvas, { x: 20, y: 20 }, { x: 520, y: 300 });

    expect(canvas.getActiveObject()).toBeUndefined();
    rectangleTool.deactivate();
  });
});

/**
 * The select tool's vertex editor, reached through the tool as the bindings
 * reach it. Delete is the tool's own key too: pressed outside vertex-edit mode
 * it deletes the selected annotation. While a vertex is being dragged it must
 * do neither: the editor ignores it until the release, and still consumes it,
 * so it never falls through to deleting the annotation.
 */
describe('SelectTool vertex editing, on a real canvas', () => {
  const imageId = createImageId('img');
  const contextId = createAnnotationContextId('ctx');

  beforeEach(() => {
    // Only the long-press timer; Fabric's own scheduling stays real.
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  });

  afterEach(async () => {
    vi.useRealTimers();
    await disposeCanvases();
  });

  it('Delete while a vertex is dragged deletes neither the vertex nor the annotation; after the release it deletes the vertex', () => {
    const canvas = openCanvas();
    const poly = buildFabricObjectFromGeometry(
      {
        type: 'polygon',
        points: [
          { x: 100, y: 100 },
          { x: 200, y: 100 },
          { x: 250, y: 200 },
          { x: 100, y: 200 },
        ],
      },
      getFabricOptions(DEFAULT_ANNOTATION_STYLE, 'poly'),
    );
    expect(poly).toBeInstanceOf(Polygon);
    canvas.add(poly);
    const deleteAnnotation = vi.fn();
    const tool = new SelectTool();
    tool.activate(
      createMockToolOverlay(canvas),
      imageId,
      {
        getActiveContextId: () => contextId,
        getToolConstraint: (type) => ({ type }),
        canAddAnnotation: () => true,
        addAnnotation: vi.fn(),
        updateAnnotation: vi.fn(),
        deleteAnnotation,
        setSelectedAnnotation: vi.fn(),
        getAnnotation: vi.fn().mockReturnValue(undefined),
      },
      createTestKeyboardShortcuts(),
    );
    const modified = vi.fn();
    canvas.on('object:modified', modified);
    const pointCount = () => (poly as Polygon).points.length;

    // A long press on the body enters vertex-edit mode.
    forward(canvas, 'pointerdown', { x: 150, y: 150 });
    vi.advanceTimersByTime(500);
    forward(canvas, 'pointerup', { x: 150, y: 150 });
    expect(controlNames(poly)).toContain('ins0');

    const p2 = controlPoint(poly, 'p2');
    forward(canvas, 'pointerdown', p2);
    forward(canvas, 'pointermove', { x: p2.x + 20, y: p2.y + 15 });
    expect(tool.onKeyDown(new KeyboardEvent('keydown', { key: 'Delete' }))).toBe(true);

    expect(deleteAnnotation).not.toHaveBeenCalled();
    expect(modified, 'Delete mid-drag committed').not.toHaveBeenCalled();
    expect(pointCount()).toBe(4);

    forward(canvas, 'pointerup', { x: p2.x + 20, y: p2.y + 15 });
    expect(modified, 'expected the release, and only it, to commit').toHaveBeenCalledTimes(1);
    expect(pointCount()).toBe(4);

    expect(tool.onKeyDown(new KeyboardEvent('keydown', { key: 'Delete' }))).toBe(true);
    expect(modified).toHaveBeenCalledTimes(2);
    expect(pointCount()).toBe(3);
    expect(deleteAnnotation).not.toHaveBeenCalled();
    tool.deactivate();
  });
});

/**
 * With `getSelectedAnnotationId` the canvas follows the state. The bindings' own
 * suites (`selection-follows-state`) go through the real provider and cells.
 */
describe('SelectTool following the state, on a real canvas', () => {
  const imageId = createImageId('img');
  const [one, two] = ['one', 'two'].map(createAnnotationId) as [AnnotationId, AnnotationId];

  afterEach(disposeCanvases);

  function setUp(options: { readonly follows?: boolean } = {}) {
    const canvas = openCanvas();
    const add = (id: AnnotationId, x: number) => {
      const object = buildFabricObjectFromGeometry(
        { type: 'rectangle', origin: { x, y: 100 }, width: 40, height: 40, rotation: 0 },
        getFabricOptions(DEFAULT_ANNOTATION_STYLE, id),
      );
      canvas.add(object);
      return object;
    };
    const stored = new Set<string>([one, two]);
    let selected: AnnotationId | null = null;
    const setSelectedAnnotation = vi.fn((id: AnnotationId | null) => void (selected = id));
    const deleteAnnotation = vi.fn();
    const callbacks: ToolCallbacks = {
      getActiveContextId: () => null,
      getToolConstraint: () => undefined,
      canAddAnnotation: () => true,
      addAnnotation: vi.fn(),
      updateAnnotation: vi.fn(),
      deleteAnnotation,
      setSelectedAnnotation,
      // Only its presence is read.
      getAnnotation: (id) => (stored.has(id) ? ({} as BaseAnnotation) : undefined),
      ...(options.follows === false ? {} : { getSelectedAnnotationId: () => selected }),
    };
    const objects = { one: add(one, 100), two: add(two, 200) };
    const tool = new SelectTool();
    const activate = () =>
      tool.activate(
        createMockToolOverlay(canvas),
        imageId,
        callbacks,
        createTestKeyboardShortcuts(),
      );
    activate();
    return {
      canvas,
      stored,
      activate,
      objects,
      add,
      tool,
      setSelectedAnnotation,
      deleteAnnotation,
      /** The host selects, and the binding passes it on. */
      hostSelects: (id: AnnotationId | null) => {
        selected = id;
        reconcileSelection(canvas);
      },
      pressDelete: () => tool.onKeyDown({ key: 'Delete' } as KeyboardEvent),
    };
  }

  it('marks what the host selects, and reports nothing', () => {
    const { canvas, objects, hostSelects, setSelectedAnnotation } = setUp();
    hostSelects(one);
    expect(canvas.getActiveObject()).toBe(objects.one);
    hostSelects(two);
    expect(canvas.getActiveObject()).toBe(objects.two);
    objects.one.selectable = false;
    hostSelects(one);
    expect(canvas.getActiveObject()).toBeUndefined();
    hostSelects(null);
    expect(setSelectedAnnotation).not.toHaveBeenCalled();
  });

  it('keeps the mark through a rebuild, and clears only an id that is gone', () => {
    const { canvas, objects, add, hostSelects, setSelectedAnnotation } = setUp();
    hostSelects(one);
    removeForRebuild(canvas, () => true);
    expect(canvas.getObjects()).toEqual([]);
    const next = add(one, 100);
    finishRebuild(canvas);
    expect(next).not.toBe(objects.one);
    expect(canvas.getActiveObject()).toBe(next);
    expect(setSelectedAnnotation).not.toHaveBeenCalled();

    removeForRebuild(canvas, (id) => id !== one);
    expect(setSelectedAnnotation.mock.calls).toEqual([[null]]);
  });

  it('deletes by the state while a gesture keeps the canvas behind', () => {
    const { canvas, hostSelects, pressDelete, deleteAnnotation } = setUp();
    forward(canvas, 'pointerdown', { x: 120, y: 120 });
    hostSelects(two);
    expect(canvas.getActiveObjects().map((o) => o.id)).toEqual([one]);
    // Left to the host's own handling, which deletes what the state names.
    expect(pressDelete()).toBe(false);
    expect(deleteAnnotation).not.toHaveBeenCalled();
    forward(canvas, 'pointerup', { x: 120, y: 120 });
  });

  it('lets go of the canvas without a word when it is cancelled', () => {
    const { canvas, tool, hostSelects, setSelectedAnnotation } = setUp();
    hostSelects(one);
    tool.cancel();
    expect(canvas.getActiveObject()).toBeUndefined();
    tool.deactivate();
    // No longer the one that keeps this canvas.
    hostSelects(two);
    expect(canvas.getActiveObject()).toBeUndefined();
    expect(setSelectedAnnotation).not.toHaveBeenCalled();
  });

  it('makes a multi-selection again as soon as its objects are back, however they come', () => {
    const { canvas, add } = setUp();
    removeForRebuild(canvas, () => true);
    expect(selectAfterRebuild(canvas, [one, two])).toBe(true);
    add(one, 100);
    expect(canvas.getActiveObject()).toBeUndefined();
    add(two, 200);
    // No `finishRebuild`: a host may put the objects on the canvas itself.
    expect(canvas.getActiveObject()).toBeInstanceOf(ActiveSelection);
    expect(canvas.getActiveObjects().map((o) => o.id)).toEqual([one, two]);
  });

  it('adopts the active object, but not one that may not be edited', () => {
    const { canvas, objects, tool, activate, setSelectedAnnotation } = setUp();
    tool.deactivate();
    objects.one.selectable = false;
    canvas.setActiveObject(objects.one);
    setSelectedAnnotation.mockClear();
    activate();
    expect(setSelectedAnnotation).not.toHaveBeenCalled();
    expect(canvas.getActiveObject()).toBeUndefined();

    tool.deactivate();
    canvas.setActiveObject(objects.two);
    setSelectedAnnotation.mockClear();
    activate();
    expect(setSelectedAnnotation.mock.calls).toEqual([[two]]);
    expect(canvas.getActiveObject()).toBe(objects.two);
  });

  it('used again, has forgotten whose the selection was', () => {
    const { canvas, objects, tool, activate, hostSelects, setSelectedAnnotation } = setUp();
    click(canvas, { x: 120, y: 120 });
    tool.deactivate();
    hostSelects(one);
    setSelectedAnnotation.mockClear();
    activate();
    click(canvas, { x: 600, y: 400 });
    expect(setSelectedAnnotation).not.toHaveBeenCalled();
    hostSelects(one);
    expect(canvas.getActiveObject()).toBe(objects.one);
  });

  it('used again, clears an annotation deleted in the meantime, but not one never seen', () => {
    const { canvas, stored, tool, activate, hostSelects, setSelectedAnnotation } = setUp();
    const isInState = (id: string) => stored.has(id);
    const deleteWhileOff = (id: AnnotationId) => {
      hostSelects(id);
      tool.deactivate();
      // As the host has it, whose selection the tool going off does not end.
      hostSelects(id);
      stored.delete(id);
      removeForRebuild(canvas, isInState);
      setSelectedAnnotation.mockClear();
      activate();
    };
    deleteWhileOff(createAnnotationId('unseen'));
    expect(setSelectedAnnotation).not.toHaveBeenCalled();
    deleteWhileOff(one);
    expect(setSelectedAnnotation.mock.calls).toEqual([[null]]);

    // Back on an image this canvas does not show, so with no rebuild of it.
    const elsewhere = new Set<string>();
    hostSelects(two);
    tool.deactivate();
    hostSelects(two);
    stored.delete(two);
    removeForRebuild(canvas, (id) => elsewhere.has(id));
    elsewhere.add(two);
    setSelectedAnnotation.mockClear();
    activate();
    expect(setSelectedAnnotation).not.toHaveBeenCalled();
  });

  it('that one annotation is gone says nothing of the next one selected', () => {
    const { canvas, stored, hostSelects, setSelectedAnnotation } = setUp();
    hostSelects(one);
    stored.delete(one);
    hostSelects(createAnnotationId('unseen'));
    removeForRebuild(canvas, (id) => stored.has(id));
    expect(setSelectedAnnotation).not.toHaveBeenCalled();
  });

  it('without the callback, reports every change of the canvas, as before', () => {
    const { canvas, tool, setSelectedAnnotation, pressDelete, deleteAnnotation } = setUp({
      follows: false,
    });
    click(canvas, { x: 120, y: 120 });
    expect(setSelectedAnnotation).toHaveBeenLastCalledWith(one);
    removeForRebuild(canvas, () => true);
    expect(setSelectedAnnotation).toHaveBeenLastCalledWith(null);
    expect(pressDelete()).toBe(false);
    expect(deleteAnnotation).not.toHaveBeenCalled();
    tool.deactivate();
  });
});
