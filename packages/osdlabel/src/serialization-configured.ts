import type {
  Annotation,
  AnnotationId,
  RawAnnotationData,
  ToolDescriptor,
} from '@osdlabel/annotation';
import { MASK_RAW_FORMAT } from '@osdlabel/annotation';
import type { ImageId } from '@osdlabel/viewer-api';
import type { AnnotationState } from '@osdlabel/viewer-api';
import { getAllAnnotationsFlat } from '@osdlabel/viewer-api';
import {
  AnnotationDocumentSchema,
  OsdAnnotationCrossFieldSchema,
  OsdAnnotationSchema,
  createAnnotationSchemas,
  type AnnotationSchemas,
} from '@osdlabel/validation';
import {
  MAX_MASK_CELLS,
  asMaskRaster,
  decodeCanonicalRaster,
  isMaskDownsample,
} from '@osdlabel/mask';
import type {
  CanonicalMaskData,
  MaskCodec,
  MaskCodecRegistry,
  MaskRaster,
  MaskRasterInput,
} from '@osdlabel/mask';
import { maskAnnotationFields, maskGeometryFromSnapshot } from './create-mask-annotation.js';
import {
  requireExtensionSchema,
  withHostFields,
  type ExtensionSchema,
} from './extension-schema.js';
import type { OsdFields } from './types.js';
import * as v from 'valibot';

/** Error type for serialization/deserialization failures */
/**
 * What `serialize` and `deserialize` throw. When another error caused it — a
 * codec refusing a mask, say `CocoRunLimitExceededError` — that error is its
 * `cause`, so a host can tell the reasons apart by type.
 */
export class SerializationError extends Error {
  constructor(message: string, options?: { readonly cause?: unknown }) {
    super(message, options);
    this.name = 'SerializationError';
  }
}

/** An annotation that could not be loaded, and why. */
export interface DeserializeSkip {
  /** The annotation's `id` if it had a usable one, else `null`. */
  readonly id: string | null;
  readonly reason: string;
}

/** Result of deserializing an annotation array */
export interface DeserializeResult<E extends object = Record<never, never>> {
  readonly byImage: Record<ImageId, Record<AnnotationId, Annotation<E>>>;
  /**
   * Mask annotations dropped because their pixels could not be decoded.
   *
   * A malformed mask used to fail the whole document, so one bad annotation in
   * forty lost the other thirty-nine. Dropping it alone is the better trade,
   * but only if the loss is visible — check this before treating a load as
   * clean, and refuse the document yourself if partial data is not acceptable
   * for your use.
   *
   * Empty on a clean load. Everything else — a schema violation in an
   * annotation that loads, a blown budget — still throws, because those are
   * properties of the document rather than of one annotation in it. That
   * includes an annotation whose declared geometry disagrees with its payload
   * or its `toolType` (a mask payload under vector geometry, or mask geometry
   * under a `toolType` other than `segmentationBrush`, say), and a mask
   * payload whose geometry is present but is no geometry (`null`,
   * `{ type: 'Rectangle' }`): those are checked before any mask is decoded,
   * so such an annotation refuses the document even when its pixels could not
   * have been decoded either. A mask that declares no geometry is checked as
   * mask geometry, so under another tool it refuses the document too, whatever
   * its pixels. Only a mask whose declared fields pass those checks can be
   * skipped here. A skipped mask is never checked whole, so a fault in a
   * field those checks do not read (a missing `imageId`, a `toolType` that
   * names no tool) goes with it unreported.
   */
  readonly skipped: readonly DeserializeSkip[];
}

/** Options controlling how mask payloads are written. */
export interface SerializeOptions {
  /**
   * Re-encodes mask pixels into a downstream format (e.g. COCO RLE) on the way
   * out. Required when options are given at all — call `serialize(state)` with
   * no options to keep osdlabel's canonical encoding, which round-trips exactly.
   */
  readonly maskCodec: MaskCodec;
  /**
   * The largest mask, in cells of bounding box, that re-encoding will decode.
   * A cell is `d`×`d` image pixels on a mask at downsample `d`. Defaults to `MAX_MASK_CELLS`, which no mask in state can exceed:
   * the cap is checked when a mask is painted, created and imported. Pass a
   * lower value to fail fast on large masks; a higher one changes nothing.
   */
  readonly maxMaskCells?: number | undefined;
}

/**
 * An annotation whose mask payload has been re-encoded for export, so its
 * raw-data envelope is no longer one of the formats the annotator itself reads.
 */
export type ExportedAnnotation = Omit<Annotation<OsdFields>, 'rawAnnotationData'> & {
  readonly rawAnnotationData: RawAnnotationData<string, Record<string, unknown>>;
};

/** Options controlling how mask payloads are read. */
export interface DeserializeOptions {
  /**
   * Codecs used to recognise mask payloads written in a downstream format and
   * convert them back to the canonical encoding before the full schema checks
   * them (step 2 of {@link deserialize}).
   */
  readonly maskCodecs?: MaskCodecRegistry | undefined;
  /**
   * Cap on the cells any one mask's box may span — not image pixels: at
   * downsample `d` a cell is `d`×`d` image pixels. Defaults to
   * `MAX_MASK_CELLS` (64 Mi cells), which is also the ceiling — a
   * larger value is clamped, because the validation schema enforces the same
   * bound and is not per-call configurable. A mask above it is skipped (see
   * {@link DeserializeResult.skipped}) rather than failing the document.
   *
   * Worth lowering when the document is genuinely untrusted: the default is
   * sized for what a user can paint, not for what an attacker can declare.
   */
  readonly maxMaskCells?: number | undefined;
  /**
   * Cap on the work *all* masks in the document may cost to decode together.
   * Each decoded mask is charged the cells of its decoded box (`width ×
   * height` at its own downsample, so image pixels only at downsample 1; set
   * or clear alike) **plus** the runs of its canonical row-major encoding (a
   * background and a foreground run per foreground span, touching spans
   * merged, and a trailing background run) or, for a payload already in the
   * canonical format, the runs its bytes hold when that is more (zero-length
   * runs included, so padding a payload does not make it cheap). The cells
   * are checked before
   * each decode, which is handed what is left of the budget as its cell cap;
   * the runs are billed after it, so the total can overrun by one mask's runs,
   * and the next mask then pays for both. Named for its cells, the larger
   * term; the runs are what bill a mask's structure. Defaults to
   * {@link DEFAULT_MAX_TOTAL_MASK_CELLS}.
   *
   * Without this, a per-mask cap is no bound at all — a document can hold
   * arbitrarily many masks that are each individually legal.
   */
  readonly maxTotalMaskCells?: number | undefined;
  /**
   * Tools from outside osdlabel whose annotations the document may hold, by
   * their DOM-free descriptors. A document holding a geometry or a tool that
   * is neither built in nor listed here is refused whole, as any document
   * with an invalid annotation is; the message names the type.
   */
  readonly tools?: readonly ToolDescriptor[] | undefined;
}

const BUILT_IN_SCHEMAS: AnnotationSchemas = {
  annotation: OsdAnnotationSchema,
  crossField: OsdAnnotationCrossFieldSchema,
};

/** Options of {@link deserializeWithExtensions}, for annotations with a host's own fields, `E`. */
export interface DeserializeExtensionOptions<E extends object> extends DeserializeOptions {
  /**
   * Validates the fields your app adds to its annotations, which
   * {@link deserialize} drops. Any schema that
   * implements {@link https://standardschema.dev | Standard Schema} does, from
   * Valibot, Zod or ArkType say, as long as it validates synchronously.
   *
   * It is given an object holding only the fields of an annotation that are
   * not osdlabel's own, so it declares yours alone, and may not return one of
   * osdlabel's. Of your fields, what it returns is what is kept: a `v.object`
   * keeps the fields it declares and drops the rest, a `v.looseObject` keeps
   * them all, and a `v.strictObject` refuses a document with a field it does
   * not declare. It covers the top level of an annotation only, not
   * `geometry` or `rawAnnotationData`.
   *
   * A field osdlabel owns (`label`, say) never reaches it, so one it requires
   * is reported missing. A later release may come to own more, so prefix your
   * fields, or keep them all under one field of your own.
   *
   * `metadata`, which osdlabel no longer creates but still reads, is the
   * exception. The schema is given it, so a `v.strictObject` must declare it to
   * accept a document that has it, but it is kept even when the schema does not
   * return it, and one that is not an object is refused before the schema runs.
   */
  readonly extensionSchema: ExtensionSchema<E>;
}

/**
 * Default document-wide decode budget, charged as each mask's box cells (image
 * pixels at downsample 1) plus its canonical run count (see
 * {@link DeserializeOptions.maxTotalMaskCells}): thirty-two times the per-mask
 * cap, `32 × MAX_MASK_CELLS`.
 *
 * **No finite default makes `serialize` and `deserialize` symmetric.** `serialize`
 * imposes no budget and a document may hold any number of masks, so for any
 * bound there is a legitimate session that exceeds it. The previous value
 * refused 100 solid 3000x2000 masks — an ordinary dense day's work, 40 KB on
 * disk — which is the wrong side of that trade to be on. This one clears it
 * with room to spare, and the error names the option to raise when something
 * genuinely larger comes along.
 *
 * **This is not an adversarial boundary, and cannot be one.** Decode cost per
 * charged cell varies about fortyfold with a mask's run structure, so any
 * budget generous enough for real documents still buys a crafted one seconds of
 * blocking. The two goals are in direct conflict and this default resolves them
 * toward not breaking real work, because losing a user's annotations is certain
 * while a hostile file is hypothetical.
 *
 * Measured on this default: 130 solid 1024x1024 masks — an ordinary dense
 * session, 50 KB on disk — load in 0.2s, while a deliberately crafted 1.6 MB
 * document of column-striped gigapixel COCO masks is refused after about a
 * minute. Against the hours, or never, that an unbounded document could take,
 * that is the bound doing its job; it is not protection from a determined
 * attacker.
 *
 * **If you load documents you did not produce, set `maxTotalMaskCells`
 * explicitly.** Sized to what your own workflow actually needs, it turns the
 * crafted case from a minute into milliseconds.
 */
export const DEFAULT_MAX_TOTAL_MASK_CELLS = 32 * MAX_MASK_CELLS;

/** Serialize OSD annotation state into a flat array of annotations */
export function serialize(state: AnnotationState<OsdFields>): Annotation<OsdFields>[];
export function serialize(
  state: AnnotationState<OsdFields>,
  options: SerializeOptions,
): ExportedAnnotation[];
export function serialize(
  state: AnnotationState<OsdFields>,
  options?: SerializeOptions,
): Annotation<OsdFields>[] | ExportedAnnotation[] {
  const annotations = getAllAnnotationsFlat(state);
  if (!options) return annotations;

  const codec = options.maskCodec;
  return annotations.map((annotation): ExportedAnnotation => {
    if (annotation.rawAnnotationData.format !== MASK_RAW_FORMAT) return annotation;
    // Re-encoding has to decode first, and that can fail on a mask that reached
    // state through some path other than `deserialize`. Wrapped so a caller
    // catches one error type from this module rather than a decoder's.
    // Both halves wrapped, not just the decode: `encode` is the one that raises
    // domain errors — a box outside its own image, a format's own limits — and
    // leaving it bare let a `RangeError` from a codec escape a documented API.
    let snapshot: MaskRaster;
    let encoded: unknown;
    try {
      snapshot = decodeCanonicalRaster(annotation.rawAnnotationData.data, {
        maxCells: options.maxMaskCells,
      });
      // A codec that has not said it honours `downsample` reads a snapshot's
      // cell box as image pixels, and would export the mask shrunk towards the
      // origin by that factor without a word. Refusing is the safe default.
      if (snapshot.downsample !== 1 && codec.encodesDownsampled !== true) {
        throw new RangeError(
          `codec "${codec.format}" does not declare encodesDownsampled, and this mask is ` +
            `stored at downsample ${snapshot.downsample}`,
        );
      }
      encoded = codec.encode(snapshot);
    } catch (err) {
      throw new SerializationError(
        `Could not re-encode mask ${annotation.id}: ` +
          `${err instanceof Error ? err.message : String(err)}`,
        { cause: err },
      );
    }
    return {
      ...annotation,
      rawAnnotationData: {
        format: codec.format,
        // Codec payloads are opaque to the annotator; the codec owns the shape.
        data: encoded as Record<string, unknown>,
      },
    };
  });
}

/**
 * Validate a document and group it by image, the shape `loadAnnotations`
 * takes. A document is a flat annotation array, as {@link serialize} returns
 * it, or the object {@link serializeDocument} wraps one in.
 *
 * An object is first checked for what it says it is, with
 * `AnnotationDocumentSchema` from `@osdlabel/validation`: its `format`, then
 * that its `version` is one this release reads, then that `annotations` is an
 * array. One that fails is refused before anything in it is looked at, and any
 * other field of it is ignored. From there its `annotations` are read exactly
 * as a bare array is, under the same limits.
 *
 * The array is checked in three steps, the cheap one first:
 *
 * 1. **What each annotation declares is checked against itself**, with
 *    `OsdAnnotationCrossFieldSchema` from `@osdlabel/validation`, before any
 *    mask is decoded. A mask geometry needs a mask payload and a vector
 *    geometry a Fabric one; here every payload whose `format` is not
 *    `'fabric'` counts as a mask payload, canonical (`osdlabel-mask`) or one
 *    a codec converts in step 2. A saved Fabric object must be the Fabric
 *    class that paints its geometry's type (`Rect` for a rectangle, `Circle`
 *    for a circle or a point, `Line`, `Polyline`, `Polygon`), and the
 *    `toolType` must be a tool that draws that type (the tool of the same
 *    name for a rectangle, circle, line or point, `polyline` or
 *    `freeHandPath` for a polyline or a polygon, `segmentationBrush` for a
 *    mask). Constraints count annotations by `toolType`, so an annotation
 *    recorded under another tool would count against that tool's limit.
 *    Fields missing or of the wrong type are left to step 3, but for the
 *    geometry under a mask payload: step 2 replaces it when it decodes the
 *    mask, so what the entry declared is checked here, before that. It must
 *    be a mask geometry, or be omitted, and then counts as one, so the
 *    `toolType` must still be a tool that draws a mask. One that is present
 *    but is no geometry (`null`, a string, `{ type: 'Rectangle' }`, or
 *    `{ downsample: 4 }`, which has no `type`) is refused. An entry whose
 *    `id` is not a string is checked all the same, and named as having none.
 * 2. **Mask payloads are converted.** One written in a downstream format is
 *    converted back to the canonical encoding by `options.maskCodecs`, and
 *    every mask is decoded, within the budgets in {@link DeserializeOptions},
 *    and its `geometry` recomputed from its pixels. A mask whose pixels
 *    cannot be decoded is dropped and listed in
 *    {@link DeserializeResult.skipped}.
 * 3. **Each annotation is checked whole**, with `OsdAnnotationSchema` from
 *    `@osdlabel/validation`: its base fields, `imageId`, `contextId`, its
 *    `rawAnnotationData` — a saved Fabric object, or a canonical mask
 *    payload — and the checks of step 1 again, on what step 2 produced. This
 *    is the final word on what loads.
 *
 * A field these schemas do not know is dropped without an error, at the top
 * level of an annotation, in its `geometry` and in its `rawAnnotationData`
 * (but not in a saved Fabric object, which is kept whole). To keep your own
 * top-level fields, use {@link deserializeWithExtensions}.
 *
 * If any annotation fails step 1 or step 3, nothing is returned: it throws a
 * {@link SerializationError} whose message, `Validation failed: ` and the
 * first problem that step found, is worded the same in both. For a payload of
 * the wrong kind, that is the annotation's id, its geometry type and the
 * payload's `format`; for a mask payload whose geometry is no geometry, its
 * id, the payload's `format`, what the geometry is (only a string `type` is
 * quoted, cut short) and the fix (give it type `"mask"`, or leave geometry
 * out); for a Fabric payload of the wrong class, its id, its geometry type,
 * the class it holds and the class it needs; for a `toolType` that does not
 * draw its geometry, its id, its geometry type, its `toolType` and the tool
 * types that draw it. When a mask payload omits its geometry, that issue
 * names the payload's `format` and says there is no geometry, in place of a
 * geometry type. Since step 1 comes first, its refusal wins over everything
 * step 2 would have done: an annotation it refuses refuses the document even
 * when its own mask would have been skipped, a document over the decode
 * budget is refused for what step 1 found rather than for the budget, and no
 * mask is decoded at all. It also wins over step 3, over the whole document:
 * a disagreement in a later annotation is reported ahead of a missing field
 * in an earlier one.
 *
 * Before any of those steps, `options`' decode bounds are checked, since an
 * invalid one is a fault in the call rather than in the document: `maxMaskCells` or
 * `maxTotalMaskCells` that is not a non-negative number (`NaN`, say) throws
 * whatever the array holds.
 *
 * A vector annotation stores its shape twice, and each field is authoritative
 * for something different:
 *
 * - `rawAnnotationData` is what is painted, and what the user drags.
 * - `geometry` is what is measured, labelled and exported.
 * - Editing the shape recomputes `geometry` from the edited Fabric object.
 *
 * Only their kind is compared here. Whether the payload sits where the
 * geometry says needs Fabric to answer, so it is not checked, and an
 * annotation whose two fields disagree in place loads as saved: it is painted
 * from its payload and measured from its geometry until its first edit.
 * Build annotations with `createAnnotationFromGeometry`, which writes both
 * from one geometry, rather than pairing them by hand. A mask's pixels are
 * authoritative for both, which is why its geometry is recomputed on load.
 *
 * @throws {SerializationError} when `doc` is not a valid document, a mask
 * budget is exceeded, or a decode bound in `options` is invalid.
 */
export function deserialize(
  doc: unknown,
  options?: DeserializeOptions,
): DeserializeResult<OsdFields> {
  return readDocument(doc, options, undefined);
}

/**
 * {@link deserialize} for a document whose annotations carry fields of your
 * own, `E`: the same document, bare array or versioned, under the same checks,
 * but your fields are validated and kept instead of dropped, and are in the
 * result's type.
 *
 * It adds a fourth step, once every annotation has passed the third: each
 * annotation's own fields are checked with
 * {@link DeserializeExtensionOptions.extensionSchema}, and what that returns is
 * added to the annotation. If it refuses any, nothing is returned, and the
 * message names the annotation and the first problem.
 *
 * It is a separate function, and `extensionSchema` is required, so that the
 * type of the result says whether your fields were checked. A wrapper that may
 * or may not have a schema picks the function:
 * `schema ? deserializeWithExtensions(doc, { extensionSchema: schema }) : deserialize(doc)`.
 *
 * @throws {@link SerializationError} as `deserialize` does, when
 * `extensionSchema` is missing or is no Standard Schema (whatever the document
 * holds, since dropping your fields instead would lose them), and when it
 * refuses an annotation's fields or cannot check them.
 */
export function deserializeWithExtensions<E extends object>(
  doc: unknown,
  options: DeserializeExtensionOptions<E>,
): DeserializeResult<OsdFields & E> {
  // The type rules out a missing schema, but a caller without types, or a
  // circular import, can still leave it undefined.
  let schema: ExtensionSchema<E>;
  try {
    schema = requireExtensionSchema(options);
  } catch (err) {
    throw new SerializationError(err instanceof Error ? err.message : String(err), { cause: err });
  }
  // `withHostFields` put `E` on every annotation; nothing here can show it.
  return readDocument(doc, options, schema) as DeserializeResult<OsdFields & E>;
}

/**
 * What {@link deserialize} and {@link deserializeWithExtensions} share. The
 * schema is an argument of its own, so `deserialize` ignores one that a caller
 * without types passes in its options, as it ignores any key it does not know.
 */
function readDocument(
  input: unknown,
  options: DeserializeOptions | undefined,
  extensionSchema: ExtensionSchema<object> | undefined,
): DeserializeResult<OsdFields> {
  let doc = input;
  if (typeof input === 'object' && input !== null && !Array.isArray(input)) {
    try {
      doc = v.parse(AnnotationDocumentSchema, input).annotations;
    } catch (err) {
      throw validationFailed(err);
    }
  }

  const schemas = options?.tools?.length
    ? createAnnotationSchemas(options.tools)
    : BUILT_IN_SCHEMAS;
  const skipped: DeserializeSkip[] = [];
  // Not an array is left to step 3, which says so in the same words.
  let normalized: unknown = doc;
  if (Array.isArray(doc)) {
    // The call's own bounds first: an invalid one is the caller's fault, and a
    // refusal of the document below must not hide it.
    let bounds: DecodeBounds;
    try {
      bounds = decodeBounds(options ?? {});
    } catch (err) {
      throw decodeFailed(err);
    }

    // Step 1. Decoding replaces a mask entry's geometry with one read off its
    // pixels, so what the entry declared has to be checked before that, or the
    // checks below see only the replacement: rectangle geometry over a mask
    // payload, recorded under the brush, would load as a mask. It is also
    // cheap, and a document it refuses then costs no decode at all.
    try {
      v.parse(v.array(schemas.crossField), doc);
    } catch (err) {
      throw validationFailed(err);
    }

    // Step 2 runs on payloads the full schema has not seen yet: it accepts
    // only the formats the annotator itself reads, so a foreign mask has to
    // be converted first, and a canonical one has to be proved decodable
    // before it is admitted. Failures here are malformed input, not crashes.
    try {
      normalized = normalizeMasks(doc, options?.maskCodecs, bounds, skipped);
    } catch (err) {
      throw decodeFailed(err);
    }
  }

  let annotations: Annotation<OsdFields>[];
  try {
    annotations = v.parse(
      v.array(schemas.annotation),
      normalized,
    ) as unknown as Annotation<OsdFields>[];
  } catch (err) {
    throw validationFailed(err);
  }

  // Step 4. Step 3 has passed every entry of `normalized`, so it is an array of
  // objects, one for each annotation and in the same order.
  if (extensionSchema !== undefined) {
    const entries = normalized as readonly object[];
    try {
      annotations = annotations.map((ann, i) => withHostFields(ann, entries[i]!, extensionSchema));
    } catch (err) {
      throw validationFailed(err);
    }
  }

  // Null-prototype maps: `imageId` and `id` are arbitrary strings from an
  // untrusted document, and they are used here as keys. With an ordinary object
  // an `imageId` of `"__proto__"` reads back `Object.prototype` as an existing
  // entry, and the write that follows lands on the prototype — an annotation
  // named `"toString"` then breaks string coercion process-wide, with nothing
  // in the returned value to show for it.
  const byImage = Object.create(null) as Record<
    ImageId,
    Record<AnnotationId, Annotation<OsdFields>>
  >;
  for (const ann of annotations) {
    let forImage = byImage[ann.imageId];
    if (!forImage) {
      forImage = Object.create(null) as Record<AnnotationId, Annotation<OsdFields>>;
      byImage[ann.imageId] = forImage;
    }
    forImage[ann.id] = ann;
  }

  return { byImage, skipped };
}

/** A failure to convert or decode the document's masks, or a bad decode bound. */
function decodeFailed(err: unknown): SerializationError {
  return new SerializationError(
    `Failed to decode mask payload: ${err instanceof Error ? err.message : String(err)}`,
    { cause: err },
  );
}

/** A schema failure in either validation step, worded the same for both. */
function validationFailed(err: unknown): SerializationError {
  return new SerializationError(
    `Validation failed: ${err instanceof Error ? err.message : String(err)}`,
    { cause: err },
  );
}

/** The decode bounds `normalizeMasks` applies, validated and defaulted. */
interface DecodeBounds {
  /** The cells any one mask's box may span. */
  readonly perMask: number;
  /** The cells and runs all masks together may cost. */
  readonly budget: number;
}

/**
 * The decode bounds `options` asks for, with their defaults. Throws a
 * `RangeError` for one that is not a non-negative number.
 *
 * Per-mask caps bound one allocation; they say nothing about a thousand of
 * them. A few kilobytes of COCO can name a thousand at-cap masks, each
 * individually legal, and decoding them in sequence blocks the main thread
 * for minutes. The document-wide budget is what makes import cost
 * proportional to the document rather than to what it claims.
 */
function decodeBounds(options: DeserializeOptions): DecodeBounds {
  // `perMask` is clamped down to the shared ceiling: `MAX_MASK_CELLS` in the
  // validation schema is a module constant, so a mask above it would be
  // rejected a moment later no matter what was asked for here, and rejected
  // as a schema failure that costs the whole document. Clamping keeps the
  // refusal in `normalizeMasks`, where it skips that one mask.
  //
  // `budget` is not clamped — it bounds a whole document, and its own default
  // is several times the per-mask ceiling.
  //
  // Validated, not just defaulted: `NaN` propagates through every comparison
  // as `false`, so an unvalidated bound does not merely misbehave — it
  // removes the bound entirely, on the one path that exists to have one.
  const bound = (value: number | undefined, fallback: number, name: string): number => {
    if (value === undefined) return fallback;
    // `Infinity` is allowed, and means "no budget". The message raised when a
    // budget is exceeded tells the caller to raise it; rejecting the value that
    // most obviously does so would point them at a fix the API declines.
    // `typeof` first: `Number.isNaN` does not coerce, so a string sails past it
    // and past `value < 0` too, and `Math.min('big', cap)` is `NaN` — which
    // fails every later comparison and removes the bound entirely, on the one
    // path that exists to have one. The sibling checks in `brush-config.ts` and
    // the tool use `Number.isFinite`, which rejects strings for free; loosening
    // this one to allow `Infinity` lost that.
    if (typeof value !== 'number' || Number.isNaN(value) || value < 0) {
      throw new RangeError(`${name} must be a non-negative number, got ${String(value)}`);
    }
    return value;
  };
  return {
    perMask: Math.min(bound(options.maxMaskCells, MAX_MASK_CELLS, 'maxMaskCells'), MAX_MASK_CELLS),
    budget: bound(options.maxTotalMaskCells, DEFAULT_MAX_TOTAL_MASK_CELLS, 'maxTotalMaskCells'),
  };
}

/**
 * Decodes every mask in the document and rebuilds it from its own pixels.
 *
 * It runs after the cross-field checks on what each entry declares (step 1 of
 * {@link deserialize}) and before the full schema (step 3). Every format but
 * `'fabric'` counted as a mask payload in step 1, which held such an entry's
 * geometry to a mask geometry or none, and a `toolType` that is a tool type
 * to one that draws a mask. So a mask entry reaching here declared mask
 * geometry or none, and replacing it below hides nothing step 1 has not
 * checked. What it does not decode — a format with no codec to read it — is
 * left for step 3 to refuse.
 *
 * Three things happen here, and they are the same operation:
 *
 * 1. **Foreign formats become canonical.** Validation deliberately accepts only
 *    the two envelopes the annotator reads, so a COCO payload has to be
 *    converted before it gets there — which is why this runs *before* the
 *    full schema rather than after.
 * 2. **Canonical payloads are proved decodable.** The schema bounds a payload's
 *    dimensions and its `counts` length, but cannot tell whether those counts
 *    actually fill that box. Admitting one that does not only defers the throw
 *    to render time, where `ViewerCell` has already cleared its canvas — so a
 *    single malformed mask takes every annotation in the cell down with it.
 *    Failing here instead makes it one rejected import.
 * 3. **Geometry is recomputed from the pixels.** The pixels are the mask; a
 *    bounding box or pixel count that disagrees with them — stale, hand-written,
 *    or from a tool that never had them — would otherwise reach state and show
 *    up as a wrong area or a selection box in the wrong place. Where the
 *    entry declared mask geometry only the numbers change, since that it
 *    declared a mask was settled in step 1; where it declared none, the
 *    geometry is supplied whole.
 *
 * A tint recorded at paint time survives on the canonical path and is lost on
 * the foreign one: export formats carry pixels, not styling.
 */
function normalizeMasks(
  doc: readonly unknown[],
  registry: MaskCodecRegistry | undefined,
  { perMask, budget }: DecodeBounds,
  skipped: DeserializeSkip[],
): unknown[] {
  let spent = 0;

  // The cap handed to each decode is whatever is left of the budget, so a
  // codec aborts before doing the work rather than after. Charging a mask only
  // once it had been decoded would let a document spend several at-cap decodes
  // — tens of seconds — before the budget noticed.
  //
  // Which cap applied also decides how a failure is reported: a mask rejected
  // against `perMask` is one bad annotation, while one rejected against the
  // remaining budget means the *document* asked for too much. The first is
  // survivable and skipped, the second is not.
  const capFor = (): { readonly cap: number; readonly limitedByBudget: boolean } => {
    const left = Math.max(0, budget - spent);
    return { cap: Math.min(perMask, left), limitedByBudget: left < perMask };
  };

  // Billed for area *and* for the runs the payload turns into.
  //
  // Area alone is a poor proxy for work: measured, a solid canonical mask costs
  // 3ms per megapixel and a COCO mask of alternating full columns costs 122 —
  // forty times more for the same charge — because a column-striped mask is one
  // run per pixel once re-encoded row-major. Adding the run count bills that
  // structure instead of pretending every megapixel is alike.
  //
  // The budget is applied to the area before a decode and the runs are billed
  // after it, so a document can overrun it by one payload's run count; the
  // next mask then pays for both. Billing the runs first would need the
  // payload parsed, which is the cost being bounded.
  const charge = (snapshot: MaskRaster, runs: number): MaskRaster => {
    spent += snapshot.cells.width * snapshot.cells.height + runs;
    return snapshot;
  };

  const decoded = doc.map((entry: unknown) => {
    if (typeof entry !== 'object' || entry === null) return entry;
    const raw = (entry as { rawAnnotationData?: unknown }).rawAnnotationData;
    if (typeof raw !== 'object' || raw === null) return entry;

    const format = (raw as { format?: unknown }).format;
    if (typeof format !== 'string' || format === 'fabric') return entry;

    const data = (raw as { data?: unknown }).data;
    const codec = format === MASK_RAW_FORMAT ? undefined : registry?.get(format);
    if (format !== MASK_RAW_FORMAT && !codec?.decode) return entry;

    // Per annotation, so a mask whose pixels are corrupt is dropped alone
    // rather than taking the document with it — the same reasoning that made
    // rendering isolate each annotation. A blown budget is deliberately *not*
    // caught here: that is a property of the document, and quietly loading
    // half of one would be worse than refusing it.
    // A foreign format may have no way to carry a downsample (COCO's runs are
    // image pixels), so the one the annotation's geometry records is handed to
    // its codec: that is how a coarse mask exported to COCO comes back coarse.
    // An unusable value is not passed on; the mask then decodes at full
    // resolution, and its geometry is rebuilt to match.
    const geometry = (entry as { geometry?: unknown }).geometry;
    const declared =
      typeof geometry === 'object' && geometry !== null
        ? (geometry as { downsample?: unknown }).downsample
        : undefined;
    const downsample = isMaskDownsample(declared) ? declared : undefined;
    const decode = (maxCells: number): MaskRaster =>
      codec?.decode !== undefined
        ? codec.decode(data, { maxCells, downsample })
        : decodeCanonicalRaster(data as CanonicalMaskData, { maxCells });

    const id = (entry as { id?: unknown }).id;
    const skip = (message: string): typeof DROPPED => {
      skipped.push({
        id: typeof id === 'string' ? id : null,
        // The codec contract names no error type, so a third-party decoder's
        // failure can be a bare `TypeError` text; say whose it was.
        reason: codec ? `Codec "${format}" could not decode the mask: ${message}` : message,
      });
      return DROPPED;
    };

    // Handed to a codec, a null or scalar payload surfaces as a bare
    // `TypeError` from inside it, so the fault is named here — and before the
    // decode, so a retry under the budget never decodes it either.
    if (typeof data !== 'object' || data === null) {
      return skip(`Mask payload must be an object, got ${data === null ? 'null' : typeof data}`);
    }

    const { cap, limitedByBudget } = capFor();
    let snapshot: MaskRaster;
    try {
      snapshot = decode(cap);
    } catch (err) {
      // Whose fault was that — this annotation's, or the document's?
      //
      // The cap that was applied cannot answer it. Once the budget is partly
      // spent every cap is budget-shrunk, so blaming the budget for any failure
      // under one made the outcome depend on the order the masks happened to be
      // in: the same six annotations loaded five and skipped one, or threw and
      // lost all six. Inspecting the error cannot answer it either — the codec
      // contract does not name an error type, so a third-party codec's own
      // failure would read as a per-mask skip and quietly load half a document.
      //
      // So ask directly: retry once at the per-mask cap. Succeeding means the
      // mask was fine and the *budget* ran out; failing again means the mask
      // itself is too big and only it is lost. The retry costs one bounded
      // decode, on an error path that ends the import either way.
      // And report the retry's error when there was one: the first was judged
      // against a cap the budget had shrunk, so it named the leftover budget as
      // the mask's limit and hid the real fault (runs that do not fill the box,
      // a box off its grid, a payload not constant within its cells).
      let fault: unknown = err;
      if (limitedByBudget) {
        const retry = retryError(decode, perMask);
        if (retry === null) {
          throw new RangeError(
            `Document's masks decode to more than ${budget} cells and runs in total; ` +
              `raise maxTotalMaskCells to allow it`,
            { cause: err },
          );
        }
        fault = retry.error;
      }
      return skip(describeThrown(fault));
    }

    // Past the decode, a fault is this mask's alone: the decode fit its cap,
    // so the budget is not what failed. Inside the decode's handler, a codec
    // raster whose data does not fill its box, or a box off the grid, was
    // retried by decoding alone, which succeeded, and the whole document was
    // refused as over budget.
    try {
      // A canonical payload keeps its own bytes: it has just been proved to
      // decode, and re-encoding would reproduce what is already there at the
      // cost of the most expensive step on this path. Only the geometry needs
      // rebuilding, which is the reason for decoding at all.
      if (!codec) {
        charge(
          snapshot,
          Math.max(
            canonicalRunCount(snapshot),
            payloadRunCount((data as { counts?: unknown }).counts),
          ),
        );
        return { ...entry, geometry: maskGeometryFromSnapshot(snapshot) };
      }
      const fields = maskAnnotationFields(snapshot);
      charge(snapshot, canonicalRunCount(snapshot));
      return { ...entry, ...fields };
    } catch (err) {
      return skip(describeThrown(err));
    }
  });

  return decoded.filter((entry) => entry !== DROPPED);
}

/**
 * Decodes once more at `cap`: `null` when it succeeds, else what it threw,
 * wrapped so that a codec throwing `undefined` stays distinguishable from
 * success.
 */
function retryError(
  decode: (cap: number) => unknown,
  cap: number,
): { readonly error: unknown } | null {
  try {
    decode(cap);
    return null;
  } catch (error) {
    return { error };
  }
}

/**
 * A thrown value as a skip reason, on the first decode and the retry alike. A
 * codec may throw anything: `undefined`, a value `String()` cannot convert
 * (`Object.create(null)`), an `Error` whose `message` is not a string or whose
 * getter throws, or a revoked `Proxy`, on which even `instanceof` throws. Each
 * must skip the mask rather than refuse the whole document.
 */
function describeThrown(thrown: unknown): string {
  try {
    if (thrown instanceof Error) {
      const message: unknown = thrown.message;
      return typeof message === 'string' ? message : 'the codec threw an Error with no message';
    }
    if (thrown === undefined) return 'the codec threw undefined';
    return String(thrown);
  } catch {
    return 'the codec threw a value with no string form';
  }
}

/**
 * The runs a canonical payload's bytes hold, whatever spans they decode to: a
 * varint ends at each byte without its high bit. Zero-length and touching
 * runs add decode work but no spans, so billing the spans alone let a payload
 * padded with millions of them pass as cheap (#149). Zero for counts that are
 * not base64, which the decode has already refused.
 */
function payloadRunCount(counts: unknown): number {
  if (typeof counts !== 'string') return 0;
  let binary: string;
  try {
    binary = atob(counts);
  } catch {
    return 0;
  }
  let runs = 0;
  for (let i = 0; i < binary.length; i++) if ((binary.charCodeAt(i) & 0x80) === 0) runs++;
  return runs;
}

/**
 * The runs a mask's canonical payload holds: a background and a foreground run
 * for each foreground run, touching spans merged as the row-major encoding
 * merges them, plus the trailing background when there is one. What the budget
 * bills, rather than the length of a base64 string of them, which is 1⅓ to 7
 * characters a run.
 */
function canonicalRunCount(input: MaskRasterInput): number {
  // A codec may hand back a plain snapshot, as `maskAnnotationFields` accepts.
  const raster = asMaskRaster(input);
  const { x, y, width, height } = raster.cells;
  let runs = 0;
  let end = -1;
  raster.forEachSpan((cy, x0, x1) => {
    const start = (cy - y) * width + (x0 - x);
    if (start !== end) runs += 2;
    end = (cy - y) * width + (x1 - x);
  });
  return runs + (end >= 0 && end < width * height ? 1 : 0);
}

/**
 * Marks an entry dropped by {@link normalizeMasks}.
 *
 * Deliberately not `null`: a document may legitimately *contain* `null`, and
 * filtering on it swallowed that instead of letting validation reject it.
 */
const DROPPED = Symbol('dropped');
