import { describe, it, expect } from 'vitest';
import {
  BoundedDenseMaskBuffer,
  createMaskCodecRegistry,
  cocoRleCodec,
  cocoRleUncompressedCodec,
  denseRaster,
  encodeCanonical,
} from '@osdlabel/mask';
import { MAX_MASK_COUNTS_LENGTH, MAX_MASK_CELLS } from '@osdlabel/validation';
import { deserialize, serialize, SerializationError } from '../../src/serialization-configured.js';
import { createMaskAnnotation } from '../../src/create-mask-annotation.js';

/**
 * `deserialize` is the boundary an untrusted document crosses: annotation JSON
 * routinely comes from another tool, another user, or a file on disk. These
 * cover the shapes that previously got through, and the blast radius when one
 * annotation in a document is bad.
 */

/** Base64 of raw bytes, without Node's `Buffer` (the test tree is browser-typed). */
function toBase64(bytes: readonly number[]): string {
  return btoa(String.fromCharCode(...bytes));
}

/** Minimal unsigned LEB128, matching the canonical codec's own encoding. */
function encodeLeb(value: number): number[] {
  const out: number[] = [];
  let remaining = value;
  do {
    const byte = remaining % 0x80;
    remaining = Math.floor(remaining / 0x80);
    out.push(remaining !== 0 ? byte | 0x80 : byte);
  } while (remaining !== 0);
  return out;
}

/** A canonical payload for a solid `side`x`side` mask at the origin. */
function solidMask(side: number, imageSide = 4096): Record<string, unknown> {
  return {
    x: 0,
    y: 0,
    width: side,
    height: side,
    imageWidth: imageSide,
    imageHeight: imageSide,
    counts: toBase64([0, ...encodeLeb(side * side)]),
  };
}

function vectorAnnotation(imageId: string, id: string) {
  return {
    id,
    imageId,
    contextId: 'ctx',
    toolType: 'rectangle',
    geometry: { type: 'rectangle', origin: { x: 0, y: 0 }, width: 1, height: 1, rotation: 0 },
    rawAnnotationData: {
      format: 'fabric',
      fabricVersion: '7.1.0',
      data: { id, type: 'rect', left: 0, top: 0, width: 1, height: 1 },
    },
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };
}

function maskAnnotation(data: Record<string, unknown>, format = 'osdlabel-mask') {
  return {
    id: 'mask-1',
    imageId: 'img-1',
    contextId: 'ctx',
    toolType: 'segmentationBrush',
    geometry: { type: 'mask', origin: { x: 0, y: 0 }, width: 2, height: 2, pixelCount: 4 },
    rawAnnotationData: { format, data },
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };
}

describe('deserialize: prototype safety', () => {
  it('does not let a crafted imageId or id reach Object.prototype', () => {
    deserialize([
      vectorAnnotation('__proto__', 'polluted'),
      vectorAnnotation('__proto__', 'toString'),
    ]);

    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    // A clobbered Object.prototype.toString breaks string coercion everywhere.
    expect(() => String({})).not.toThrow();
    expect(String({})).toBe('[object Object]');
  });

  it('groups by branded ids without inheriting prototype keys', () => {
    const { byImage } = deserialize([vectorAnnotation('img-1', 'ann-1')]);
    expect(Object.keys(byImage)).toEqual(['img-1']);
    expect('toString' in byImage).toBe(false);
  });
});

describe('deserialize: bounding the work a document can demand', () => {
  it('refuses a COCO payload whose declared image would take hours to scan', () => {
    const registry = createMaskCodecRegistry(cocoRleUncompressedCodec);
    const doc = [
      maskAnnotation({ size: [1_000_000, 1_000_000], counts: [0, 1e12] }, 'coco-rle-uncompressed'),
    ];

    // The capacity guard used to run *after* a scan of every foreground pixel,
    // so this payload took an estimated hours. Asserting on the clock would
    // flake on a loaded runner; the outcome is enough, because reaching the
    // guard at all means the scan was skipped — the old code could only reach
    // it by first doing the work.
    const { skipped, byImage } = deserialize(doc, { maskCodecs: registry });
    expect(skipped).toHaveLength(1);
    expect(skipped[0]!.reason).toMatch(/more than its limit of 67108864/);
    expect(Object.keys(byImage)).toHaveLength(0);
  });

  it('still decodes a small mask on a gigapixel canvas', () => {
    const registry = createMaskCodecRegistry(cocoRleUncompressedCodec);
    const w = 100_000;
    const h = 100_000;
    const lead = 50_000 * h + 500;
    const counts = [lead, 4, h - 4, 4, w * h - lead - 4 - (h - 4) - 4];
    const doc = [maskAnnotation({ size: [h, w], counts }, 'coco-rle-uncompressed')];

    const { byImage } = deserialize(doc, { maskCodecs: registry });
    const ann = byImage['img-1' as never]!['mask-1' as never]!;
    expect(ann.geometry).toMatchObject({ width: 2, height: 4, pixelCount: 8 });
  });

  it('bounds the whole document, not just each mask in it', () => {
    const registry = createMaskCodecRegistry(cocoRleUncompressedCodec);
    // Each mask is 100x100; individually trivial, and any one alone fits the
    // budget. Twenty do not. Without a document-wide budget a per-mask cap
    // bounds nothing, because a document may hold any number of masks.
    const doc = Array.from({ length: 20 }, (_, i) => ({
      ...maskAnnotation({ size: [100, 100], counts: [0, 10_000] }, 'coco-rle-uncompressed'),
      id: `mask-${i}`,
    }));

    expect(() => deserialize(doc, { maskCodecs: registry, maxTotalMaskCells: 50_000 })).toThrow(
      SerializationError,
    );
    // The same masks load when the budget covers them — the bound is on the
    // document's total, not on any one of them.
    expect(() =>
      deserialize(doc, { maskCodecs: registry, maxTotalMaskCells: 10_000_000 }),
    ).not.toThrow();
  });

  it('does not reject a zero-cost mask when the budget is exactly spent', () => {
    const registry = createMaskCodecRegistry(cocoRleUncompressedCodec);
    // An empty mask costs nothing, so whether it loads must not depend on how
    // much of the budget the masks before it happened to use.
    const empty = {
      ...maskAnnotation({ size: [10, 10], counts: [100] }, 'coco-rle-uncompressed'),
      id: 'empty',
    };
    const { skipped } = deserialize([empty, empty], {
      maskCodecs: registry,
      maxTotalMaskCells: 0,
    });
    expect(skipped).toEqual([]);
  });

  it('loads a realistic dense-annotation document', () => {
    // 130 solid 1024x1024 masks: about 50 KB on disk, and exactly the
    // document a too-tight default budget rejected outright. Losing real work
    // is the worse failure, so the default errs generous.
    const doc = Array.from({ length: 130 }, (_, i) => ({
      ...maskAnnotation(solidMask(1024)),
      id: `mask-${i}`,
    }));

    const { byImage, skipped } = deserialize(doc);
    expect(skipped).toEqual([]);
    expect(Object.keys(byImage['img-1' as never]!)).toHaveLength(130);
  });

  it('treats Infinity as "no document budget"', () => {
    // The error raised when the budget is exceeded tells the caller to raise
    // it, so the value that most obviously does must be accepted — rejecting
    // it pointed at a fix the API declined.
    const doc = Array.from({ length: 12 }, (_, i) => ({
      ...maskAnnotation(solidMask(256)),
      id: `mask-${i}`,
    }));

    expect(() => deserialize(doc, { maxTotalMaskCells: 100_000 })).toThrow(SerializationError);
    expect(deserialize(doc, { maxTotalMaskCells: Number.POSITIVE_INFINITY }).skipped).toEqual([]);
  });

  it('still rejects a bound that is not a number at all', () => {
    const doc = [maskAnnotation(solidMask(64))];
    expect(() => deserialize(doc, { maxTotalMaskCells: Number.NaN })).toThrow(SerializationError);
    expect(() => deserialize(doc, { maxMaskCells: Number.NaN })).toThrow(SerializationError);
    expect(() => deserialize(doc, { maxTotalMaskCells: -1 })).toThrow(SerializationError);
  });

  it('lets a host tighten the per-mask cap for an untrusted document', () => {
    const registry = createMaskCodecRegistry(cocoRleUncompressedCodec);
    const doc = [
      // 10,000 cells: well inside the default cap, ten times the host's 1,000.
      // (Was 4000², 16 M cells, decoded in full by the second call.)
      maskAnnotation({ size: [100, 100], counts: [0, 10_000] }, 'coco-rle-uncompressed'),
    ];

    expect(deserialize(doc, { maskCodecs: registry, maxMaskCells: 1000 }).skipped).toHaveLength(1);
    expect(deserialize(doc, { maskCodecs: registry }).skipped).toEqual([]);
  });
});

describe('deserialize: a bad mask does not take the document with it', () => {
  it('drops a canonical payload that cannot be decoded, rather than admitting it', () => {
    // Empty counts against a 2x2 box: the runs cannot fill it. Admitting this
    // deferred the throw to render time, where the cell had already cleared.
    const shortRuns = deserialize([
      maskAnnotation({
        x: 0,
        y: 0,
        width: 2,
        height: 2,
        imageWidth: 8,
        imageHeight: 8,
        counts: '',
      }),
    ]);
    expect(shortRuns.skipped).toHaveLength(1);
    expect(shortRuns.skipped[0]!.id).toBe('mask-1');
    expect(shortRuns.skipped[0]!.reason).toMatch(/sum to 0/);
    expect(Object.keys(shortRuns.byImage)).toHaveLength(0);

    const badBase64 = deserialize([
      maskAnnotation({
        x: 0,
        y: 0,
        width: 2,
        height: 2,
        imageWidth: 8,
        imageHeight: 8,
        counts: '!!!!',
      }),
    ]);
    expect(badBase64.skipped).toHaveLength(1);
    expect(badBase64.skipped[0]!.reason).toMatch(/base64/);
  });

  it('loses only the corrupt mask, not the forty annotations around it', () => {
    const doc: unknown[] = Array.from({ length: 40 }, (_, i) =>
      vectorAnnotation('img-1', `rect-${i}`),
    );
    doc.push(
      maskAnnotation({
        x: 0,
        y: 0,
        width: 2,
        height: 2,
        imageWidth: 8,
        imageHeight: 8,
        counts: '',
      }),
    );

    const { byImage, skipped } = deserialize(doc);
    expect(Object.keys(byImage['img-1' as never]!)).toHaveLength(40);
    expect(skipped).toHaveLength(1);
    expect(skipped[0]!.id).toBe('mask-1');
  });

  it('reports nothing skipped for a clean document', () => {
    expect(deserialize([vectorAnnotation('img-1', 'ann-1')]).skipped).toEqual([]);
  });

  it('drops a COCO payload with a fractional image size', () => {
    const registry = createMaskCodecRegistry(cocoRleUncompressedCodec);
    const { skipped } = deserialize(
      [maskAnnotation({ size: [2.5, 2], counts: [0, 5] }, 'coco-rle-uncompressed')],
      { maskCodecs: registry },
    );
    expect(skipped).toHaveLength(1);
    expect(skipped[0]!.reason).toMatch(/integers/);
  });

  it('names the codec when a foreign payload cannot be decoded', () => {
    // The codec contract names no error type, so a payload missing `size`
    // surfaces as a bare TypeError from inside the codec.
    const registry = createMaskCodecRegistry(cocoRleUncompressedCodec);
    const { skipped } = deserialize([maskAnnotation({ counts: [0, 4] }, 'coco-rle-uncompressed')], {
      maskCodecs: registry,
    });
    expect(skipped).toHaveLength(1);
    expect(skipped[0]!.reason).toMatch(
      /^Codec "coco-rle-uncompressed" could not decode the mask: /,
    );
  });

  it('refuses a mask geometry paired with a Fabric payload', () => {
    // Each half validates alone. Letting the pair through would defer the
    // failure to rendering, one annotation at a time, as if the pixels were
    // corrupt rather than the document malformed.
    const doc = [
      {
        ...vectorAnnotation('img-1', 'odd'),
        geometry: { type: 'mask', origin: { x: 0, y: 0 }, width: 2, height: 2, pixelCount: 4 },
      },
    ];
    expect(() => deserialize(doc)).toThrow(SerializationError);
  });
});

describe('deserialize: attributing a failure to the right cause', () => {
  const oversized = (side: number, id: string) => ({
    ...maskAnnotation({ size: [side, side], counts: [0, side * side] }, 'coco-rle-uncompressed'),
    id,
  });

  it("names a mask's own fault, not the budget-shrunk cap it first failed under", () => {
    // 2000 x 2000 = 4 M cells, past the 1 M budget, and runs that do not fill
    // the box. The first decode fails at the budget's cap; the retry at the
    // mask's own cap finds the real fault, and that is what is reported.
    const broken = { ...solidMask(2000), counts: toBase64([0, ...encodeLeb(2000 * 2000 - 1)]) };
    const { skipped } = deserialize([maskAnnotation(broken)], { maxTotalMaskCells: 1_000_000 });
    expect(skipped).toHaveLength(1);
    expect(skipped[0]!.reason).toMatch(/Run lengths sum to/);
    expect(skipped[0]!.reason).not.toMatch(/limit of 1000000/);
  });

  it('gives the same answer whatever order the masks are in', () => {
    const registry = createMaskCodecRegistry(cocoRleUncompressedCodec);
    // Five masks inside the per-mask cap, plus one far outside it. Deciding
    // "whose fault" from the cap that happened to apply made this depend on
    // position: the same six either loaded five, or threw and lost all six.
    //
    // Sized so the five spend most of the budget: each is 17² = 289 cells plus
    // its 2 runs, 1,455 of the 1,600 together, so the hostile mask placed last
    // is decoded under a budget-shrunk cap of 145 rather than the per-mask 400
    // — the case whose attribution this guards. (Scaled down 10,000-fold from
    // 1732² masks under 4 M / 16 M caps, which decoded 30 M cells and timed out
    // at 5 s on a loaded CI runner; the proportions are the same.)
    const small = [0, 1, 2, 3, 4].map((i) => oversized(17, `s${i}`));
    const hostile = oversized(300, 'hostile');
    const opts = {
      maskCodecs: registry,
      maxMaskCells: 400,
      maxTotalMaskCells: 1_600,
    };

    for (const doc of [
      [hostile, ...small],
      [...small, hostile],
    ]) {
      const { byImage, skipped } = deserialize(doc, opts);
      expect(Object.keys(byImage['img-1' as never]!)).toHaveLength(5);
      expect(skipped.map((entry) => entry.id)).toEqual(['hostile']);
    }
  });

  it('still throws when the budget is what ran out', () => {
    const registry = createMaskCodecRegistry(cocoRleUncompressedCodec);
    // Four masks each inside the per-mask cap (289 cells against 400) whose
    // total (1,164 with their runs) is past the 600 budget: the budget, not any
    // one mask, is what failed. (Scaled down from 1732² masks under 4 M / 6 M.)
    const doc = [0, 1, 2, 3].map((i) => oversized(17, `s${i}`));
    expect(() =>
      deserialize(doc, {
        maskCodecs: registry,
        maxMaskCells: 400,
        maxTotalMaskCells: 600,
      }),
    ).toThrow(SerializationError);
  });

  it('does not mistake a third-party codec failure for a per-mask one', () => {
    // The codec contract names no error type, so attribution cannot be read off
    // the error — a foreign codec's own failure used to look like a skip and
    // quietly load half a document.
    const custom = {
      format: 'custom',
      encode: () => ({}),
      decode: (payload: { readonly side: number }, options?: { readonly maxCells?: number }) => {
        const px = payload.side * payload.side;
        if (options?.maxCells !== undefined && px > options.maxCells) {
          throw new RangeError(`custom codec refuses ${px}`);
        }
        return {
          cells: { x: 0, y: 0, width: payload.side, height: payload.side },
          data: new Uint8Array(px).fill(1),
          imageWidth: 4096,
          imageHeight: 4096,
          downsample: 1,
        };
      },
    };
    const registry = createMaskCodecRegistry(custom as never);
    const doc = [0, 1, 2, 3].map((i) => ({
      ...maskAnnotation({ side: 95 }, 'custom'),
      id: `v${i}`,
    }));

    expect(() =>
      deserialize(doc, { maskCodecs: registry, maxMaskCells: 10_000, maxTotalMaskCells: 20_000 }),
    ).toThrow(SerializationError);
  });
});

describe('deserialize: the bounds themselves are validated', () => {
  it('rejects a non-finite bound instead of silently removing the bound', () => {
    // `NaN` makes every comparison false, so an unvalidated bound does not
    // misbehave — it disables the only thing bounding this path.
    const doc = [maskAnnotation(solidMask(1024))];
    expect(() => deserialize(doc, { maxTotalMaskCells: Number.NaN })).toThrow(SerializationError);
    expect(() => deserialize(doc, { maxMaskCells: Number.NaN })).toThrow(SerializationError);
    expect(() => deserialize(doc, { maxMaskCells: -1 })).toThrow(SerializationError);
  });
});

describe('deserialize: entries that are not annotations', () => {
  it('lets validation reject a null entry rather than dropping it', () => {
    // `null` is also how the mask pass marks a dropped entry; filtering on it
    // swallowed a document's own nulls, and not even into `skipped`.
    expect(() => deserialize([null])).toThrow(SerializationError);
    expect(() => deserialize([null, vectorAnnotation('img-1', 'a')])).toThrow(SerializationError);
    expect(() => deserialize([undefined])).toThrow(SerializationError);
  });
});

describe('deserialize: geometry is rebuilt from pixels', () => {
  it('recomputes mask geometry for canonical payloads, not just foreign ones', () => {
    // Geometry claims a mask far from the origin; the pixels say otherwise.
    const doc = [
      {
        ...maskAnnotation({
          x: 3,
          y: 5,
          width: 2,
          height: 1,
          imageWidth: 16,
          imageHeight: 16,
          counts: toBase64([0, 2]),
        }),
        geometry: { type: 'mask', origin: { x: 900, y: 900 }, width: 1, height: 1, pixelCount: 1 },
      },
    ];

    const { byImage } = deserialize(doc);
    const ann = byImage['img-1' as never]!['mask-1' as never]!;
    expect(ann.geometry).toMatchObject({
      origin: { x: 3, y: 5 },
      width: 2,
      height: 1,
      pixelCount: 2,
    });
  });
});

describe('the pixel cap and the counts cap agree', () => {
  it('accepts a document holding the longest encoding a real mask can produce', () => {
    // The two constants live in different packages, tied only by a formula.
    // This checks the property they exist for — serialize must never emit a
    // mask its own deserialize refuses — by painting the worst case (every
    // pixel alternating, one single-byte run each) and encoding it for real.
    const width = 600;
    const height = 450;
    const buffer = new BoundedDenseMaskBuffer({ imageWidth: width, imageHeight: height });
    for (let y = 0; y < height; y++) {
      for (let x = y % 2; x < width; x += 2) buffer.set(x, y, 1);
    }
    const encoded = encodeCanonical(buffer.snapshot());
    expect(encoded.counts.length).toBeGreaterThan(width * height);

    // Painting the full 64-megapixel cap here would allocate gigabytes, so the
    // ratio is measured on this mask and extrapolated. Without this the test
    // exercised under 2% of the range: `MAX_MASK_COUNTS_LENGTH` could be cut
    // to a quarter of its value — the exact regression its derivation exists
    // to prevent — and a mask this size still fitted comfortably. (600x450
    // rather than the 1200x900 it once was: the ratio is the same, and painting
    // pixel by pixel was most of this file's runtime.)
    // Measured, so 4/3 is shown to be the real worst case and not an
    // over-estimate: one single-byte run per pixel, base64'd. It lands a hair
    // under because runs merge across row boundaries where the alternation
    // lines up.
    const charsPerPixel = encoded.counts.length / (width * height);
    expect(charsPerPixel).toBeGreaterThan(0.99 * (4 / 3));
    expect(charsPerPixel).toBeLessThanOrEqual(4 / 3);
    // ...and the cap covers that ratio across the *whole* pixel range, which
    // is the property the two constants exist to hold together.
    expect(MAX_MASK_COUNTS_LENGTH).toBeGreaterThanOrEqual(Math.ceil((MAX_MASK_CELLS * 4) / 3));

    const doc = [
      {
        ...maskAnnotation(encoded as unknown as Record<string, unknown>),
        geometry: {
          type: 'mask',
          origin: { x: encoded.x, y: encoded.y },
          width: encoded.width,
          height: encoded.height,
          pixelCount: 1,
        },
      },
    ];
    expect(deserialize(doc).skipped).toEqual([]);
  });
});

describe('a mask on a deep-zoom slide survives its own serialization', () => {
  /** State holding the given annotations, as the annotator would. */
  const stateOf = (annotations: readonly { id: string }[]) =>
    ({
      byImage: { 'img-1': Object.fromEntries(annotations.map((a) => [a.id, a])) },
      changeCounter: 1,
    }) as never;

  it('round-trips a dab painted in the far corner of a 1200000x900000 image', () => {
    // The bug this pins: the schema bounded the mask's *placement* at 1e6
    // while the image bound was 2^26, so `serialize` wrote a mask that
    // `deserialize` refused — as a schema failure, which throws and loses
    // every other annotation in the document rather than skipping this one.
    //
    // Asserted through serialize/deserialize rather than `v.parse`, because
    // the schema-level test for the image bound passed throughout: it widened
    // `imageWidth` but left the mask at the origin.
    const W = 1_200_000;
    const H = 900_000;
    const far = new BoundedDenseMaskBuffer({ imageWidth: W, imageHeight: H });
    for (let y = H - 14; y < H - 6; y++) for (let x = W - 14; x < W - 6; x++) far.set(x, y, 1);

    const corner = createMaskAnnotation(far.snapshot(), {
      imageId: 'img-1' as never,
      contextId: 'ctx' as never,
      id: 'corner' as never,
    });

    const near = new BoundedDenseMaskBuffer({ imageWidth: W, imageHeight: H });
    near.set(500, 500, 1);
    const middle = createMaskAnnotation(near.snapshot(), {
      imageId: 'img-1' as never,
      contextId: 'ctx' as never,
      id: 'middle' as never,
    });

    const doc = JSON.parse(JSON.stringify(serialize(stateOf([corner, middle]))));
    const { byImage, skipped } = deserialize(doc);

    expect(skipped).toEqual([]);
    const loaded = byImage['img-1' as never]!;
    expect(Object.keys(loaded)).toHaveLength(2);
    expect(loaded['corner' as never]!.geometry).toMatchObject({
      origin: { x: W - 14, y: H - 14 },
      width: 8,
      height: 8,
      pixelCount: 64,
    });
  });

  it('round-trips a long thin mask spanning most of a slide', () => {
    // Two dabs a million pixels apart on one row: the box is 1047993 wide but
    // holds 3.1M pixels, 5% of the cap. Nothing warns the user, so a per-side
    // bound below the image bound makes the document silently unloadable.
    const W = 1_200_000;
    const H = 900_000;
    const buffer = new BoundedDenseMaskBuffer({ imageWidth: W, imageHeight: H });
    for (let x = 10; x < 13; x++) for (let y = 5; y < 8; y++) buffer.set(x, y, 1);
    for (let x = 1_048_000; x < 1_048_003; x++) for (let y = 5; y < 8; y++) buffer.set(x, y, 1);

    const wide = createMaskAnnotation(buffer.snapshot(), {
      imageId: 'img-1' as never,
      contextId: 'ctx' as never,
      id: 'wide' as never,
    });
    expect(wide.geometry).toMatchObject({ width: 1_047_993, height: 3, pixelCount: 18 });

    const doc = JSON.parse(JSON.stringify(serialize(stateOf([wide]))));
    const { byImage, skipped } = deserialize(doc);

    expect(skipped).toEqual([]);
    expect(byImage['img-1' as never]!['wide' as never]!.geometry).toEqual(wide.geometry);
  });
});

describe('serialize: a codec failure stays inside this module', () => {
  it("wraps a codec's encode error rather than leaking it", () => {
    // `encode` is wrapped as well as `decode`, and the two fail for different
    // reasons. Both built-in codecs now refuse an out-of-image box at *encode*
    // time — which `decodeCanonical` also refuses, so that box can no longer
    // reach `encode` at all. What can is a third-party codec: `MaskCodec` is a
    // published extension point, and a format with its own limits (a size cap,
    // an unsupported geometry) raises from `encode` on a mask that is
    // perfectly valid canonically. Leaving that half bare let the foreign error
    // escape a documented API.
    const buffer = new BoundedDenseMaskBuffer({ imageWidth: 16, imageHeight: 16 });
    buffer.set(2, 2, 1);
    const annotation = createMaskAnnotation(buffer.snapshot(), {
      imageId: 'img-1' as never,
      contextId: 'ctx' as never,
    });
    const state = {
      byImage: { 'img-1': { [annotation.id]: annotation } },
      changeCounter: 1,
    } as never;

    const pickyCodec = {
      format: 'picky',
      encode: (): never => {
        throw new RangeError('this format cannot express single-pixel masks');
      },
    };

    // Canonically the mask is fine — the decode half succeeds...
    expect(() => serialize(state)).not.toThrow();
    // ...so only the encode half can be what fails here.
    let thrown: unknown;
    try {
      serialize(state, { maskCodec: pickyCodec });
    } catch (err) {
      thrown = err;
    }
    expect(thrown).toBeInstanceOf(SerializationError);
    expect((thrown as Error).message).toMatch(/Could not re-encode mask/);
    expect((thrown as Error).message).toMatch(/cannot express single-pixel masks/);
  });

  it('wraps a decode error on a payload that reached state some other way', () => {
    // The other half. State is taken at face value — it is not the import
    // boundary — so a payload assembled by a host, or carried over from an
    // older document, can be undecodable.
    const annotation = {
      id: 'ann-1',
      geometry: { type: 'mask', origin: { x: 0, y: 0 }, width: 4, height: 4, pixelCount: 1 },
      toolType: 'segmentationBrush',
      imageId: 'img-1',
      contextId: 'ctx',
      rawAnnotationData: {
        format: 'osdlabel-mask',
        // Runs that sum to less than the box they claim to fill.
        data: { x: 0, y: 0, width: 4, height: 4, imageWidth: 16, imageHeight: 16, counts: 'AQE=' },
      },
      createdAt: '2024-01-01T00:00:00.000Z',
      updatedAt: '2024-01-01T00:00:00.000Z',
    };
    const state = {
      byImage: { 'img-1': { 'ann-1': annotation } },
      changeCounter: 1,
    } as never;

    expect(() => serialize(state, { maskCodec: cocoRleCodec })).toThrow(SerializationError);
  });
});

describe('deserialize: the decode bounds reject non-numbers', () => {
  it('refuses a string bound rather than silently having no bound', () => {
    // `Number.isNaN` does not coerce, so a string passed the check, and
    // `Math.min('big', cap)` is NaN — which fails every later comparison and
    // removes the cap entirely. A JS host, or one reading limits from config,
    // reaches this; a TypeScript one does not.
    const doc = [maskAnnotation(solidMask(64))];
    for (const bad of ['big', null, {}, []] as unknown[]) {
      expect(() => deserialize(doc, { maxMaskCells: bad as number })).toThrow(SerializationError);
      expect(() => deserialize(doc, { maxTotalMaskCells: bad as number })).toThrow(
        SerializationError,
      );
    }
  });
});

describe('the library can read back what it writes', () => {
  it('round-trips a dense annotation session through the defaults', () => {
    // `serialize` imposes no budget and a document may hold any number of
    // masks, so no finite default makes the two perfectly symmetric — but the
    // default must not refuse an ordinary day's work. 100 solid 3000x2000
    // masks is 40 KB on disk and was refused outright.
    const doc = Array.from({ length: 100 }, (_, i) => ({
      ...maskAnnotation(solidMask(2449, 4000)),
      id: `mask-${i}`,
    }));

    const { byImage, skipped } = deserialize(doc);
    expect(skipped).toEqual([]);
    expect(Object.keys(byImage['img-1' as never]!)).toHaveLength(100);
    // Decoding those masks is a gigapixel of work: under two seconds alone,
    // but past the default five when the whole workspace's suites share the
    // cores, which is how CI runs it.
  }, 30_000);

  it('round-trips a mask painted on a deep-zoom image', () => {
    // The image bound is a schema check, so failing it loses the whole
    // document rather than skipping the one mask.
    const doc = [maskAnnotation(solidMask(9, 1_200_000))];
    expect(() => deserialize(doc)).not.toThrow();
  });
});

describe('serialize: the decode cap follows the host', () => {
  const state = () => {
    const buffer = new BoundedDenseMaskBuffer({ imageWidth: 16, imageHeight: 16 });
    buffer.set(2, 2, 1);
    buffer.set(3, 3, 1);
    const annotation = createMaskAnnotation(buffer.snapshot(), {
      imageId: 'img-1' as never,
      contextId: 'ctx' as never,
    });
    return { byImage: { 'img-1': { [annotation.id]: annotation } }, changeCounter: 1 } as never;
  };

  it('re-encodes under the cap it is given', () => {
    // A host may export under a tighter cap than the default; a mask past it
    // fails the export rather than being silently dropped from it.
    expect(() =>
      serialize(state(), { maskCodec: cocoRleUncompressedCodec, maxMaskCells: 1 }),
    ).toThrow(SerializationError);
    expect(
      serialize(state(), { maskCodec: cocoRleUncompressedCodec, maxMaskCells: 4 }),
    ).toHaveLength(1);
    expect(serialize(state(), { maskCodec: cocoRleUncompressedCodec })).toHaveLength(1);
  });
});

describe('deserialize: a hostile payload is refused before it costs anything', () => {
  it('names a payload that is not an object, in its own words', () => {
    const { skipped } = deserialize([maskAnnotation(null as unknown as Record<string, unknown>)]);
    expect(skipped).toHaveLength(1);
    expect(skipped[0]!.reason).toBe('Mask payload must be an object, got null');
  });

  it('refuses run lengths longer than the box could need, under any cap', () => {
    // Both caps at 1 pixel, and a 40-megabyte string of varints for a 1x1
    // box: this used to decode all of it first.
    const doc = [maskAnnotation({ ...solidMask(1), counts: 'AAAA'.repeat(10_000_000) })];
    const { skipped } = deserialize(doc, { maxMaskCells: 1, maxTotalMaskCells: 1 });
    expect(skipped).toHaveLength(1);
    expect(skipped[0]!.reason).toMatch(/longer than any encoding of 1 pixels/);
    // Refused before any of it is decoded, shown by order rather than by the
    // clock: the same length of characters that are not base64 at all gets
    // the same reason, where decoding first would call it invalid base64.
    const garbage = [maskAnnotation({ ...solidMask(1), counts: '!!!!'.repeat(10_000_000) })];
    const refused = deserialize(garbage, { maxMaskCells: 1, maxTotalMaskCells: 1 }).skipped;
    expect(refused).toHaveLength(1);
    expect(refused[0]!.reason).toMatch(/longer than any encoding of 1 pixels/);
  });
});

describe('deserialize: a hostile payload at a downsample', () => {
  /** A solid canonical payload over `cells`x`cells` cells at `downsample`. */
  function solidAt(downsample: unknown, cells: number, box?: Record<string, unknown>) {
    return {
      x: 0,
      y: 0,
      width: cells * 4,
      height: cells * 4,
      imageWidth: 4096,
      imageHeight: 4096,
      counts: toBase64([0, ...encodeLeb(cells * cells)]),
      downsample,
      ...box,
    };
  }

  it('skips a downsample that is not a power of two from 2 to 2^16', () => {
    // `null` too: only an absent field means 1. It used to pass the decode as
    // 1 and then fail the schema, which costs the whole document.
    for (const downsample of [3, 6, 0, -4, 1.5, 2 ** 17, 2 ** 30, Number.MAX_SAFE_INTEGER, null]) {
      const doc = [maskAnnotation(solidAt(downsample, 2)), vectorAnnotation('img-1', 'rect')];
      const { byImage, skipped } = deserialize(doc);
      expect(Object.keys(byImage['img-1' as never]!)).toEqual(['rect']);
      expect(skipped).toHaveLength(1);
      expect(skipped[0]!.id).toBe('mask-1');
      expect(skipped[0]!.reason).toMatch(/power of two/);
    }
  });

  it('refuses a huge downsample before it costs anything', () => {
    // At 2^30 a one-cell box would stand for an exabyte-pixel image box; the
    // factor is refused before the box is ever multiplied out.
    // The reason shows the order, with no clock: refused by the box guard
    // instead, it would read "Mask box 67108864x67108864 …".
    const doc = [maskAnnotation(solidAt(2 ** 30, 1, { width: 2 ** 26, height: 2 ** 26 }))];
    const { skipped } = deserialize(doc);
    expect(skipped).toHaveLength(1);
    expect(skipped[0]!.reason).toMatch(/power of two/);
  });

  it('skips a box that is not aligned to its cells', () => {
    for (const box of [{ x: 2 }, { y: 6 }, { width: 13 }, { height: 7 }]) {
      const { skipped } = deserialize([maskAnnotation(solidAt(4, 2, box))]);
      expect(skipped).toHaveLength(1);
      expect(skipped[0]!.reason).toMatch(/not aligned to its 4-pixel cells/);
    }
    // The same payload aligned loads, so it is the alignment that was refused.
    const { byImage, skipped } = deserialize([maskAnnotation(solidAt(4, 2, { x: 8, y: 4 }))]);
    expect(skipped).toEqual([]);
    expect(byImage['img-1' as never]!['mask-1' as never]!.geometry).toMatchObject({
      origin: { x: 8, y: 4 },
      pixelCount: 2 * 2 * 16,
      downsample: 4,
    });
  });

  it('charges the document budget in cells, not in image pixels', () => {
    // 1024 x 1024 cells at d=16: a 16384-square image box, 268 M image pixels,
    // four times the per-mask cap if it were counted in pixels.
    const data = {
      ...solidAt(16, 1024),
      width: 16_384,
      height: 16_384,
      imageWidth: 16_384,
      imageHeight: 16_384,
    };
    expect(16_384 * 16_384).toBeGreaterThan(MAX_MASK_CELLS);
    const doc = [maskAnnotation(data)];
    const { skipped } = deserialize(doc, { maxTotalMaskCells: 2_000_000 });
    expect(skipped).toEqual([]);
    // And the cells are what the budget bills: below them, the document fails.
    expect(() => deserialize(doc, { maxTotalMaskCells: 1024 * 1024 - 1 })).toThrow(
      SerializationError,
    );
  });
});

describe('deserialize: a codec that returns a raster its data does not fill', () => {
  // A third-party codec that builds its own snapshot. Wrapped with
  // `denseRaster`, a too-short array read its missing cells as clear and a
  // too-long one inflated the pixel count; both were imported as valid.
  const fill = (length: number) => ({
    format: 'short-or-long',
    encode: () => ({}),
    decode: () =>
      denseRaster({
        cells: { x: 0, y: 0, width: 4, height: 4 },
        data: new Uint8Array(length).fill(1),
        imageWidth: 16,
        imageHeight: 16,
        downsample: 1,
      }),
  });

  it('skips a mask whose decoded data is too short or too long', () => {
    for (const length of [15, 17]) {
      const { byImage, skipped } = deserialize(
        [maskAnnotation({ any: 'thing' }, 'short-or-long'), vectorAnnotation('img-1', 'rect')],
        { maskCodecs: createMaskCodecRegistry(fill(length)) },
      );
      expect(Object.keys(byImage['img-1' as never]!)).toEqual(['rect']);
      expect(skipped).toHaveLength(1);
      expect(skipped[0]!.reason).toMatch(
        new RegExp(`Snapshot data has ${length} pixels but its box describes 16`),
      );
    }
    // The same codec with data that fills its box loads.
    const { skipped } = deserialize([maskAnnotation({ any: 'thing' }, 'short-or-long')], {
      maskCodecs: createMaskCodecRegistry(fill(16)),
    });
    expect(skipped).toEqual([]);
  });
});

describe('deserialize: the budget path keeps each mask its own reason (#149 minors 13-15)', () => {
  /** A codec that throws `thrown` for every mask, and decodes nothing. */
  const throwing = (thrown: unknown) =>
    createMaskCodecRegistry({
      format: 'throws',
      encode: () => ({}),
      decode: () => {
        throw thrown;
      },
    } as never);

  it('names a non-object payload, even once the budget limits the cap', () => {
    // The first mask spends most of the budget, so the second is decoded
    // under a budget-shrunk cap; its null payload was retried and reported as
    // "Cannot read properties of null".
    const doc = [
      { ...maskAnnotation(solidMask(900)), id: 'big' },
      { ...maskAnnotation(null as unknown as Record<string, unknown>), id: 'null-data' },
    ];
    const { skipped } = deserialize(doc, { maxTotalMaskCells: 1_000_000 });
    expect(skipped).toEqual([
      { id: 'null-data', reason: 'Mask payload must be an object, got null' },
    ]);
  });

  it('skips a mask whose codec throws a value with no string form, on either path', () => {
    for (const maxTotalMaskCells of [Infinity, 1_000]) {
      const doc = [{ ...maskAnnotation({ side: 1 }, 'throws'), id: 'm' }];
      const { skipped } = deserialize(doc, {
        maskCodecs: throwing(Object.create(null)),
        maxTotalMaskCells,
      });
      expect(skipped, `budget ${maxTotalMaskCells}`).toEqual([
        {
          id: 'm',
          reason:
            'Codec "throws" could not decode the mask: the codec threw a value with no string form',
        },
      ]);
    }
  });

  it('gives a codec throwing undefined one reason, whichever path it took', () => {
    const reasons = [Infinity, 1_000].map((maxTotalMaskCells) =>
      deserialize([{ ...maskAnnotation({ side: 1 }, 'throws'), id: 'm' }], {
        maskCodecs: throwing(undefined),
        maxTotalMaskCells,
      }).skipped.map((s) => s.reason),
    );
    expect(reasons[0]).toEqual([
      'Codec "throws" could not decode the mask: the codec threw undefined',
    ]);
    expect(reasons[1]).toEqual(reasons[0]);
  });

  it('bills the runs a payload holds, not the length of its base64 string', () => {
    // A solid 1000² mask costs its 1,000,000 cells and 2 runs, which leaves
    // exactly the one cell a 1 x 1 mask needs at a budget of 1,000,003. Billed
    // by its 8-character counts string instead, it left none, and the pair was
    // refused there.
    const doc = [
      { ...maskAnnotation(solidMask(1000)), id: 'a' },
      { ...maskAnnotation(solidMask(1)), id: 'b' },
    ];
    const { byImage, skipped } = deserialize(doc, { maxTotalMaskCells: 1_000_003 });
    expect(skipped).toEqual([]);
    expect(
      Object.values(byImage)
        .flatMap((forImage) => Object.keys(forImage))
        .sort(),
    ).toEqual(['a', 'b']);
    expect(() => deserialize(doc, { maxTotalMaskCells: 1_000_002 })).toThrow(SerializationError);
  });

  it('bills the runs a padded payload holds, not just the spans they decode to (#149 final 8)', () => {
    // A solid 100² mask with 80,000 zero-length runs after its two decodes to
    // the same spans as the honest one, and was billed the same 10,002, while
    // its decode walks every padded run. (Scaled down from the reviewer's
    // 1000² and 8 M runs, which took over 5 s on CI.)
    const padding = 80_000;
    const padded = {
      ...solidMask(100),
      counts: btoa(String.fromCharCode(0, ...encodeLeb(100 * 100)) + '\0'.repeat(padding)),
    };
    const doc = [
      { ...maskAnnotation(padded), id: 'padded' },
      { ...maskAnnotation(solidMask(1)), id: 'b' },
    ];
    // The honest pair fits 10,003 (as the test above shows at 1000²); the
    // padded one needs its runs too.
    const honest = [{ ...maskAnnotation(solidMask(100)), id: 'a' }, doc[1]!];
    expect(deserialize(honest, { maxTotalMaskCells: 10_003 }).skipped).toEqual([]);
    expect(() => deserialize(doc, { maxTotalMaskCells: 10_003 })).toThrow(SerializationError);
    expect(deserialize(doc, { maxTotalMaskCells: 10_000 + padding + 3 }).skipped).toEqual([]);
    expect(() => deserialize(doc, { maxTotalMaskCells: 10_000 + padding + 2 })).toThrow(
      SerializationError,
    );
  });

  it('skips a mask whose fault comes after its decode, even under the budget (#149 final 9)', () => {
    // The codec decodes, but to a raster whose data does not fill its box: the
    // fault is in what follows the decode. Under a budget-shrunk cap the retry
    // repeated only the decode, which succeeded, and the document was refused.
    const shortData = createMaskCodecRegistry({
      format: 'short-data',
      encode: () => ({}),
      decode: () => ({
        cells: { x: 0, y: 0, width: 4, height: 4 },
        data: new Uint8Array(15).fill(1),
        imageWidth: 16,
        imageHeight: 16,
        downsample: 1,
      }),
    } as never);
    for (const maxTotalMaskCells of [Infinity, 1_000_010]) {
      const doc = [
        { ...maskAnnotation(solidMask(1000)), id: 'big' },
        { ...maskAnnotation({ any: 'thing' }, 'short-data'), id: 'short' },
        vectorAnnotation('img-1', 'rect'),
      ];
      const { byImage, skipped } = deserialize(doc, { maskCodecs: shortData, maxTotalMaskCells });
      expect(
        skipped.map((s) => s.id),
        `budget ${maxTotalMaskCells}`,
      ).toEqual(['short']);
      expect(skipped[0]!.reason).toMatch(/Snapshot data has 15 pixels/);
      expect(Object.keys(byImage['img-1' as never]!).sort()).toEqual(['big', 'rect']);
    }
  });

  it('skips a mask whose codec throws something even instanceof cannot read (#149 final 10)', () => {
    const symbolMessage = new Error('x');
    Object.defineProperty(symbolMessage, 'message', { value: Symbol('m') });
    const throwingGetter = new Error('x');
    Object.defineProperty(throwingGetter, 'message', {
      get() {
        throw new Error('no');
      },
    });
    const revoked = Proxy.revocable({}, {});
    revoked.revoke();
    for (const [name, thrown, reason] of [
      ['a Symbol message', symbolMessage, 'the codec threw an Error with no message'],
      ['a throwing getter', throwingGetter, 'the codec threw a value with no string form'],
      ['a revoked Proxy', revoked.proxy, 'the codec threw a value with no string form'],
    ] as const) {
      for (const maxTotalMaskCells of [Infinity, 1_000]) {
        const { skipped } = deserialize([{ ...maskAnnotation({ side: 1 }, 'throws'), id: 'm' }], {
          maskCodecs: throwing(thrown),
          maxTotalMaskCells,
        });
        expect(skipped, `${name}, budget ${maxTotalMaskCells}`).toEqual([
          { id: 'm', reason: `Codec "throws" could not decode the mask: ${reason}` },
        ]);
      }
    }
  });
});
