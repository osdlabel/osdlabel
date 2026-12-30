import { describe, expect, it } from 'vitest';
import type { AnyGeometryDescriptor, ToolDescriptor } from '../../src/index.js';
import { createToolRegistry } from '../../src/index.js';

const geometry = (type: string): AnyGeometryDescriptor => ({
  type,
  schema: { '~standard': { version: 1, vendor: 'test', validate: (value) => ({ value }) } },
  measures: {
    area: () => 0,
    perimeter: () => 0,
    centroid: () => ({ x: 0, y: 0 }),
    boundingBox: () => ({ min: { x: 0, y: 0 }, max: { x: 0, y: 0 } }),
  },
});
const tool = (
  id: ToolDescriptor['id'],
  ...geometries: [AnyGeometryDescriptor]
): ToolDescriptor => ({
  id,
  label: id,
  geometries,
});

describe('createToolRegistry', () => {
  it('finds tools by id and geometries by type', () => {
    const path = geometry('polyline');
    const registry = createToolRegistry([tool('polyline', path), tool('freeHandPath', path)]);
    expect(registry.tool('freeHandPath')?.geometries).toEqual([path]);
    expect(registry.geometry('polyline')).toBe(path);
    expect(registry.tool('nope')).toBeUndefined();
    // Looked up in a map: a name every object has is not a tool.
    expect(registry.geometry('toString')).toBeUndefined();
  });

  it('refuses a tool registered twice', () => {
    const line = tool('line', geometry('line'));
    expect(() => createToolRegistry([line, line])).toThrow('Tool "line" is registered twice');
  });

  it('refuses two definitions of one geometry', () => {
    expect(() =>
      createToolRegistry([
        tool('polyline', geometry('polyline')),
        tool('freeHandPath', geometry('polyline')),
      ]),
    ).toThrow('Geometry "polyline" has two different definitions');
  });
});
