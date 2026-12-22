/**
 * One axial slice of a local NIfTI-1 CT, for `--ct`. The header and gzip code
 * is a copy of apps/poc-volume/scripts/nifti-source.mjs on
 * claude/poc-volume-real-ct (the two PoC branches share no app code), where it
 * is unit-tested. Single-file `.nii` / `.nii.gz`, int16, one 3D volume.
 */
import fs from 'node:fs';
import path from 'node:path';
import { createGunzip } from 'node:zlib';

const HEADER_BYTES = 348;
const DT_INT16 = 4;

/**
 * Per voxel axis, the RAS+ axis (0, 1, 2) it mostly runs along and its sign,
 * from the sform, else the qform, else null (no orientation in the file).
 */
function axisDirections(view, le) {
  const f = (o) => view.getFloat32(o, le);
  let m = null;
  if (view.getInt16(254, le) > 0) {
    m = [280, 296, 312].map((o) => [f(o), f(o + 4), f(o + 8)]);
  } else if (view.getInt16(252, le) > 0) {
    const [b, c, d] = [f(256), f(260), f(264)];
    const a = Math.sqrt(Math.max(0, 1 - b * b - c * c - d * d));
    const q = f(76) < 0 ? -1 : 1;
    m = [
      [a * a + b * b - c * c - d * d, 2 * (b * c - a * d), 2 * (b * d + a * c) * q],
      [2 * (b * c + a * d), a * a + c * c - b * b - d * d, 2 * (c * d - a * b) * q],
      [2 * (b * d - a * c), 2 * (c * d + a * b), (a * a + d * d - b * b - c * c) * q],
    ];
  }
  if (!m) return null;
  return [0, 1, 2].map((col) => {
    const v = m.map((row) => row[col]);
    const axis = [0, 1, 2].reduce((best, r) => (Math.abs(v[r]) > Math.abs(v[best]) ? r : best), 0);
    return { axis, sign: v[axis] < 0 ? -1 : 1 };
  });
}

/** Parse the first 348 bytes of a NIfTI-1 file. */
export function parseNiftiHeader(bytes) {
  if (bytes.byteLength < HEADER_BYTES) throw new Error('not a NIfTI file: shorter than its header');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const le = view.getInt32(0, true) === HEADER_BYTES;
  if (!le && view.getInt32(0, false) !== HEADER_BYTES) {
    throw new Error('not a NIfTI-1 file (sizeof_hdr is not 348; NIfTI-2 is not supported)');
  }
  const magic = String.fromCharCode(...bytes.subarray(344, 347));
  if (magic !== 'n+1') {
    throw new Error(`not a single-file NIfTI-1 volume (magic "${magic}", expected "n+1")`);
  }
  const dim = Array.from({ length: 8 }, (_, i) => view.getInt16(40 + 2 * i, le));
  const extra = dim.slice(4, 1 + Math.max(3, dim[0])).some((n) => n > 1);
  if (dim[0] < 3 || extra || dim.slice(1, 4).some((n) => n < 2)) {
    throw new Error(`need one 3D volume with 2+ voxels per axis, got dim = [${dim.join(', ')}]`);
  }
  const datatype = view.getInt16(70, le);
  if (datatype !== DT_INT16) {
    throw new Error(`only int16 NIfTI (datatype 4) is supported, got datatype ${datatype}`);
  }
  const spacing = [80, 84, 88].map((o) => Math.abs(view.getFloat32(o, le)));
  if (!spacing.every((s) => Number.isFinite(s) && s > 0)) {
    throw new Error(`bad voxel spacing [${spacing.join(', ')}]`);
  }
  // scl_slope 0 (or NaN) means "no scaling" in NIfTI-1.
  const slope = view.getFloat32(112, le);
  const inter = view.getFloat32(116, le);
  const scaled = Number.isFinite(slope) && slope !== 0;
  // The bench's grid is LPS with identity directions. Voxel axes that run
  // R->L, A->P, I->S need no flip. A tilted grid is treated as untilted.
  const axes = axisDirections(view, le);
  const aligned = axes !== null && axes.every((a, i) => a.axis === i);
  const flip = aligned
    ? [axes[0].sign > 0, axes[1].sign > 0, axes[2].sign < 0]
    : [false, false, false];
  return {
    dims: { nx: dim[1], ny: dim[2], nz: dim[3] },
    spacing,
    littleEndian: le,
    voxOffset: Math.max(HEADER_BYTES, view.getFloat32(108, le)),
    slope: scaled ? slope : 1,
    inter: scaled && Number.isFinite(inter) ? inter : 0,
    flip,
    axesAligned: aligned,
  };
}

const isGzip = (file) => {
  const fd = fs.openSync(file, 'r');
  try {
    const b = Buffer.alloc(2);
    fs.readSync(fd, b, 0, 2, 0);
    return b[0] === 0x1f && b[1] === 0x8b;
  } finally {
    fs.closeSync(fd);
  }
};

/** Yield `length` decompressed bytes of `file` from `start`; throws if it ends early. */
export async function* readRange(file, start, length) {
  const source = fs.createReadStream(file, { highWaterMark: 1 << 20 });
  let input = source;
  if (isGzip(file)) {
    const gunzip = createGunzip({ chunkSize: 1 << 20 });
    source.on('error', (e) => gunzip.destroy(e));
    input = source.pipe(gunzip);
  }
  let at = 0;
  const end = start + length;
  try {
    for await (const chunk of input) {
      const from = Math.max(0, start - at);
      const to = Math.min(chunk.length, end - at);
      if (to > from) yield chunk.subarray(from, to);
      at += chunk.length;
      if (at >= end) return;
    }
  } finally {
    source.destroy();
  }
  throw new Error(`${path.basename(file)} is truncated: ended ${end - at} bytes early`);
}

/**
 * Axial slice `index` (default: the middle one) in HU, rows anterior to
 * posterior and columns right to left as a CT is displayed.
 */
export async function readAxialSlice(file, index) {
  if (!fs.existsSync(file)) throw new Error(`no such volume file: ${file}`);
  const collect = async (start, length) => {
    const parts = [];
    for await (const c of readRange(file, start, length)) parts.push(c);
    return Buffer.concat(parts);
  };
  const header = parseNiftiHeader(await collect(0, HEADER_BYTES));
  const { nx, ny, nz } = header.dims;
  const k = index ?? nz >> 1;
  if (!Number.isInteger(k) || k < 0 || k >= nz) {
    throw new Error(`--slice must be 0..${nz - 1} for this volume`);
  }
  const raw = await collect(header.voxOffset + k * nx * ny * 2, nx * ny * 2);
  const hu = new Int16Array(nx * ny);
  const [flipI, flipJ] = header.flip;
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const o = ((flipJ ? ny - 1 - j : j) * nx + (flipI ? nx - 1 - i : i)) * 2;
      const v = header.littleEndian ? raw.readInt16LE(o) : raw.readInt16BE(o);
      const scaled = Math.round(v * header.slope + header.inter);
      hu[j * nx + i] = Math.max(-32768, Math.min(32767, scaled));
    }
  }
  const sidecar = `${file}.json`;
  return {
    hu,
    info: {
      source: 'nifti',
      file: path.basename(file),
      fileBytes: fs.statSync(file).size,
      volumeDims: [nx, ny, nz],
      volumeBytes: nx * ny * nz * 2,
      slice: k,
      sliceBytes: hu.byteLength,
      dataset: fs.existsSync(sidecar) ? JSON.parse(fs.readFileSync(sidecar, 'utf8')) : null,
    },
  };
}
