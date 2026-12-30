import { describe, expect, it } from 'vitest';
import type { Geometry, ToolType } from '@osdlabel/annotation';
import type { ConstraintStatus } from '@osdlabel/annotation-context';

/**
 * A host on the published API that is exhaustive over the tool and geometry
 * types, in a program with no tool from outside osdlabel: opening the unions
 * must not cost it an error. `packages/ellipse/tests/unit/tool-types.test.ts`
 * is the same code in a program that has one.
 */

const labels: Record<ToolType, string> = {
  rectangle: 'Box',
  circle: 'Circle',
  line: 'Line',
  point: 'Point',
  polyline: 'Path',
  freeHandPath: 'Draw',
  segmentationBrush: 'Paint',
};

function describeGeometry(geometry: Geometry): string {
  switch (geometry.type) {
    case 'rectangle':
    case 'circle':
    case 'line':
    case 'point':
    case 'polyline':
    case 'polygon':
    case 'mask':
      return geometry.type;
    default: {
      const unhandled: never = geometry;
      return String(unhandled);
    }
  }
}

/** Indexed by a variable, as a host's own toolbar does. */
const isEnabled = (status: ConstraintStatus, tool: ToolType): boolean => status[tool].enabled;

/** Built from scratch, as a host's test fixture does. */
const none = { enabled: false, currentCount: 0, maxCount: null };
const status: ConstraintStatus = {
  rectangle: none,
  circle: none,
  line: none,
  point: none,
  polyline: none,
  freeHandPath: none,
  segmentationBrush: { ...none, enabled: true },
};
const asRecord: Record<ToolType, { readonly enabled: boolean }> = status;

describe('a program with only the built-in tools', () => {
  it('compiles as it did before the unions opened', () => {
    expect(labels.rectangle).toBe('Box');
    expect(describeGeometry({ type: 'point', position: { x: 0, y: 0 } })).toBe('point');
    expect(isEnabled(asRecord as ConstraintStatus, 'segmentationBrush')).toBe(true);
  });
});
