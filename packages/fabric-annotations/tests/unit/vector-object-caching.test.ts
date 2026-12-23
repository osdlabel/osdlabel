import { afterEach, describe, expect, it } from 'vitest';
import { Rect, Shadow } from 'fabric';
import type { FabricObject } from 'fabric';
import { createAnnotationId, DEFAULT_ANNOTATION_STYLE } from '@osdlabel/annotation';
import type { Annotation, AnnotationStyle, VectorGeometry } from '@osdlabel/annotation';
import { buildFabricObjectFromGeometry } from '../../src/build-fabric-object.js';
import {
  createFabricObjectFromRawData,
  getFabricOptions,
  serializeFabricObject,
} from '../../src/fabric-utils.js';
import type { FabricFields } from '../../src/types.js';
import { vectorObjectCaching } from '../../src/vector-object-caching.js';
import { disposeCanvases, openCanvas } from './canvas-harness.js';

const id = createAnnotationId('shape');
const points = [
  { x: 10, y: 10 },
  { x: 60, y: 10 },
  { x: 40, y: 50 },
];
const geometries: readonly VectorGeometry[] = [
  { type: 'rectangle', origin: { x: 10, y: 10 }, width: 40, height: 20, rotation: 0 },
  { type: 'circle', center: { x: 40, y: 40 }, radius: 20 },
  { type: 'line', start: { x: 10, y: 10 }, end: { x: 60, y: 40 } },
  { type: 'point', position: { x: 30, y: 30 } },
  { type: 'polyline', points },
  { type: 'polygon', points },
];

function build(geometry: VectorGeometry, style: Partial<AnnotationStyle> = {}): FabricObject {
  return buildFabricObjectFromGeometry(
    geometry,
    getFabricOptions({ ...DEFAULT_ANNOTATION_STYLE, ...style }, id),
  );
}

async function revive(object: FabricObject, geometry: VectorGeometry): Promise<FabricObject> {
  const annotation: Annotation<FabricFields> = {
    id,
    geometry,
    rawAnnotationData: serializeFabricObject(object),
    toolType: 'rectangle',
    createdAt: '',
    updatedAt: '',
  };
  const revived = await createFabricObjectFromRawData(annotation);
  expect(revived).not.toBeNull();
  return revived!;
}

afterEach(disposeCanvases);

describe('vector object caching', () => {
  it.each(geometries.map((g) => [g.type, g] as const))(
    'is off for a %s, built and revived, and Fabric makes it no cache canvas',
    async (_type, geometry) => {
      const built = build(geometry);
      const revived = await revive(built, geometry);
      const canvas = openCanvas();
      canvas.add(built, revived);
      canvas.renderAll();
      for (const object of [built, revived]) {
        expect(object.objectCaching).toBe(false);
        expect(object._cacheCanvas).toBeUndefined();
      }
    },
  );

  it('is off for a shape saved by a release that cached it', async () => {
    const geometry = geometries[0]!;
    const cached = new Rect({ width: 40, height: 20, fill: 'red', objectCaching: true });
    expect((await revive(cached, geometry)).objectCaching).toBe(false);
  });

  it('stays on for a translucent shape with a fill and a stroke, built and revived', async () => {
    const geometry = geometries[0]!;
    const built = build(geometry, { opacity: 0.5 });
    expect(built.objectCaching).toBe(true);
    expect((await revive(built, geometry)).objectCaching).toBe(true);
  });

  it('is decided by what the cache changes', () => {
    const paint = { opacity: 0.5, fill: 'rgba(255,0,0,0.2)', stroke: '#f00', strokeWidth: 2 };
    expect(vectorObjectCaching(paint)).toBe(true);
    expect(vectorObjectCaching({ ...paint, opacity: 1 })).toBe(false);
    expect(vectorObjectCaching({ ...paint, fill: 'transparent' })).toBe(false);
    expect(vectorObjectCaching({ ...paint, fill: 'rgba(255,0,0,0)' })).toBe(false);
    expect(vectorObjectCaching({ ...paint, fill: null })).toBe(false);
    expect(vectorObjectCaching({ ...paint, stroke: null })).toBe(false);
    expect(vectorObjectCaching({ ...paint, strokeWidth: 0 })).toBe(false);
    expect(vectorObjectCaching({ ...paint, opacity: 1, shadow: new Shadow('2px 2px #000') })).toBe(
      true,
    );
  });

  it('does not reach the saved data', () => {
    expect(serializeFabricObject(build(geometries[0]!)).data).not.toHaveProperty('objectCaching');
  });
});
