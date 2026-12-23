/**
 * The contract of a host that saves what `serialize` returns, a bare array,
 * and reads it back with `deserialize`. Written and run against 0.25.0, before
 * versioned documents and `deserializeWithExtensions` existed, so what passes
 * here, and compiles, is what that release did.
 */
import { describe, expect, expectTypeOf, it, vi } from 'vitest';
import { createImageId, type AnnotationState, type ImageId } from '@osdlabel/viewer-api';
import { createAnnotationContextId } from '@osdlabel/annotation-context';
import { createAnnotationId, type AnnotationId } from '@osdlabel/annotation';
import { BoundedDenseMaskBuffer } from '@osdlabel/mask';
import { initFabricModule } from '@osdlabel/fabric-annotations';
import { createAnnotationFromGeometry } from '../../src/create-annotation.js';
import { createMaskAnnotation } from '../../src/create-mask-annotation.js';
import {
  deserialize,
  serialize,
  SerializationError,
  type DeserializeOptions,
  type DeserializeResult,
} from '../../src/serialization-configured.js';
import type { OsdAnnotation, OsdFields } from '../../src/types.js';
import { DOCUMENT_0_21_0_JSON } from './document-0.21.0.js';

initFabricModule();

const imageId = createImageId('img-1');
const contextId = createAnnotationContextId('ctx-1');

function rectangle(id: string): OsdAnnotation {
  return createAnnotationFromGeometry(
    { type: 'rectangle', origin: { x: 10, y: 20 }, width: 100, height: 50, rotation: 0 },
    { imageId, contextId, toolType: 'rectangle', id: createAnnotationId(id) },
  );
}

function mask(id: string): OsdAnnotation {
  const buffer = new BoundedDenseMaskBuffer({ imageWidth: 64, imageHeight: 64 });
  for (let x = 4; x < 12; x++) buffer.set(x, 8, 1);
  return createMaskAnnotation(buffer.snapshot(), {
    imageId,
    contextId,
    id: createAnnotationId(id),
  });
}

function stateWith(annotations: readonly OsdAnnotation[]): AnnotationState<OsdFields> {
  const byImage: Record<ImageId, Record<AnnotationId, OsdAnnotation>> = {};
  for (const a of annotations) byImage[a.imageId] = { ...byImage[a.imageId], [a.id]: a };
  return { byImage, changeCounter: 0 };
}

const throughJson = (value: unknown): unknown => JSON.parse(JSON.stringify(value));

function messageOf(doc: unknown): string {
  try {
    deserialize(doc);
  } catch (err) {
    expect(err).toBeInstanceOf(SerializationError);
    return (err as SerializationError).message;
  }
  throw new Error('deserialize accepted the document');
}

describe('a bare array is written and read as in 0.25.0', () => {
  it('serialize returns the annotations of the state, in an array and nothing else', () => {
    const annotations = [rectangle('r'), mask('m')];
    const doc = serialize(stateWith(annotations));

    expect(Array.isArray(doc)).toBe(true);
    expect(JSON.stringify(doc)).toBe(JSON.stringify(annotations));
  });

  it('writes back every value of a document 0.21.0 saved, then the same bytes each time', () => {
    const resave = (doc: unknown) =>
      serialize({ byImage: deserialize(doc).byImage, changeCounter: 0 });
    const saved: unknown = JSON.parse(DOCUMENT_0_21_0_JSON);

    const once = resave(saved);
    expect(once).toEqual(saved);
    // Loading orders an annotation's keys as the schema does, once.
    expect(JSON.stringify(resave(throughJson(once)))).toBe(JSON.stringify(once));
  });

  it('deserialize returns byImage and skipped, and no other field', () => {
    const result = deserialize(throughJson([rectangle('r')]));

    expect(Object.keys(result)).toEqual(['byImage', 'skipped']);
    expect(result.skipped).toEqual([]);
  });

  it('refuses what is neither an array nor an object in the same words', () => {
    expect(messageOf(null)).toBe(
      'Validation failed: Invalid type: Expected Array but received null',
    );
    expect(messageOf(undefined)).toBe(
      'Validation failed: Invalid type: Expected Array but received undefined',
    );
    expect(messageOf('[]')).toBe(
      'Validation failed: Invalid type: Expected Array but received "[]"',
    );
  });
});

describe('deserialize has the one signature it had in 0.25.0', () => {
  it('gives a function typed as it its parameter types', () => {
    // An overload would take these away: both would be implicitly `any`.
    const read: typeof deserialize = (doc, options) => deserialize(doc, options);
    class Store {
      constructor(readonly load: typeof deserialize) {}
    }
    const store = new Store((doc) => deserialize(doc));

    expect(read([]).skipped).toEqual([]);
    expect(store.load([]).skipped).toEqual([]);
  });

  it('is what ReturnType, Parameters and a typed mock see', () => {
    expectTypeOf<ReturnType<typeof deserialize>>().toEqualTypeOf<DeserializeResult<OsdFields>>();
    expectTypeOf<Parameters<typeof deserialize>>().toEqualTypeOf<
      [doc: unknown, options?: DeserializeOptions]
    >();
    expectTypeOf(deserialize).toEqualTypeOf<
      (doc: unknown, options?: DeserializeOptions) => DeserializeResult<OsdFields>
    >();

    const mock = vi.fn<typeof deserialize>();
    mock.mockReturnValue({ byImage: {}, skipped: [] });
    mock.mockImplementation((doc) => deserialize(doc));
    const read: typeof deserialize = mock;
    expect(read([]).skipped).toEqual([]);
  });

  it('ignores an option it does not know, extensionSchema included', () => {
    const doc = throughJson([rectangle('r')]);
    const refuse = () => {
      throw new Error('called');
    };
    const options: object = {
      unknown: true,
      extensionSchema: { '~standard': { version: 1, vendor: 'test', validate: refuse } },
    };
    expect(deserialize(doc, options)).toEqual(deserialize(doc));
  });
});

describe('a field the schema does not know', () => {
  /** `annotation` as saved, with `changes` made to the JSON by hand. */
  function loaded(
    annotation: OsdAnnotation,
    changes: (saved: Record<string, Record<string, unknown>>) => Record<string, unknown>,
  ): OsdAnnotation {
    const saved = throughJson(annotation) as Record<string, Record<string, unknown>>;
    const { byImage } = deserialize([changes(saved)]);
    const back = byImage[imageId]?.[annotation.id];
    expect(back).toBeDefined();
    return back!;
  }

  it('is dropped from the top level of an annotation, without an error or a skip', () => {
    const back = loaded(rectangle('r'), (saved) => ({ ...saved, reviewer: 'ann', score: 3 }));

    expect(back).toEqual(throughJson(rectangleAs(back)));
    expect(back).not.toHaveProperty('reviewer');
    expect(back).not.toHaveProperty('score');
  });

  it('is dropped from the geometry of a vector and of a mask', () => {
    const vector = loaded(rectangle('r'), (saved) => ({
      ...saved,
      geometry: { ...saved['geometry'], source: 'detector' },
    }));
    const pixels = loaded(mask('m'), (saved) => ({
      ...saved,
      geometry: { ...saved['geometry'], source: 'detector' },
    }));

    expect(vector.geometry).not.toHaveProperty('source');
    expect(pixels.geometry).not.toHaveProperty('source');
  });

  it('is dropped from rawAnnotationData itself', () => {
    const add = (saved: Record<string, Record<string, unknown>>) => ({
      ...saved,
      rawAnnotationData: { ...saved['rawAnnotationData'], origin: 'import' },
    });

    expect(loaded(rectangle('r'), add).rawAnnotationData).not.toHaveProperty('origin');
    expect(loaded(mask('m'), add).rawAnnotationData).not.toHaveProperty('origin');
  });

  it('is kept inside a Fabric payload and dropped inside a mask payload', () => {
    const add = (saved: Record<string, Record<string, unknown>>) => ({
      ...saved,
      rawAnnotationData: {
        ...saved['rawAnnotationData'],
        data: { ...(saved['rawAnnotationData']!['data'] as object), note: 'kept?' },
      },
    });

    expect(loaded(rectangle('r'), add).rawAnnotationData.data).toHaveProperty('note', 'kept?');
    expect(loaded(mask('m'), add).rawAnnotationData.data).not.toHaveProperty('note');
  });

  it('is kept at the top level under the one name the schema still knows, metadata', () => {
    const back = loaded(rectangle('r'), (saved) => ({ ...saved, metadata: { site: 'A' } }));
    expect(back).toHaveProperty('metadata', { site: 'A' });

    // The type lost the field in April; the schema still checks it, so one
    // that is no record refuses the document.
    const bad = { ...(throughJson(rectangle('r')) as object), metadata: 'site A' };
    expect(messageOf([bad])).toBe(
      'Validation failed: Invalid type: Expected Object but received "site A"',
    );
  });

  /** The library's own fields of `annotation`, for comparing with what loaded. */
  function rectangleAs(annotation: OsdAnnotation): OsdAnnotation {
    const { createdAt, updatedAt } = annotation;
    return { ...rectangle(annotation.id), createdAt, updatedAt };
  }
});
