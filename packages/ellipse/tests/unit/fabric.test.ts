import { ActiveSelection, Ellipse, StaticCanvas, util } from 'fabric';
import { describe, expect, it } from 'vitest';
import {
  createAnnotationContextId,
  createAnnotationFromGeometry,
  createAnnotationId,
  createFabricObjectFromRawData,
  createImageId,
  createToolImplementationRegistry,
  getGeometryFromFabricObject,
  processObjectModified,
  type AnnotationState,
  type OsdAnnotation,
  type OsdFields,
} from 'osdlabel';
import { ellipseTool, type EllipseGeometry } from '../../src/index.js';

const tools = createToolImplementationRegistry([ellipseTool]);
const imageId = createImageId('img');
const contextId = createAnnotationContextId('ctx');
const id = createAnnotationId('e1');

const GEOMETRY: EllipseGeometry = {
  type: 'ellipse',
  center: { x: 200, y: 120 },
  radiusX: 60,
  radiusY: 20,
  rotation: 30,
};

const annotation = (): OsdAnnotation =>
  createAnnotationFromGeometry(GEOMETRY, {
    id,
    imageId,
    contextId,
    toolType: 'ellipse',
    geometries: tools,
  });

const revive = async (): Promise<Ellipse> => {
  const object = await createFabricObjectFromRawData(annotation(), { geometries: tools });
  if (!(object instanceof Ellipse)) throw new Error('not an ellipse');
  return object;
};

const read = (object: Ellipse): EllipseGeometry => {
  const g = getGeometryFromFabricObject(object, 'ellipse', tools);
  if (g?.type !== 'ellipse') throw new Error('not read as an ellipse');
  return g;
};

const expectClose = (actual: EllipseGeometry, expected: EllipseGeometry): void => {
  expect(actual.center.x).toBeCloseTo(expected.center.x);
  expect(actual.center.y).toBeCloseTo(expected.center.y);
  expect(actual.radiusX).toBeCloseTo(expected.radiusX);
  expect(actual.radiusY).toBeCloseTo(expected.radiusY);
  // An ellipse turned half way round is itself.
  expect(Math.cos(((actual.rotation - expected.rotation) * Math.PI) / 90)).toBeCloseTo(1);
};

/** Outline points of what `object` paints, through its whole transform. */
const painted = (object: Ellipse) =>
  [0, 1, 2, 3, 4, 5, 6, 7].map((i) => {
    const t = (i * Math.PI) / 4;
    return util.transformPoint(
      { x: object.rx * Math.cos(t), y: object.ry * Math.sin(t) },
      object.calcTransformMatrix(),
    );
  });

/** How far `p` is from the outline of `g`: 1 on it. */
const radiusIn = (g: EllipseGeometry, p: { x: number; y: number }): number => {
  const theta = (-g.rotation * Math.PI) / 180;
  const dx = p.x - g.center.x;
  const dy = p.y - g.center.y;
  const x = dx * Math.cos(theta) - dy * Math.sin(theta);
  const y = dx * Math.sin(theta) + dy * Math.cos(theta);
  return Math.hypot(x / g.radiusX, y / g.radiusY);
};

describe('reading an ellipse back from Fabric', () => {
  it('round-trips through its saved data', async () => {
    expectClose(read(await revive()), GEOMETRY);
  });

  it.each([
    { name: 'scaled per axis', set: { scaleX: 2, scaleY: 0.5 } },
    { name: 'mirrored', set: { flipX: true, scaleX: 1.5 } },
    { name: 'mirrored both ways', set: { flipX: true, flipY: true } },
    { name: 'turned past a full turn', set: { angle: 405 } },
  ])('describes what is painted when $name', async ({ set }) => {
    const object = await revive();
    object.set(set);
    const g = read(object);
    for (const p of painted(object)) expect(radiusIn(g, p)).toBeCloseTo(1);
  });

  it('is exact inside a turned and scaled multi-selection', async () => {
    const object = await revive();
    const other = await revive();
    other.set({ left: 400, top: 300 });
    const canvas = new StaticCanvas(undefined, { width: 10, height: 10 });
    canvas.add(object, other);
    const selection = new ActiveSelection([object, other]);
    selection.set({ angle: 25, scaleX: 1.5, scaleY: 1.5 });
    const g = read(object);
    expect(g.radiusX).toBeCloseTo(90);
    expect(g.rotation).toBeCloseTo(55);
    for (const p of painted(object)) expect(radiusIn(g, p)).toBeCloseTo(1);
  });

  it('has only handles that scale and turn it', async () => {
    const object = await revive();
    expect(object.controls['mr']!.actionName).toBe('scaleX');
    expect(object.controls['mtr']).toBeDefined();
  });
});

describe('committing an edit', () => {
  const state: AnnotationState<OsdFields> = {
    byImage: { [imageId]: { [id]: annotation() } },
    changeCounter: 0,
  };

  it('saves the object as it is', async () => {
    const object = await revive();
    object.set({ scaleX: 2 });
    const result = processObjectModified(object, state, imageId, tools);
    expect(result?.geometry).toMatchObject({ type: 'ellipse', radiusX: 120 });
    expect(result?.rawAnnotationData.data).toMatchObject({ rx: 60, scaleX: 2 });
  });

  it('redraws a sheared one as the geometry it was read as', async () => {
    const object = await revive();
    object.set({ skewX: 20 });
    const result = processObjectModified(object, state, imageId, tools);
    const g = result?.geometry;
    if (g?.type !== 'ellipse') throw new Error('not an ellipse');
    expect(result?.rawAnnotationData.data).toMatchObject({ rx: g.radiusX, skewX: 0, scaleX: 1 });
  });
});
