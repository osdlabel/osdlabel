import type { AnnotationState } from '@osdlabel/viewer-api';
import { ANNOTATION_DOCUMENT_FORMAT, ANNOTATION_DOCUMENT_VERSION } from '@osdlabel/validation';
import {
  serialize,
  type ExportedAnnotation,
  type SerializeOptions,
} from './serialization-configured.js';
import type { OsdAnnotation, OsdFields } from './types.js';

/**
 * A versioned annotation document: the flat array {@link serialize} returns,
 * in an object that says what it is. {@link serializeDocument} writes one and
 * {@link deserialize} reads one.
 *
 * A reader ignores any other field, so a host may add its own beside these
 * (when it was exported, say). `deserialize` does not return them, so an app
 * that loads the document and saves it again drops any it does not carry over.
 */
export interface AnnotationDocument<A extends OsdAnnotation | ExportedAnnotation = OsdAnnotation> {
  readonly format: typeof ANNOTATION_DOCUMENT_FORMAT;
  readonly version: typeof ANNOTATION_DOCUMENT_VERSION;
  readonly annotations: readonly A[];
}

/**
 * Serialize OSD annotation state into a versioned document: what
 * {@link serialize} returns for the same arguments, under `annotations`,
 * beside the `format` and `version` that let a reader tell a document it
 * cannot read from a damaged one.
 *
 * {@link deserialize} reads both this and the bare array. **osdlabel 0.25.0
 * and older read only the bare array**, so keep writing that with `serialize`
 * while such a reader may open what you save.
 *
 * @throws {@link SerializationError} as `serialize` does, when a mask cannot be re-encoded.
 */
export function serializeDocument(state: AnnotationState<OsdFields>): AnnotationDocument;
/** As without `options`, with mask payloads re-encoded by {@link SerializeOptions.maskCodec}. */
export function serializeDocument(
  state: AnnotationState<OsdFields>,
  options: SerializeOptions,
): AnnotationDocument<ExportedAnnotation>;
export function serializeDocument(
  state: AnnotationState<OsdFields>,
  options?: SerializeOptions,
): AnnotationDocument<OsdAnnotation | ExportedAnnotation> {
  return {
    format: ANNOTATION_DOCUMENT_FORMAT,
    version: ANNOTATION_DOCUMENT_VERSION,
    annotations: options ? serialize(state, options) : serialize(state),
  };
}
