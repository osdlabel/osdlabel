/**
 * An open path is committed without the fill its style names, so its object
 * caching must be decided for what is left: decided for the filled shape, a
 * translucent one kept a cache it does not need until the next rebuild.
 */
import { describe, expect, it, vi } from 'vitest';
import type { Point } from '@osdlabel/annotation';
import { createAnnotationContextId } from '@osdlabel/annotation-context';
import { createImageId } from '@osdlabel/viewer-api';
import type { FabricObject } from 'fabric';
import type { AddAnnotationParams, ToolCallbacks } from '../../../src/tools/base-tool.js';
import { FreeHandPathTool } from '../../../src/tools/free-hand-path-tool.js';
import { PolylineTool } from '../../../src/tools/polyline-tool.js';
import {
  createMockCanvas,
  createMockToolOverlay,
  createTestKeyboardShortcuts,
} from '../test-helpers.js';

const path: readonly Point[] = [
  { x: 10, y: 10 },
  { x: 60, y: 20 },
  { x: 40, y: 70 },
];

function pointer(type: string, shiftKey = false): PointerEvent {
  return { type, shiftKey } as PointerEvent;
}

function drawPolyline(tool: PolylineTool, finishKey: string): void {
  for (const p of path) {
    tool.onPointerDown(pointer('pointerdown'), p);
    tool.onPointerUp(pointer('pointerup'), p);
  }
  tool.onKeyDown({ key: finishKey } as KeyboardEvent);
}

function drawFreeHand(tool: FreeHandPathTool, open: boolean): void {
  tool.onPointerDown(pointer('pointerdown', open), path[0]!);
  for (const p of path.slice(1)) tool.onPointerMove(pointer('pointermove', open), p);
  tool.onPointerUp(pointer('pointerup', open), path[path.length - 1]!);
}

/** The object `draw` commits, in a style with a fill, a stroke and half opacity. */
function committed<T extends PolylineTool | FreeHandPathTool>(
  tool: T,
  draw: (tool: T) => void,
): FabricObject {
  const addAnnotation = vi.fn<(params: AddAnnotationParams) => void>();
  const callbacks: ToolCallbacks = {
    getActiveContextId: () => createAnnotationContextId('context'),
    getToolConstraint: (type) => ({ type, defaultStyle: { opacity: 0.5, fillOpacity: 0.5 } }),
    canAddAnnotation: () => true,
    addAnnotation,
    updateAnnotation: vi.fn(),
    deleteAnnotation: vi.fn(),
    setSelectedAnnotation: vi.fn(),
    getAnnotation: vi.fn().mockReturnValue(undefined),
  };
  const overlay = createMockToolOverlay(createMockCanvas(), (p) => p);
  tool.activate(overlay, createImageId('image'), callbacks, createTestKeyboardShortcuts());
  draw(tool);
  expect(addAnnotation).toHaveBeenCalledTimes(1);
  return addAnnotation.mock.calls[0]![0].fabricObject;
}

describe('the object caching of a translucent path', () => {
  it.each([
    ['polyline', () => committed(new PolylineTool(), (tool) => drawPolyline(tool, 'Enter'))],
    ['free-hand', () => committed(new FreeHandPathTool(), (tool) => drawFreeHand(tool, true))],
  ])('is off for an open %s path, which has no fill', (_name, draw) => {
    const object = draw();
    expect(object.fill).toBe('transparent');
    expect(object.objectCaching).toBe(false);
  });

  it.each([
    ['polyline', () => committed(new PolylineTool(), (tool) => drawPolyline(tool, 'c'))],
    ['free-hand', () => committed(new FreeHandPathTool(), (tool) => drawFreeHand(tool, false))],
  ])('stays on for a closed %s path, which has one', (_name, draw) => {
    expect(draw().objectCaching).toBe(true);
  });
});
