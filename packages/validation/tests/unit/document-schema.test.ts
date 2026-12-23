import { describe, expect, it } from 'vitest';
import * as v from 'valibot';
import {
  ANNOTATION_DOCUMENT_FORMAT,
  ANNOTATION_DOCUMENT_VERSION,
  AnnotationDocumentSchema,
} from '../../src/index.js';
import { MAX_READABLE_DOCUMENT_VERSION } from '../../src/schemas/constants.js';

const envelope = (changes: Record<string, unknown> = {}): Record<string, unknown> => ({
  format: 'osdlabel-annotations',
  version: 1,
  annotations: [],
  ...changes,
});

/** Every issue's message, in order; `deserialize` reports the first. */
function issuesOf(doc: unknown): string[] {
  const result = v.safeParse(AnnotationDocumentSchema, doc);
  expect(result.success).toBe(false);
  return result.issues!.map((issue) => issue.message);
}

const NO_FORMAT =
  'Document has no format: expected an array of annotations, or an object whose format is ' +
  '"osdlabel-annotations"';

describe('AnnotationDocumentSchema', () => {
  it('pins the format and version that saved documents carry', () => {
    expect(ANNOTATION_DOCUMENT_FORMAT).toBe('osdlabel-annotations');
    expect(ANNOTATION_DOCUMENT_VERSION).toBe(1);
  });

  it('reads every version from 1 to its newest, the one it writes among them', () => {
    expect(ANNOTATION_DOCUMENT_VERSION).toBeLessThanOrEqual(MAX_READABLE_DOCUMENT_VERSION);
    for (let version = 1; version <= MAX_READABLE_DOCUMENT_VERSION; version++) {
      expect(v.is(AnnotationDocumentSchema, envelope({ version }))).toBe(true);
    }
    expect(issuesOf(envelope({ version: MAX_READABLE_DOCUMENT_VERSION + 1 }))).toEqual([
      `Document version is ${MAX_READABLE_DOCUMENT_VERSION + 1}, but this release of osdlabel ` +
        `reads versions up to ${MAX_READABLE_DOCUMENT_VERSION}; upgrade osdlabel to read it`,
    ]);
  });

  it('accepts an envelope and leaves what its annotations are to the reader', () => {
    const doc = envelope({ annotations: [null, 'x', { id: 1 }] });
    expect(v.parse(AnnotationDocumentSchema, doc)).toEqual(doc);
  });

  it('ignores a field it does not know, and drops it from the output', () => {
    const doc = envelope({ exportedAt: '2026-12-22', images: [1] });
    expect(v.parse(AnnotationDocumentSchema, doc)).toEqual(envelope());
  });

  it.each<[string, unknown, string]>([
    ['another format', 'geojson', '"geojson"'],
    ['a format of the wrong case', 'Osdlabel-Annotations', '"Osdlabel-Annotations"'],
    ['a number', 7, '7'],
    ['null', null, 'null'],
    ['an object', {}, 'an object'],
  ])('refuses %s as the format', (_name, format, shown) => {
    expect(issuesOf(envelope({ format }))).toEqual([
      `Document format is ${shown}, not "osdlabel-annotations"`,
    ]);
  });

  it('refuses a newer version, naming it and the newest it reads', () => {
    expect(issuesOf(envelope({ version: 2 }))).toEqual([
      'Document version is 2, but this release of osdlabel reads versions up to 1; ' +
        'upgrade osdlabel to read it',
    ]);
  });

  it.each<[string, unknown, string]>([
    ['zero', 0, '0'],
    ['a negative', -1, '-1'],
    ['a fraction', 1.5, '1.5'],
    ['NaN', NaN, 'NaN'],
    ['Infinity', Infinity, 'Infinity'],
    ['a string', '1', '"1"'],
    ['null', null, 'null'],
    ['an array', [1], 'an array'],
  ])('refuses %s as the version', (_name, version, shown) => {
    expect(issuesOf(envelope({ version }))[0]).toBe(
      `Document version must be a positive integer, got ${shown}`,
    );
  });

  it('names a field that is missing', () => {
    expect(issuesOf({ version: 1, annotations: [] })).toEqual([NO_FORMAT]);
    expect(issuesOf({ format: 'osdlabel-annotations', annotations: [] })).toEqual([
      'Document has no version',
    ]);
    expect(issuesOf({ format: 'osdlabel-annotations', version: 1 })).toEqual([
      'Document annotations must be an array, got undefined',
    ]);
  });

  it.each<[string, unknown, string]>([
    ['an object', {}, 'an object'],
    ['null', null, 'null'],
    ['a string', '[]', 'a string'],
  ])('refuses %s as the annotations', (_name, annotations, shown) => {
    expect(issuesOf(envelope({ annotations }))).toEqual([
      `Document annotations must be an array, got ${shown}`,
    ]);
  });

  it('refuses what is no object at all', () => {
    expect(issuesOf(null)).toEqual([NO_FORMAT]);
    expect(issuesOf('osdlabel-annotations')).toEqual([NO_FORMAT]);
  });

  it('reports the format before the version, and the version before the annotations', () => {
    expect(issuesOf({ format: 'x', version: 9 })[0]).toContain('Document format is "x"');
    expect(issuesOf(envelope({ version: 9, annotations: {} }))[0]).toContain(
      'Document version is 9',
    );
  });

  it('quotes a hostile format safely and cut short', () => {
    const [message] = issuesOf(envelope({ format: `\u202e"\n${'x'.repeat(1_000_000)}` }));
    expect(message).toBe(
      `Document format is "\\u202e\\"\\n${'x'.repeat(29)}"…, not "osdlabel-annotations"`,
    );
  });
});
