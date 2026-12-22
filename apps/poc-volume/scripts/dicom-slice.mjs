/**
 * Just enough DICOM for fetch-data: one uncompressed, explicit-VR
 * little-endian, 16-bit single-frame CT slice. Anything else is an error.
 */
const LONG_VR = new Set([
  'OB',
  'OD',
  'OF',
  'OL',
  'OV',
  'OW',
  'SQ',
  'SV',
  'UC',
  'UN',
  'UR',
  'UT',
  'UV',
]);
const UNDEFINED = 0xffffffff;
const EXPLICIT_LE = '1.2.840.10008.1.2.1';

const tagAt = (b, o) => b.readUInt16LE(o) * 0x10000 + b.readUInt16LE(o + 2);

/** Read the element header at `o`: tag, value offset and length. */
function element(b, o) {
  const tag = tagAt(b, o);
  if (tag >= 0xfffe0000 && tag < 0xffff0000)
    return { tag, at: o + 8, length: b.readUInt32LE(o + 4) };
  const vr = b.toString('latin1', o + 4, o + 6);
  return LONG_VR.has(vr)
    ? { tag, at: o + 12, length: b.readUInt32LE(o + 8) }
    : { tag, at: o + 8, length: b.readUInt16LE(o + 6) };
}

/** Offset just past an undefined-length sequence or item whose content starts at `o`. */
function skipUndefined(b, o) {
  while (o < b.length) {
    const e = element(b, o);
    if (e.tag === 0xfffee00d || e.tag === 0xfffee0dd) return e.at;
    o = e.length === UNDEFINED ? skipUndefined(b, e.at) : e.at + e.length;
  }
  throw new Error('unterminated DICOM sequence');
}

export function parseDicomSlice(b) {
  if (b.length < 132 || b.toString('latin1', 128, 132) !== 'DICM')
    throw new Error('not a DICOM file');
  const values = new Map();
  for (let o = 132; o < b.length; ) {
    const e = element(b, o);
    if (e.length === UNDEFINED) {
      if (e.tag === 0x7fe00010) throw new Error('compressed pixel data is not supported');
      o = skipUndefined(b, e.at);
      continue;
    }
    values.set(e.tag, b.subarray(e.at, e.at + e.length));
    if (e.tag === 0x7fe00010) break;
    o = e.at + e.length;
  }
  const raw = (tag, name) => {
    const v = values.get(tag);
    if (!v) throw new Error(`DICOM slice has no ${name}`);
    return v;
  };
  const text = (tag, name) =>
    raw(tag, name)
      .toString('latin1')
      .replace(/[\0 ]+$/, '');
  const numbers = (tag, name) => text(tag, name).split('\\').map(Number);
  const u16 = (tag, name) => raw(tag, name).readUInt16LE(0);
  const syntax = text(0x00020010, 'TransferSyntaxUID');
  if (syntax !== EXPLICIT_LE) throw new Error(`unsupported DICOM transfer syntax ${syntax}`);
  if (u16(0x00280100, 'BitsAllocated') !== 16) throw new Error('only 16-bit DICOM is supported');
  const rows = u16(0x00280010, 'Rows');
  const columns = u16(0x00280011, 'Columns');
  const pixels = raw(0x7fe00010, 'PixelData');
  if (pixels.length < rows * columns * 2) throw new Error('DICOM pixel data is truncated');
  return {
    rows,
    columns,
    signed: u16(0x00280103, 'PixelRepresentation') === 1,
    position: numbers(0x00200032, 'ImagePositionPatient'),
    orientation: numbers(0x00200037, 'ImageOrientationPatient'),
    /** [row spacing (y), column spacing (x)] in mm. */
    pixelSpacing: numbers(0x00280030, 'PixelSpacing'),
    slope: numbers(0x00281053, 'RescaleSlope')[0],
    intercept: numbers(0x00281052, 'RescaleIntercept')[0],
    pixels,
  };
}

/** The slice's voxels in HU as int16. */
export function sliceHu(s) {
  const n = s.rows * s.columns;
  const out = new Int16Array(n);
  for (let i = 0; i < n; i++) {
    const v = s.signed ? s.pixels.readInt16LE(i * 2) : s.pixels.readUInt16LE(i * 2);
    out[i] = Math.max(-32768, Math.min(32767, Math.round(v * s.slope + s.intercept)));
  }
  return out;
}

/** 352-byte little-endian NIfTI-1 header for an LPS-aligned int16 volume. */
export function niftiHeader(dims, spacing, originLps) {
  const h = Buffer.alloc(352);
  h.writeInt32LE(348, 0);
  [3, ...dims, 1, 1, 1, 1].forEach((v, i) => h.writeInt16LE(v, 40 + 2 * i));
  h.writeInt16LE(4, 70);
  h.writeInt16LE(16, 72);
  [1, ...spacing].forEach((v, i) => h.writeFloatLE(v, 76 + 4 * i));
  h.writeFloatLE(352, 108);
  h.writeFloatLE(1, 112);
  h[123] = 2; // mm
  h.writeInt16LE(1, 254);
  // LPS (DICOM) to RAS (NIfTI): x and y change sign.
  const [sx, sy, sz] = spacing;
  const [x, y, z] = originLps;
  [-sx, 0, 0, -x, 0, -sy, 0, -y, 0, 0, sz, z].forEach((v, i) => h.writeFloatLE(v, 280 + 4 * i));
  h.write('n+1\0', 344, 'latin1');
  return h;
}
