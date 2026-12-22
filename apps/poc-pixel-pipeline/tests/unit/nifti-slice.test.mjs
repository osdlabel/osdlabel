import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import { afterAll, expect, it } from 'vitest';
import { readAxialSlice } from '../../scripts/nifti-slice.mjs';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'slice-'));
afterAll(() => fs.rmSync(dir, { recursive: true }));

it('reads one slice in HU, flipped from RAS to display order', async () => {
  const h = Buffer.alloc(352);
  h.writeInt32BE(348, 0);
  [3, 3, 2, 2, 1, 1, 1, 1].forEach((v, i) => h.writeInt16BE(v, 40 + 2 * i));
  h.writeInt16BE(4, 70);
  [80, 84, 88].forEach((o) => h.writeFloatBE(1, o));
  h.writeFloatBE(352, 108);
  h.writeFloatBE(2, 112);
  h.writeFloatBE(-1000, 116);
  h.writeInt16BE(1, 254);
  [280, 300, 320].forEach((o) => h.writeFloatBE(1, o));
  h.write('n+1\0', 344, 'latin1');
  const voxels = Buffer.alloc(24);
  for (let i = 0; i < 12; i++) voxels.writeInt16BE(i, i * 2);
  const file = path.join(dir, 'v.nii.gz');
  fs.writeFileSync(file, gzipSync(Buffer.concat([h, voxels])));

  const { hu, info } = await readAxialSlice(file);
  expect(info).toMatchObject({ slice: 1, volumeDims: [3, 2, 2], volumeBytes: 24 });
  expect([...hu]).toEqual([11, 10, 9, 8, 7, 6].map((v) => v * 2 - 1000));
  await expect(readAxialSlice(file, 2)).rejects.toThrow(/--slice must be 0\.\.1/);
});
