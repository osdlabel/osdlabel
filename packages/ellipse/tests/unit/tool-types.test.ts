import { describe, expect, it } from 'vitest';
import type { BuiltInToolType, Geometry, ToolType } from '@osdlabel/annotation';
import type { AnnotationContext, ConstraintStatus } from '@osdlabel/annotation-context';
import type { KeyboardShortcutMap } from '@osdlabel/viewer-api';
import type { EllipseGeometry } from '../../src/core.js';

/**
 * What a program sees once it imports this package. The other half, a program
 * that does not, is `packages/osdlabel/tests/unit/tool-types.test.ts`: the same
 * host code, with no error expected.
 *
 * These are compile-time assertions: `tsc -p tsconfig.tests.json` fails if a
 * `@ts-expect-error` here stops being an error.
 */

// ── What breaks: code exhaustive over the open unions ──────────────────────

// @ts-expect-error -- `ellipse` is missing
const labels: Record<ToolType, string> = {
  rectangle: '',
  circle: '',
  line: '',
  point: '',
  polyline: '',
  freeHandPath: '',
  segmentationBrush: '',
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
      // @ts-expect-error -- an ellipse gets here
      const unhandled: never = geometry;
      return String(unhandled);
    }
  }
}

function isEnabled(status: ConstraintStatus, tool: ToolType): boolean {
  // @ts-expect-error -- no entry for a tool nobody registered
  return status[tool].enabled;
}

// ── What does not ──────────────────────────────────────────────────────────

/** The way out for a host that means "the tools osdlabel ships". */
const builtInLabels: Record<BuiltInToolType, string> = {
  rectangle: '',
  circle: '',
  line: '',
  point: '',
  polyline: '',
  freeHandPath: '',
  segmentationBrush: '',
};

/** What a host builds is checked, not merely allowed. */
const context: Pick<AnnotationContext, 'tools'> = {
  tools: [{ type: 'ellipse', maxCount: 2 }],
};
const misspelt: Pick<AnnotationContext, 'tools'> = {
  // @ts-expect-error -- still a closed union, one longer
  tools: [{ type: 'elipse' }],
};
const shortcuts: Partial<KeyboardShortcutMap> = { ellipseTool: 'o' };

/** Narrowing reaches the ellipse's own fields. */
function radii(geometry: Geometry): number[] {
  return geometry.type === 'ellipse' ? [geometry.radiusX, geometry.radiusY] : [];
}

describe('a program that imports the ellipse', () => {
  it('compiles as the comments above say', () => {
    const ellipse: EllipseGeometry = {
      type: 'ellipse',
      center: { x: 0, y: 0 },
      radiusX: 2,
      radiusY: 1,
      rotation: 0,
    };
    expect(radii(ellipse)).toEqual([2, 1]);
    // What an exhaustive host does at runtime with a kind it does not know.
    expect(describeGeometry(ellipse)).toBe('[object Object]');
    expect([labels, isEnabled, builtInLabels, context, misspelt, shortcuts]).toHaveLength(6);
  });
});
