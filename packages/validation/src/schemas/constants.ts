/**
 * Bounds constants for validation schemas.
 */

export const MAX_COORDINATE = 1_000_000;
export const MAX_DIMENSION = 1_000_000;
export const MAX_SCALE = 1_000;
export const MAX_ANGLE = 360;
export const MAX_STROKE_WIDTH = 10_000;
export const MAX_STRING_LENGTH = 256;
export const MAX_POINTS_COUNT = 10_000;
export const MAX_STROKE_DASH_ARRAY_LENGTH = 20;
/**
 * Upper bound on every image-space quantity a mask records: the image's own
 * sides, the mask box's sides, and the box's placement.
 *
 * One bound for all four, deliberately. Anything tighter on the mask's own box
 * or origin rejects masks the annotator can produce: a 9x9 dab in the corner
 * of a 1200000x900000 slide, or a 1047993x3 box spanning two far-apart dabs —
 * both well inside {@link MAX_MASK_CELLS}. Such a mask is written happily by
 * `serialize` and then refused by `deserialize`, and refused as a *schema*
 * failure, which throws and takes every other annotation in the document with
 * it rather than landing in `skipped`. Deep-zoom images are the case this
 * feature exists for.
 *
 * The real limit on a mask is its area — {@link MAX_MASK_CELLS}, checked as a
 * product — not any single side.
 *
 * 2^26 a side puts the largest expressible image at 2^52 pixels, inside the
 * range where a pixel index is still an exact integer — which is what the COCO
 * decoder needs to walk it. Real whole-slide images are ~200000 a side.
 *
 * `@osdlabel/mask` applies the same bound at encode as `MAX_IMAGE_SIDE`, so
 * `serialize` cannot write an image this schema refuses; `osdlabel` asserts at
 * compile time that the two agree.
 */
export const MAX_IMAGE_DIMENSION = 67_108_864 as const; // 2 ** 26
/**
 * Upper bound on a mask's box in cells (`ceil(width / d) * ceil(height / d)`,
 * which is `width * height` at downsample 1), mirroring
 * `MAX_MASK_CELLS` in `@osdlabel/mask` (`osdlabel` asserts at compile time
 * that they agree).
 *
 * Bounding the sides individually is not enough: two values well inside
 * {@link MAX_IMAGE_DIMENSION} still multiply into an allocation large enough
 * to exhaust memory, so the product is what has to be checked. It is also the
 * only bound a mask's box needs — see {@link MAX_IMAGE_DIMENSION}.
 */
export const MAX_MASK_CELLS = 67_108_864 as const; // 64 * 1024 * 1024
/**
 * Coarsest mask grid: image pixels per cell side, mirroring
 * `MAX_MASK_DOWNSAMPLE` in `@osdlabel/mask` (`osdlabel` asserts at compile
 * time that they agree).
 */
export const MAX_MASK_DOWNSAMPLE = 65_536 as const; // 2 ** 16
/**
 * Upper bound on an encoded mask payload, **derived** from
 * {@link MAX_MASK_CELLS} rather than chosen.
 *
 * A hand-picked value silently made `serialize` able to emit what `deserialize`
 * would refuse: the worst case is a mask whose every pixel alternates, giving
 * one single-byte run per pixel, which base64 expands by 4/3. A 3000x2100 mask
 * — a fifth of the pixel cap — already encodes to 8.4M characters. Tying the
 * two constants together means any mask inside the pixel cap round-trips, and
 * the string check stays a cheap early filter for payloads far outside it.
 */
export const MAX_MASK_COUNTS_LENGTH = Math.ceil((MAX_MASK_CELLS * 4) / 3) + 4;

/**
 * The `format` of a versioned annotation document, the object `osdlabel`'s
 * `serializeDocument` writes. It names the kind of document and never changes
 * with the layout: {@link ANNOTATION_DOCUMENT_VERSION} is what does.
 */
export const ANNOTATION_DOCUMENT_FORMAT = 'osdlabel-annotations' as const;
/**
 * The document `version` this release writes. Not the newest it reads, which
 * is kept apart so that a release can read a version before any writes it.
 *
 * A positive integer, raised when a document changes in a way an older reader
 * would misread, or must not lose. Such a reader ignores a field of the
 * envelope it does not know, and so drops it when it loads a document and
 * saves it again: a field that has to survive that needs a new version, which
 * an older reader refuses.
 */
export const ANNOTATION_DOCUMENT_VERSION = 1 as const;
/**
 * The newest document `version` this release reads: it reads every one from 1
 * up to this. At least {@link ANNOTATION_DOCUMENT_VERSION}. Not exported from
 * the package, since a host learns it from `deserialize`'s refusal.
 */
export const MAX_READABLE_DOCUMENT_VERSION: number = 1;
