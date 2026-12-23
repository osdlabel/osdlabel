/**
 * `serializeDocument` writes what `serialize` writes, in an envelope, and
 * `deserialize` reads the two alike: the same annotations, the same limits,
 * the same refusals.
 */
import { describe, expect, it } from 'vitest';
import * as v from 'valibot';
import { AnnotationDocumentSchema } from '@osdlabel/validation';
import { createImageId, type AnnotationState, type ImageId } from '@osdlabel/viewer-api';
import { createAnnotationContextId } from '@osdlabel/annotation-context';
import { createAnnotationId, type AnnotationId } from '@osdlabel/annotation';
import {
  BoundedDenseMaskBuffer,
  cocoRleCodec,
  createMaskCodecRegistry,
  type MaskCodec,
} from '@osdlabel/mask';
import { initFabricModule } from '@osdlabel/fabric-annotations';
import { createAnnotationFromGeometry } from '../../src/create-annotation.js';
import { createMaskAnnotation } from '../../src/create-mask-annotation.js';
import {
  deserialize,
  serialize,
  SerializationError,
  type DeserializeOptions,
  type ExportedAnnotation,
} from '../../src/serialization-configured.js';
import { serializeDocument, type AnnotationDocument } from '../../src/serialize-document.js';
import type { OsdAnnotation, OsdFields } from '../../src/types.js';
import { DOCUMENT_0_21_0_JSON } from './document-0.21.0.js';

initFabricModule();

const contextId = createAnnotationContextId('ctx-1');

function rectangle(id: string, image = 'img-1'): OsdAnnotation {
  return createAnnotationFromGeometry(
    { type: 'rectangle', origin: { x: 10, y: 20 }, width: 100, height: 50, rotation: 0 },
    { imageId: createImageId(image), contextId, toolType: 'rectangle', id: createAnnotationId(id) },
  );
}

function mask(id: string, image = 'img-1'): OsdAnnotation {
  const buffer = new BoundedDenseMaskBuffer({ imageWidth: 64, imageHeight: 64 });
  for (let y = 8; y < 12; y++) for (let x = 4; x < 12 + y; x++) buffer.set(x, y, 1);
  return createMaskAnnotation(buffer.snapshot(), {
    imageId: createImageId(image),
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

function envelope(annotations: unknown, changes: Record<string, unknown> = {}): unknown {
  return { format: 'osdlabel-annotations', version: 1, annotations, ...changes };
}

function rejection(doc: unknown, options?: DeserializeOptions): SerializationError {
  try {
    deserialize(doc, options);
  } catch (err) {
    expect(err).toBeInstanceOf(SerializationError);
    return err as SerializationError;
  }
  throw new Error('deserialize accepted the document');
}

/** The result or refusal of reading `doc`, for comparing two documents' outcomes. */
function outcome(doc: unknown, options?: DeserializeOptions): unknown {
  try {
    return deserialize(doc, options);
  } catch (err) {
    expect(err).toBeInstanceOf(SerializationError);
    return (err as SerializationError).message;
  }
}

const state = stateWith([rectangle('r'), mask('m'), rectangle('r2', 'img-2'), mask('m2', 'img-2')]);

describe('serializeDocument', () => {
  it('wraps exactly what serialize returns, and records nothing else', () => {
    expect(serializeDocument(state)).toEqual({
      format: 'osdlabel-annotations',
      version: 1,
      annotations: serialize(state),
    });
    expect(Object.keys(serializeDocument(state))).toEqual(['format', 'version', 'annotations']);
  });

  it('re-encodes masks as serialize does when given a codec', () => {
    const options = { maskCodec: cocoRleCodec };
    const doc = serializeDocument(state, options);

    expect(doc.annotations).toEqual(serialize(state, options));
    expect(doc.annotations.map((a) => a.rawAnnotationData.format).sort()).toEqual([
      'coco-rle',
      'coco-rle',
      'fabric',
      'fabric',
    ]);
  });

  it('throws what serialize throws for a mask it cannot re-encode', () => {
    const maskCodec: MaskCodec = {
      format: 'broken',
      encode: () => {
        throw new RangeError('no');
      },
    };
    expect(() => serializeDocument(state, { maskCodec })).toThrow(SerializationError);
  });

  it('types its annotations as serialize does', () => {
    const plain: AnnotationDocument<OsdAnnotation> = serializeDocument(state);
    const exported: AnnotationDocument<ExportedAnnotation> = serializeDocument(state, {
      maskCodec: cocoRleCodec,
    });
    // @ts-expect-error -- an exported mask payload is not one the annotator reads
    const wrong: AnnotationDocument<OsdAnnotation> = exported;
    // @ts-expect-error -- the version is the literal this release writes
    const version: 2 = plain.version;
    expect([wrong, version]).toHaveLength(2);
  });
});

describe('deserialize: an envelope is read as the array in it', () => {
  const maskCodecs = createMaskCodecRegistry(cocoRleCodec);

  it('round-trips vectors and masks to the same result as the bare array', () => {
    const wrapped = deserialize(throughJson(serializeDocument(state)));

    expect(wrapped).toEqual(deserialize(throughJson(serialize(state))));
    expect(wrapped.byImage).toEqual(throughJson(state.byImage));
    expect(wrapped.skipped).toEqual([]);
  });

  it('round-trips masks exported through a codec to the same result', () => {
    const options = { maskCodec: cocoRleCodec };
    const wrapped = deserialize(throughJson(serializeDocument(state, options)), { maskCodecs });

    expect(wrapped).toEqual(deserialize(throughJson(serialize(state, options)), { maskCodecs }));
    expect(wrapped.byImage).toEqual(throughJson(state.byImage));
  });

  it('reads an empty document, and one 0.21.0 saved once it is wrapped', () => {
    expect(deserialize(envelope([])).byImage).toEqual({});

    const saved: unknown = JSON.parse(DOCUMENT_0_21_0_JSON);
    expect(deserialize(envelope(saved))).toEqual(deserialize(saved));
  });

  it('ignores a field of the envelope it does not know', () => {
    const doc = serializeDocument(state);
    expect(deserialize({ ...doc, generator: 'app 1.0', images: null })).toEqual(deserialize(doc));
  });

  it('does not say which form it read: the result has the same fields', () => {
    expect(Object.keys(deserialize(envelope([])))).toEqual(['byImage', 'skipped']);
  });
});

describe('AnnotationDocumentSchema', () => {
  it('says whether deserialize reads the envelope, without reading what it holds', () => {
    const readable = (doc: unknown) => v.safeParse(AnnotationDocumentSchema, doc).success;
    expect(readable(serializeDocument(state))).toBe(true);
    expect(readable(envelope([null]))).toBe(true);
    expect(readable(envelope([], { version: 99 }))).toBe(false);
    expect(readable(envelope([], { format: 'geojson' }))).toBe(false);
  });
});

describe('deserialize: a live array with holes, which JSON cannot hold', () => {
  it('has them ignored as a bare array, and refused inside an envelope', () => {
    const holed: unknown[] = [];
    holed[1] = rectangle('r');

    expect(Object.keys(deserialize(holed).byImage)).toEqual(['img-1']);
    expect(rejection(envelope(holed)).message).toMatch(/^Validation failed: /);
  });
});

describe('deserialize: an envelope it cannot read is refused for that first', () => {
  /** An entry no document may hold, to show it is never reached. */
  const bad = [null];

  it('a format that is not osdlabel-annotations', () => {
    expect(rejection(envelope(bad, { format: 'geojson' })).message).toBe(
      'Validation failed: Document format is "geojson", not "osdlabel-annotations"',
    );
  });

  it('a version newer than it reads', () => {
    expect(rejection(envelope(bad, { version: 2 })).message).toBe(
      'Validation failed: Document version is 2, but this release of osdlabel reads versions ' +
        'up to 1; upgrade osdlabel to read it',
    );
  });

  it('a version that is no version', () => {
    expect(rejection(envelope(bad, { version: '1.0.0' })).message).toBe(
      'Validation failed: Document version must be a positive integer, got "1.0.0"',
    );
  });

  it('an object with no format, such as state or a result passed in by mistake', () => {
    const message =
      'Validation failed: Document has no format: expected an array of annotations, or an ' +
      'object whose format is "osdlabel-annotations"';
    expect(rejection({}).message).toBe(message);
    expect(rejection(state).message).toBe(message);
    expect(rejection(deserialize([])).message).toBe(message);
    expect(rejection(new Map()).message).toBe(message);
    expect(rejection(new Date(0)).message).toBe(message);
  });

  it('annotations that are missing or no array, an envelope in an envelope included', () => {
    expect(rejection(envelope(undefined)).message).toBe(
      'Validation failed: Document annotations must be an array, got undefined',
    );
    expect(rejection(envelope(envelope([]))).message).toBe(
      'Validation failed: Document annotations must be an array, got an object',
    );
  });

  it('ahead of a decode bound that is no number, which it would otherwise report', () => {
    const options = { maxMaskCells: NaN };
    expect(rejection(envelope([], { version: 2 }), options).message).toContain('version is 2');
    expect(rejection(envelope([]), options).message).toContain('maxMaskCells must be');
  });

  it('carries the schema error as its cause', () => {
    expect(rejection({}).cause).toBeInstanceOf(Error);
  });
});

describe('deserialize: the protections of a bare array hold inside an envelope', () => {
  /** A saved mask with `data` changed. */
  function maskEntry(id: string, data: Record<string, unknown>): unknown {
    const saved = throughJson(mask(id)) as OsdAnnotation;
    return {
      ...saved,
      rawAnnotationData: {
        ...saved.rawAnnotationData,
        data: { ...saved.rawAnnotationData.data, ...data },
      },
    };
  }

  it('prototype-named image and annotation ids become ordinary keys', () => {
    const entries = [
      { ...rectangle('toString'), imageId: '__proto__' },
      { ...rectangle('__proto__'), imageId: 'constructor' },
    ];
    const { byImage } = deserialize(throughJson(envelope(entries)));

    expect(Object.getPrototypeOf(byImage)).toBeNull();
    expect(Object.keys(byImage).sort()).toEqual(['__proto__', 'constructor']);
    for (const forImage of Object.values(byImage)) {
      expect(Object.getPrototypeOf(forImage)).toBeNull();
      expect(Object.keys(forImage)).toHaveLength(1);
    }
    expect(typeof Object.prototype.toString).toBe('function');
    expect(String({})).toBe('[object Object]');
  });

  it('a __proto__ key in the envelope is ignored, and cannot supply its fields', () => {
    const hidden = '{"__proto__": {"format": "osdlabel-annotations", "version": 1}}';
    expect(rejection(JSON.parse(hidden)).message).toContain('Document has no format');

    const extra =
      '{"__proto__": {"polluted": true}, "constructor": {"prototype": {"polluted": true}}, ' +
      '"format": "osdlabel-annotations", "version": 1, "annotations": []}';
    expect(Object.keys(deserialize(JSON.parse(extra)).byImage)).toEqual([]);
    expect(({} as { polluted?: unknown }).polluted).toBeUndefined();
  });

  it.each<[string, readonly unknown[], DeserializeOptions | undefined]>([
    [
      'skips a mask whose runs do not fill its box, and keeps the rest',
      [maskEntry('bad', { counts: 'AAAA' }), rectangle('r')],
      undefined,
    ],
    [
      'skips a mask whose box is past the cell cap, before allocating it',
      [
        maskEntry('huge', { width: 6e7, height: 6e7, imageWidth: 6e7, imageHeight: 6e7 }),
        rectangle('r'),
      ],
      undefined,
    ],
    ['skips a mask over maxMaskCells', [mask('m'), rectangle('r')], { maxMaskCells: 10 }],
    [
      'refuses masks over the document budget',
      [mask('m'), mask('m2'), mask('m3')],
      { maxTotalMaskCells: 100 },
    ],
    ['refuses a null entry', [null], undefined],
    ['refuses a mismatched toolType', [{ ...rectangle('r'), toolType: 'line' }], undefined],
  ])('%s', (name, entries, options) => {
    const bare = outcome(throughJson(entries), options);

    // Not vacuous: the bare array has the outcome the case is named for.
    if (name.startsWith('refuses')) expect(typeof bare).toBe('string');
    else expect(bare).toHaveProperty('skipped.length', 1);
    expect(outcome(throughJson(envelope(entries)), options)).toEqual(bare);
  });
});
