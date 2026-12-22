import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import { afterAll, describe, expect, it } from 'vitest';
import { convertVoxels } from '../../src/convert-voxels.js';
import { niftiHeader } from '../../scripts/dicom-slice.mjs';
import { openNifti, parseDims, parseNiftiHeader, readRange } from '../../scripts/nifti-source.mjs';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nifti-'));
afterAll(() => fs.rmSync(dir, { recursive: true }));

const lpsHeader = () => niftiHeader([4, 3, 2], [0.5, 0.5, 2], [-1, -2, -3]);

async function bytesOf(iterable) {
  const out = [];
  for await (const c of iterable) out.push(c);
  return Buffer.concat(out);
}

describe('parseNiftiHeader', () => {
  it('reads dims, spacing and an LPS grid that needs no flip', () => {
    const h = parseNiftiHeader(lpsHeader());
    expect(h).toMatchObject({
      dims: { nx: 4, ny: 3, nz: 2 },
      spacing: [0.5, 0.5, 2],
      littleEndian: true,
      voxOffset: 352,
      slope: 1,
      inter: 0,
      flip: [false, false, false],
      axesAligned: true,
    });
  });

  it('flips the axes of an RAS grid that run away from LPS', () => {
    const b = lpsHeader();
    b.writeFloatLE(0.5, 280);
    b.writeFloatLE(0.5, 300);
    expect(parseNiftiHeader(b).flip).toEqual([true, true, false]);
  });

  it('reads big-endian headers and treats slope 0 as no scaling', () => {
    const b = Buffer.alloc(352);
    b.writeInt32BE(348, 0);
    [3, 4, 3, 2, 1, 1, 1, 1].forEach((v, i) => b.writeInt16BE(v, 40 + 2 * i));
    b.writeInt16BE(4, 70);
    [80, 84, 88].forEach((o) => b.writeFloatBE(1, o));
    b.writeFloatBE(352, 108);
    b.writeFloatBE(7, 116);
    b.write('n+1\0', 344, 'latin1');
    expect(parseNiftiHeader(b)).toMatchObject({
      littleEndian: false,
      dims: { nx: 4, ny: 3, nz: 2 },
      slope: 1,
      inter: 0,
      axesAligned: false,
    });
  });

  it('refuses other datatypes, 4D series and non-NIfTI input', () => {
    const float = lpsHeader();
    float.writeInt16LE(16, 70);
    expect(() => parseNiftiHeader(float)).toThrow(/datatype 16/);
    const series = lpsHeader();
    series.writeInt16LE(4, 40);
    series.writeInt16LE(5, 48);
    expect(() => parseNiftiHeader(series)).toThrow(/one 3D volume/);
    expect(() => parseNiftiHeader(Buffer.alloc(352))).toThrow(/not a NIfTI-1/);
  });
});

describe('voxel stream', () => {
  const voxels = Buffer.from(Int16Array.from({ length: 24 }, (_, i) => i - 12).buffer);
  const file = Buffer.concat([lpsHeader(), voxels]);

  it('gives the same voxel bytes from .nii and .nii.gz', async () => {
    for (const [name, data] of [
      ['a.nii', file],
      ['a.nii.gz', gzipSync(file)],
    ]) {
      const p = path.join(dir, name);
      fs.writeFileSync(p, data);
      const { header, bytes } = await openNifti(p);
      expect(bytes).toBe(48);
      expect((await bytesOf(readRange(p, header.voxOffset, bytes))).equals(voxels)).toBe(true);
    }
  });

  it('reports a truncated file', async () => {
    const p = path.join(dir, 'short.nii');
    fs.writeFileSync(p, file.subarray(0, 380));
    await expect(bytesOf(readRange(p, 352, 48))).rejects.toThrow(/truncated: ended 20 bytes early/);
  });
});

it('parseDims accepts NXxNYxNZ only', () => {
  expect(parseDims('512x512x1600')).toEqual({ nx: 512, ny: 512, nz: 1600 });
  expect(() => parseDims('512x512')).toThrow(/--dims/);
  expect(() => parseDims('512x512x1')).toThrow(/--dims/);
});

it('convertVoxels swaps bytes, rescales, then flips each axis', () => {
  const swapped = (v) => Int16Array.of(((v & 0xff) << 8) | ((v >> 8) & 0xff))[0];
  const volumeOf = (values) => ({
    grid: { dimensions: [2, 2, 2] },
    slices: [Int16Array.from(values.slice(0, 4)), Int16Array.from(values.slice(4))],
  });
  const all = (v) => v.slices.flatMap((s) => [...s]);
  const raw = [-300, 2, 3, 4, 5, 6, 7, 800];
  const v = volumeOf(raw.map(swapped));
  convertVoxels(v, { littleEndian: false, slope: 2, inter: -1, flip: [false, false, false] });
  expect(all(v)).toEqual(raw.map((x) => x * 2 - 1));

  const flipped = (flip) => {
    const f = volumeOf([0, 1, 2, 3, 4, 5, 6, 7]);
    convertVoxels(f, { littleEndian: true, slope: 1, inter: 0, flip });
    return all(f);
  };
  expect(flipped([true, false, false])).toEqual([1, 0, 3, 2, 5, 4, 7, 6]);
  expect(flipped([false, true, false])).toEqual([2, 3, 0, 1, 6, 7, 4, 5]);
  expect(flipped([false, false, true])).toEqual([4, 5, 6, 7, 0, 1, 2, 3]);
});
