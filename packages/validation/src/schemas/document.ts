import * as v from 'valibot';
import { ANNOTATION_DOCUMENT_FORMAT, MAX_READABLE_DOCUMENT_VERSION } from './constants.js';
import { kindOf, quotedType } from './describe.js';

/** An untrusted value as an issue shows it: a number or a short string, else its kind. */
function shown(value: unknown): string {
  if (typeof value === 'number') return String(value);
  return typeof value === 'string' ? quotedType(value) : kindOf(value);
}

const versionMessage = (issue: { readonly input: unknown }): string =>
  `Document version must be a positive integer, got ${shown(issue.input)}`;

const annotationsMessage = (value: unknown): string =>
  `Document annotations must be an array, got ${kindOf(value)}`;

/** The issue for a value that is no object, or an object that lacks a field. */
function shapeMessage(issue: v.ObjectIssue): string {
  switch (issue.path?.[0]?.key) {
    case 'version':
      return 'Document has no version';
    case 'annotations':
      return annotationsMessage(undefined);
    default:
      return (
        `Document has no format: expected an array of annotations, or an object whose ` +
        `format is "${ANNOTATION_DOCUMENT_FORMAT}"`
      );
  }
}

/**
 * Schema for the envelope of a versioned annotation document: its `format`,
 * its `version`, and that `annotations` is an array. What the array holds is
 * not checked: that is {@link OsdAnnotationSchema}'s question, which
 * `osdlabel`'s `deserialize` asks of each entry once this has passed.
 *
 * The fields are checked in that order, so the first issue is about the
 * outermost thing wrong: another tool's file is reported for its `format`
 * rather than for the fields it lacks, and a document from a newer release for
 * its `version` rather than for whatever that version changed.
 *
 * Any other field of the envelope is ignored, and dropped from the output, so
 * a later release can add one without older readers refusing the document. They
 * then lose it if they save the document again.
 */
export const AnnotationDocumentSchema = v.object(
  {
    format: v.literal(
      ANNOTATION_DOCUMENT_FORMAT,
      (issue) => `Document format is ${shown(issue.input)}, not "${ANNOTATION_DOCUMENT_FORMAT}"`,
    ),
    version: v.pipe(
      v.number(versionMessage),
      v.integer(versionMessage),
      v.minValue(1, versionMessage),
      v.maxValue(
        MAX_READABLE_DOCUMENT_VERSION,
        (issue) =>
          `Document version is ${issue.input}, but this release of osdlabel reads versions ` +
          `up to ${MAX_READABLE_DOCUMENT_VERSION}; upgrade osdlabel to read it`,
      ),
    ),
    annotations: v.array(v.unknown(), (issue) => annotationsMessage(issue.input)),
  },
  shapeMessage,
);
