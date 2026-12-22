import type { ScalarVolume } from '@osdlabel/volume';

export interface VoxelConversion {
  /** Byte order of the raw voxels (the platform is little-endian). */
  readonly littleEndian: boolean;
  readonly slope: number;
  readonly inter: number;
  /** Reverse the i, j, k axes. */
  readonly flip: readonly [boolean, boolean, boolean];
}

/** Turn raw file-order voxels into little-endian HU along +i +j +k, in place. */
export function convertVoxels(volume: ScalarVolume, c: VoxelConversion): void {
  const [nx, ny, nz] = volume.grid.dimensions;
  const rescale = c.slope !== 1 || c.inter !== 0;
  for (const s of volume.slices) {
    if (!c.littleEndian) {
      for (let o = 0; o < s.length; o++) {
        const v = s[o]!;
        s[o] = ((v & 0xff) << 8) | ((v >> 8) & 0xff);
      }
    }
    if (rescale) {
      for (let o = 0; o < s.length; o++) {
        s[o] = Math.max(-32768, Math.min(32767, Math.round(s[o]! * c.slope + c.inter)));
      }
    }
    if (c.flip[0]) for (let j = 0; j < ny; j++) s.subarray(j * nx, (j + 1) * nx).reverse();
    if (c.flip[1]) {
      for (let j = 0; j < ny >> 1; j++) {
        swap(s.subarray(j * nx, (j + 1) * nx), s.subarray((ny - 1 - j) * nx, (ny - j) * nx));
      }
    }
  }
  if (c.flip[2]) {
    for (let k = 0; k < nz >> 1; k++) swap(volume.slices[k]!, volume.slices[nz - 1 - k]!);
  }
}

function swap(a: Int16Array, b: Int16Array): void {
  const t = new Int16Array(a);
  a.set(b);
  b.set(t);
}
