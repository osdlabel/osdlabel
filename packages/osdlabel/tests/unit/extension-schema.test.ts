/**
 * `deserializeWithExtensions`: a host's own fields are validated, kept
 * and typed. What happens to them without it is pinned in
 * `serialization-configured.bare-array.test.ts`.
 */
import { describe, expect, expectTypeOf, it } from 'vitest';
import * as v from 'valibot';
import { createImageId, type AnnotationState } from '@osdlabel/viewer-api';
import { createAnnotationContextId } from '@osdlabel/annotation-context';
import { createAnnotationId } from '@osdlabel/annotation';
import { BoundedDenseMaskBuffer, cocoRleCodec, createMaskCodecRegistry } from '@osdlabel/mask';
import { initFabricModule } from '@osdlabel/fabric-annotations';
import { applyAnnotationAction } from '../../src/actions.js';
import { createAnnotationFromGeometry } from '../../src/create-annotation.js';
import { createMaskAnnotation } from '../../src/create-mask-annotation.js';
import {
  deserialize,
  deserializeWithExtensions,
  SerializationError,
  type DeserializeResult,
} from '../../src/serialization-configured.js';
import { serializeDocument } from '../../src/serialize-document.js';
import type { ExtensionSchema } from '../../src/extension-schema.js';
import type { OsdAnnotation, OsdFields } from '../../src/types.js';

initFabricModule();

const imageId = createImageId('img-1');
const contextId = createAnnotationContextId('ctx-1');
const rId = createAnnotationId('r');
const mId = createAnnotationId('m');

const rectangle: OsdAnnotation = createAnnotationFromGeometry(
  { type: 'rectangle', origin: { x: 10, y: 20 }, width: 100, height: 50, rotation: 0 },
  { imageId, contextId, toolType: 'rectangle', id: rId, label: 'lesion' },
);

const buffer = new BoundedDenseMaskBuffer({ imageWidth: 64, imageHeight: 64 });
for (let x = 4; x < 12; x++) buffer.set(x, 8, 1);
const mask: OsdAnnotation = createMaskAnnotation(buffer.snapshot(), {
  imageId,
  contextId,
  id: mId,
});

const ReviewSchema = v.object({
  reviewer: v.string(),
  review: v.optional(v.object({ score: v.number() })),
});
type Review = v.InferOutput<typeof ReviewSchema>;

const throughJson = (value: unknown): unknown => JSON.parse(JSON.stringify(value));

/** `annotation` as a host saves it with fields of its own. */
function saved(annotation: OsdAnnotation, fields: Record<string, unknown>): unknown {
  return throughJson({ ...annotation, ...fields });
}

/** A Standard Schema that is not Valibot's. */
function schemaOf<E extends object>(
  validate: ExtensionSchema<E>['~standard']['validate'],
): ExtensionSchema<E> {
  return { '~standard': { version: 1, vendor: 'test', validate } };
}

function rejection(doc: unknown, extensionSchema: ExtensionSchema<object>): SerializationError {
  try {
    deserializeWithExtensions(doc, { extensionSchema });
  } catch (err) {
    expect(err).toBeInstanceOf(SerializationError);
    return err as SerializationError;
  }
  throw new Error('deserialize accepted the document');
}

describe('deserializeWithExtensions: declared fields are kept', () => {
  const doc = [
    saved(rectangle, { reviewer: 'ann', review: { score: 3 }, undeclared: true }),
    saved(mask, { reviewer: 'bob' }),
  ];

  it.each<[string, unknown]>([
    ['a bare array', doc],
    ['an envelope', { format: 'osdlabel-annotations', version: 1, annotations: doc }],
  ])('from %s, on vectors and masks, beside every library field', (_name, input) => {
    const { byImage, skipped } = deserializeWithExtensions(input, {
      extensionSchema: ReviewSchema,
    });

    expect(skipped).toEqual([]);
    expect(byImage[imageId]).toEqual({
      r: saved(rectangle, { reviewer: 'ann', review: { score: 3 } }),
      m: saved(mask, { reviewer: 'bob' }),
    });
  });

  it('changes nothing else: without them the result is that of no schema', () => {
    const plain = throughJson([rectangle, mask]);
    expect(deserializeWithExtensions(plain, { extensionSchema: v.object({}) })).toEqual(
      deserialize(plain),
    );
  });

  it('follows the schema on a field it does not declare', () => {
    const entry = [saved(rectangle, { reviewer: 'ann', undeclared: true })];
    const loose = deserializeWithExtensions(entry, {
      extensionSchema: v.looseObject({ reviewer: v.string() }),
    });
    expect(loose.byImage[imageId]![rId]).toHaveProperty('undeclared', true);

    // Only the host's fields reach the schema, so a strict one is usable: it
    // refuses the undeclared field, not osdlabel's.
    const strict = v.strictObject({ reviewer: v.string() });
    expect(rejection(entry, strict).message).toMatch(/^Validation failed: Annotation "r" .*undecl/);
    expect(() =>
      deserializeWithExtensions([saved(rectangle, { reviewer: 'ann' })], {
        extensionSchema: strict,
      }),
    ).not.toThrow();
  });

  it('keeps what the schema returns, defaults and transforms included', () => {
    const extensionSchema = v.object({
      reviewedAt: v.pipe(
        v.string(),
        v.transform((s) => new Date(s)),
      ),
      status: v.optional(v.string(), 'open'),
    });
    const { byImage } = deserializeWithExtensions(
      [saved(rectangle, { reviewedAt: '2026-12-22' })],
      {
        extensionSchema,
      },
    );

    const back = byImage[imageId]![rId]!;
    expectTypeOf(back.reviewedAt).toEqualTypeOf<Date>();
    expect(back.reviewedAt).toEqual(new Date('2026-12-22'));
    expect(back.status).toBe('open');
  });

  it('keeps metadata, which the library schema still knows, and lets a host declare it', () => {
    const entry = [saved(rectangle, { metadata: { site: 'A', bed: 4 } })];
    const undeclared = deserializeWithExtensions(entry, { extensionSchema: v.object({}) });
    expect(undeclared.byImage[imageId]![rId]).toHaveProperty('metadata', { site: 'A', bed: 4 });

    const declared = deserializeWithExtensions(entry, {
      extensionSchema: v.object({ metadata: v.object({ site: v.string() }) }),
    });
    expect(declared.byImage[imageId]![rId]!.metadata).toEqual({ site: 'A' });
  });

  it('gives the schema metadata, but has checked it is an object first', () => {
    const entry = [saved(rectangle, { metadata: { site: 'A' } })];
    expect(rejection(entry, v.strictObject({})).message).toMatch(/Annotation "r" .*metadata/);

    const text = [saved(rectangle, { metadata: 'site A' })];
    const err = rejection(text, v.object({ metadata: v.string() }));
    expect(err.message).toBe(
      'Validation failed: Invalid type: Expected Object but received "site A"',
    );
  });

  it('survives an edit, a save and a mask codec', () => {
    const extensionSchema = ReviewSchema;
    const { byImage } = deserializeWithExtensions(doc, { extensionSchema });
    const state: AnnotationState<OsdFields> = { byImage, changeCounter: 0 };
    applyAnnotationAction(state, {
      type: 'UPDATE_ANNOTATION',
      payload: { id: rId, imageId, patch: { label: 'edited' } },
    });

    const exported = serializeDocument(state, { maskCodec: cocoRleCodec });
    const back = deserializeWithExtensions(throughJson(exported), {
      extensionSchema,
      maskCodecs: createMaskCodecRegistry(cocoRleCodec),
    });
    expect(back.byImage[imageId]![rId]).toMatchObject({ label: 'edited', reviewer: 'ann' });
    expect(back.byImage[imageId]![mId]).toMatchObject({ reviewer: 'bob' });
  });
});

describe('extensionSchema: what refuses the document', () => {
  it('a field that does not match, naming the annotation and where', () => {
    const doc = [
      saved(rectangle, { reviewer: 'ann' }),
      saved(mask, { reviewer: 'bob', review: { score: 'high' } }),
    ];
    const err = rejection(doc, ReviewSchema);

    expect(err.message).toBe(
      'Validation failed: Annotation "m" does not match extensionSchema at review.score: ' +
        'Invalid type: Expected number but received "high"',
    );
    // The host can read every issue its schema reported.
    const problem = err.cause;
    expect(problem).toBeInstanceOf(Error);
    expect((problem as Error).cause).toEqual([
      expect.objectContaining({ message: expect.stringContaining('Expected number') as unknown }),
    ]);
  });

  it('a declared field that is missing', () => {
    expect(rejection([saved(rectangle, {})], ReviewSchema).message).toMatch(
      /^Validation failed: Annotation "r" does not match extensionSchema at reviewer: /,
    );
  });

  it("reports an annotation the library refuses first, whatever the host's fields", () => {
    const doc = [saved(rectangle, {}), { ...(saved(mask, {}) as object), imageId: '' }];
    expect(rejection(doc, ReviewSchema).message).not.toContain('extensionSchema');
  });

  it('does not check a mask that was skipped', () => {
    const raw = mask.rawAnnotationData;
    const broken = saved(mask, {
      reviewer: 7,
      rawAnnotationData: { ...raw, data: { ...raw.data, counts: 'AAAA' } },
    });
    const { skipped } = deserializeWithExtensions([broken, saved(rectangle, { reviewer: 'ann' })], {
      extensionSchema: ReviewSchema,
    });
    expect(skipped.map((s) => s.id)).toEqual(['m']);
  });

  it.each<[string, ExtensionSchema<object>, string]>([
    [
      'an asynchronous schema, whose rejection does not go unhandled',
      schemaOf(() => Promise.reject(new Error('late'))),
      'Annotation "r" could not be checked, because its extensionSchema is asynchronous',
    ],
    [
      'a schema that throws',
      schemaOf(() => {
        throw new TypeError('boom');
      }),
      'Annotation "r" could not be checked, because its extensionSchema threw: boom',
    ],
    [
      'a schema that returns no object',
      schemaOf(() => ({ value: ['x'] })),
      'Annotation "r" could not be extended, because its extensionSchema returned an array, ' +
        'not an object',
    ],
    [
      'a schema that returns a field osdlabel owns',
      schemaOf(() => ({ value: { id: 'other' } })),
      'Annotation "r" could not be extended, because its extensionSchema returned "id", a field ' +
        'osdlabel owns',
    ],
    [
      'a schema that returns no value',
      schemaOf(() => ({}) as { value: object }),
      'Annotation "r" could not be extended, because its extensionSchema returned undefined, ' +
        'not an object',
    ],
    [
      'a schema whose validate returns nothing',
      schemaOf(() => undefined as unknown as { value: object }),
      'Annotation "r" could not be checked, because its extensionSchema\'s validate returned ' +
        'undefined, not a result',
    ],
    [
      'a schema whose validate returns a scalar',
      schemaOf(() => true as unknown as { value: object }),
      'Annotation "r" could not be checked, because its extensionSchema\'s validate returned ' +
        'a boolean, not a result',
    ],
    [
      'a returned value with a getter that throws',
      schemaOf(() => ({
        value: {
          get note(): string {
            throw new Error('boom');
          },
        },
      })),
      'Annotation "r" could not be extended, because reading what its extensionSchema returned ' +
        'threw: boom',
    ],
    [
      'a schema that throws a value with no string form',
      schemaOf(() => {
        throw Object.create(null) as Error;
      }),
      'Annotation "r" could not be checked, because its extensionSchema threw: a value with no ' +
        'string form',
    ],
    [
      'issues that are no array',
      schemaOf(() => ({ issues: 'bad' as unknown as [] })),
      'Annotation "r" does not match extensionSchema',
    ],
    [
      'an issue that is null',
      schemaOf(() => ({ issues: [null] as unknown as [] })),
      'Annotation "r" does not match extensionSchema',
    ],
    [
      'an issue whose path items are null, or have no key',
      schemaOf(() => ({
        issues: [{ message: 'bad', path: ['tags', null, {}, 2] as unknown as string[] }],
      })),
      'Annotation "r" does not match extensionSchema at tags.?.?.2: bad',
    ],
    [
      'an issue whose path is no array and which has no message',
      schemaOf(() => ({ issues: [{ path: 'tags' }] as unknown as [] })),
      'Annotation "r" does not match extensionSchema',
    ],
    [
      'a schema that reports a failure with no issue in it',
      schemaOf(() => ({ issues: [] })),
      'Annotation "r" does not match extensionSchema',
    ],
  ])('%s', (_name, schema, message) => {
    expect(rejection([rectangle], schema).message).toBe(`Validation failed: ${message}`);
  });

  it('reads an issue path in either form Standard Schema allows', () => {
    const schema = schemaOf(() => ({
      issues: [{ message: 'bad', path: ['tags', { key: 0 }] }],
    }));
    expect(rejection([rectangle], schema).message).toContain('at tags.0: bad');
  });
});

describe('deserializeWithExtensions: a missing or unusable schema', () => {
  // Read without a schema, a document would load and lose the host's fields.
  const untyped = deserializeWithExtensions as (...args: unknown[]) => unknown;

  it.each<[string, readonly unknown[], string]>([
    ['no options', [], 'undefined'],
    ['null options', [null], 'undefined'],
    ['empty options', [{}], 'undefined'],
    ['extensionSchema: undefined', [{ extensionSchema: undefined }], 'undefined'],
    ['a misspelt key', [{ schema: ReviewSchema }], 'undefined'],
    ['extensionSchema: null', [{ extensionSchema: null }], 'null'],
    ['a schema that is {}', [{ extensionSchema: {} }], 'an object'],
    ['a schema with no validate', [{ extensionSchema: { '~standard': {} } }], 'an object'],
    ['a plain function', [{ extensionSchema: () => true }], 'a function'],
  ])('%s is refused, whatever the document holds', (_name, options, shown) => {
    const message =
      `deserializeWithExtensions needs an extensionSchema that implements Standard Schema, ` +
      `got ${shown}; to read a document without one, use deserialize`;
    for (const doc of [[], [saved(rectangle, { reviewer: 'ann' })], { format: 'other' }]) {
      const read = () => untyped(doc, ...options);
      expect(read).toThrow(SerializationError);
      expect(read).toThrow(message);
    }
  });

  it('a schema that is itself a function is used', () => {
    const extensionSchema = Object.assign(
      () => undefined,
      schemaOf(() => ({ value: { n: 1 } })),
    );
    const { byImage } = deserializeWithExtensions([rectangle], { extensionSchema });
    expect(byImage[imageId]![rId]!.n).toBe(1);
  });
});

describe('extensionSchema: hostile fields', () => {
  it("escapes and cuts short the annotation's id in its own messages", () => {
    const id = `\u202e\n${'x'.repeat(300)}`;
    const err = rejection([{ ...rectangle, id }], ReviewSchema);
    expect(err.message).toContain(
      `Annotation "\\u202e\\u000a${'x'.repeat(98)}…" does not match extensionSchema at reviewer`,
    );
  });

  it('never gives the schema a field osdlabel owns, so one it requires is missing', () => {
    expect(rejection([rectangle], v.object({ label: v.string() })).message).toContain(
      'does not match extensionSchema at label: ',
    );
  });

  it('escapes and cuts short what an issue quotes, its path and its message', () => {
    const long = 'x'.repeat(1_000_000);
    const at = (message: string, path: PropertyKey[]) =>
      rejection(
        [rectangle],
        schemaOf(() => ({ issues: [{ message, path }] })),
      ).message;
    const start = 'Validation failed: Annotation "r" does not match extensionSchema at ';

    expect(at('no \u202e\n\ud800 "é" 👍🏽', ['a\u200b\n', 'b'])).toBe(
      `${start}a\\u200b\\u000a.b: no \\u202e\\u000a\\ud800 "é" 👍🏽`,
    );
    expect(at(long, [long])).toBe(`${start}${'x'.repeat(32)}…: ${'x'.repeat(200)}…`);
    expect(at('bad', Array<string>(100_000).fill('k'))).toBe(`${start}k.k.k.k.k.k.k.k.…: bad`);
  });

  it('drops a __proto__ the schema returns, so a copy takes no prototype from it', () => {
    const value: unknown = JSON.parse('{"__proto__":{"polluted":true},"note":"n"}');
    const { byImage } = deserializeWithExtensions([rectangle], {
      extensionSchema: schemaOf(() => ({ value: value as { note: string } })),
    });

    const back = byImage[imageId]![rId]!;
    expect(back.note).toBe('n');
    expect(Object.hasOwn(back, '__proto__')).toBe(false);
    const copy: object = Object.assign({}, back);
    expect(Object.getPrototypeOf(copy)).toBe(Object.prototype);
    expect(copy).not.toHaveProperty('polluted');
  });

  it('gives the schema only the host fields, without __proto__', () => {
    const seen: unknown[] = [];
    const schema = schemaOf<Record<string, unknown>>((value) => {
      seen.push(value);
      return { value: value as Record<string, unknown> };
    });
    const json = JSON.stringify(rectangle).replace(
      '{',
      '{"__proto__":{"polluted":true},"constructor":1,"note":"n",',
    );
    const { byImage } = deserializeWithExtensions([JSON.parse(json)], { extensionSchema: schema });

    expect(seen).toHaveLength(1);
    expect(Object.keys(seen[0] as object)).toEqual(['constructor', 'note']);
    // Assigned rather than left out, it would lend the schema its keys.
    expect(Object.getPrototypeOf(seen[0])).toBe(Object.prototype);
    const back = byImage[imageId]![rId]!;
    expect(back.note).toBe('n');
    expect(Object.getPrototypeOf(back)).toBe(Object.prototype);
    expect(Object.hasOwn(back, '__proto__')).toBe(false);
    expect(({} as { polluted?: unknown }).polluted).toBeUndefined();
  });
});

describe('extensionSchema: types', () => {
  const doc = [saved(rectangle, { reviewer: 'ann' })];

  it('adds the declared fields to the result, and only from this function', () => {
    const extended = deserializeWithExtensions(doc, { extensionSchema: ReviewSchema });
    expectTypeOf(extended).toEqualTypeOf<DeserializeResult<OsdFields & Review>>();
    const annotation = extended.byImage[imageId]![rId]!;
    expectTypeOf(annotation.reviewer).toEqualTypeOf<string>();
    // @ts-expect-error -- not a field ReviewSchema declares
    void annotation.undeclared;

    const plain = deserialize(doc);
    expectTypeOf(plain).toEqualTypeOf<DeserializeResult<OsdFields>>();
    // @ts-expect-error -- dropped, so not in the type
    expect(plain.byImage[imageId]![rId]!.reviewer).toBeUndefined();
  });

  it('gives a result loadAnnotations takes', () => {
    const extended = deserializeWithExtensions(doc, { extensionSchema: ReviewSchema });
    expectTypeOf(extended).toExtend<DeserializeResult<OsdFields>>();
  });

  it('needs a schema, so a wrapper that may have none picks the function', () => {
    const load = (schema?: typeof ReviewSchema): DeserializeResult<OsdFields> =>
      schema ? deserializeWithExtensions(doc, { extensionSchema: schema }) : deserialize(doc);
    expect(load(ReviewSchema).byImage[imageId]![rId]).toHaveProperty('reviewer', 'ann');
    expect(load().byImage[imageId]![rId]).not.toHaveProperty('reviewer');

    const calls = () => {
      // @ts-expect-error -- `deserialize` takes no schema
      deserialize(doc, { extensionSchema: ReviewSchema });
      // @ts-expect-error -- the options are required
      deserializeWithExtensions(doc);
      // @ts-expect-error -- and so is the schema
      deserializeWithExtensions(doc, { extensionSchema: undefined });
    };
    expect(calls).toBeTypeOf('function');
  });

  it('refuses a schema whose output is no object', () => {
    // @ts-expect-error -- extension fields are an object
    expect(() => deserializeWithExtensions(doc, { extensionSchema: v.string() })).toThrow(
      SerializationError,
    );
  });
});
