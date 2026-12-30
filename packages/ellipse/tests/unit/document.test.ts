import { describe, expect, it } from 'vitest';
import {
  createAnnotationContextId,
  createAnnotationFromGeometry,
  createImageId,
  createToolImplementationRegistry,
  deserialize,
  serializeDocument,
  type OsdAnnotation,
} from 'osdlabel';
import { ellipseDescriptor, ellipseTool } from '../../src/index.js';

const imageId = createImageId('img');
const contextId = createAnnotationContextId('ctx');
const geometries = createToolImplementationRegistry([ellipseTool]);
const base = { imageId, contextId };

const ellipse = createAnnotationFromGeometry(
  { type: 'ellipse', center: { x: 5, y: 6 }, radiusX: 3, radiusY: 2, rotation: 10 },
  { ...base, toolType: 'ellipse', geometries },
);
const rectangle = createAnnotationFromGeometry(
  { type: 'rectangle', origin: { x: 0, y: 0 }, width: 4, height: 4, rotation: 0 },
  { ...base, toolType: 'rectangle' },
);

/** A saved document of `annotations`, as another program would read it. */
const saved = (...annotations: readonly OsdAnnotation[]): unknown =>
  JSON.parse(
    JSON.stringify(
      serializeDocument({
        byImage: { [imageId]: Object.fromEntries(annotations.map((a) => [a.id, a])) },
        changeCounter: 0,
      }),
    ),
  );
const withTools = { tools: [ellipseDescriptor] };

describe('a document with an ellipse', () => {
  it('round-trips given the tool, beside built-in annotations', () => {
    const { byImage, skipped } = deserialize(saved(ellipse, rectangle), withTools);
    expect(skipped).toEqual([]);
    expect(byImage[imageId]?.[ellipse.id]).toEqual(ellipse);
    expect(byImage[imageId]?.[rectangle.id]).toEqual(rectangle);
  });

  it('is refused whole without it, naming the type', () => {
    expect(() => deserialize(saved(rectangle, ellipse))).toThrow(/Validation failed.*"ellipse"/);
  });

  it.each([
    [
      'its own schema',
      { geometry: { ...ellipse.geometry, radiusX: -1 } },
      /Invalid ellipse geometry/,
    ],
    ['its tool', { toolType: 'rectangle' }, /ellipse geometry.*toolType is "rectangle"/],
    [
      'its payload class',
      { rawAnnotationData: rectangle.rawAnnotationData },
      /ellipse geometry.*Fabric Rect, not a Ellipse/,
    ],
    [
      'its payload fields',
      {
        rawAnnotationData: {
          ...ellipse.rawAnnotationData,
          data: { ...ellipse.rawAnnotationData.data, rx: 'wide' },
        },
      },
      /Validation failed/,
    ],
  ])('is held to %s', (_what, fields, message) => {
    const doc = [{ ...ellipse, ...fields }];
    expect(() => deserialize(doc, withTools)).toThrow(message);
  });

  it('leaves the checks on built-in annotations as they are', () => {
    const wrong = [{ ...rectangle, toolType: 'circle' }];
    const messageOf = (read: () => unknown): string => {
      try {
        read();
      } catch (err) {
        return String(err);
      }
      return 'accepted';
    };
    expect(messageOf(() => deserialize(wrong, withTools))).toBe(
      messageOf(() => deserialize(wrong)),
    );
  });
});
