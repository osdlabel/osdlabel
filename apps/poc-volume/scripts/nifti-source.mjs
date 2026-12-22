/**
 * NIfTI-1 input for the volume bench. The runner (Node) reads the header and
 * streams the raw voxel bytes, already gunzipped, to the pages; the pages
 * (src/volume-setup.ts) write them into a SharedArrayBuffer and apply the byte
 * order, axis flips and rescale described by the header.
 *
 * Only what the bench needs: single-file `.nii` / `.nii.gz`, int16, 3D (or 4D
 * with one time point). Everything else is a clear error.
 */
import fs from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { createGunzip } from 'node:zlib';

export const VOXEL_ROUTE = '/__volume.raw';
const HEADER_BYTES = 348;
const DT_INT16 = 4;

/** `512x512x1600` -> { nx, ny, nz }. */
export function parseDims(text) {
  const m = /^(\d+)x(\d+)x(\d+)$/i.exec(String(text));
  const [nx, ny, nz] = m ? m.slice(1).map(Number) : [0, 0, 0];
  // The GPU reslicer interpolates between two voxels on every axis.
  if (nx < 2 || ny < 2 || nz < 2) {
    throw new Error(`--dims wants NXxNYxNZ, each at least 2 (e.g. 512x512x1600), got "${text}"`);
  }
  return { nx, ny, nz };
}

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

/** Header, identity and provenance of a local NIfTI file. */
export async function openNifti(file) {
  if (!fs.existsSync(file)) throw new Error(`no such volume file: ${file}`);
  const head = [];
  for await (const c of readRange(file, 0, HEADER_BYTES)) head.push(c);
  const header = parseNiftiHeader(new Uint8Array(Buffer.concat(head)));
  const { nx, ny, nz } = header.dims;
  // fetch-data writes where a file came from next to it.
  const sidecar = `${file}.json`;
  return {
    file,
    header,
    bytes: nx * ny * nz * 2,
    fileBytes: fs.statSync(file).size,
    dataset: fs.existsSync(sidecar) ? JSON.parse(fs.readFileSync(sidecar, 'utf8')) : null,
  };
}

/** Page query parameters that make buildVolume() load the served voxels. */
export function niftiQuery({ header }) {
  return new URLSearchParams({
    volume: VOXEL_ROUTE,
    spacing: header.spacing.join(','),
    littleEndian: header.littleEndian ? '1' : '0',
    slope: String(header.slope),
    inter: String(header.inter),
    flip: header.flip.map(Number).join(','),
  }).toString();
}

/** Vite plugin serving the voxel block (after vox_offset, gunzipped). */
export function voxelServer({ file, header, bytes }) {
  return {
    name: 'poc-volume-voxels',
    configureServer(server) {
      server.middlewares.use(VOXEL_ROUTE, (_req, res) => {
        res.setHeader('Content-Type', 'application/octet-stream');
        res.setHeader('Content-Length', String(bytes));
        res.setHeader('Cache-Control', 'no-store');
        pipeline(Readable.from(readRange(file, header.voxOffset, bytes)), res).catch((e) => {
          // A page closed mid-load is not an error worth reporting.
          if (e.code !== 'ERR_STREAM_PREMATURE_CLOSE') {
            console.error('[poc-volume] reading the volume failed:', e.message);
          }
          res.destroy();
        });
      });
    },
  };
}
