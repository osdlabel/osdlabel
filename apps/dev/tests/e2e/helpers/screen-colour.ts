import type { Page } from '@playwright/test';

/**
 * What the page shows on screen, read from a screenshot: the composited
 * result of every layer (OSD's tiles, the Fabric canvas, DOM overlays), so it
 * sees a canvas the browser drew blank, which a read of the canvas's own pixels
 * through `getImageData` would not (the iOS canvas-limit emulation makes that
 * read transparent too).
 */

export interface Rgb {
  readonly r: number;
  readonly g: number;
  readonly b: number;
}

/**
 * Mean colour of the screen's CSS pixels within `half` of a client point,
 * from a screenshot clipped to that square.
 */
export async function screenColourAt(
  page: Page,
  point: { x: number; y: number },
  half = 1,
): Promise<Rgb> {
  const png: Uint8Array = await page.screenshot({
    clip: {
      x: Math.round(point.x) - half,
      y: Math.round(point.y) - half,
      width: 2 * half + 1,
      height: 2 * half + 1,
    },
    animations: 'allow',
    caret: 'initial',
    scale: 'css',
  });
  const { width, height, rgba } = await decodePng(png);
  const sum = { r: 0, g: 0, b: 0 };
  for (let i = 0; i < width * height; i++) {
    sum.r += rgba[4 * i]!;
    sum.g += rgba[4 * i + 1]!;
    sum.b += rgba[4 * i + 2]!;
  }
  const n = width * height;
  return { r: sum.r / n, g: sum.g / n, b: sum.b / n };
}

/** Euclidean distance between two colours, 0 to about 441. */
export function colourDistance(a: Rgb, b: Rgb): number {
  return Math.hypot(a.r - b.r, a.g - b.g, a.b - b.b);
}

/**
 * Decodes the 8-bit, non-interlaced RGB or RGBA PNG Playwright's screenshots
 * are, to RGBA bytes. Nothing in the workspace decodes PNG in Node, and this
 * is all a screenshot needs. Web-platform APIs only: the app's tsconfig has no
 * Node types.
 */
export async function decodePng(
  png: Uint8Array,
): Promise<{ width: number; height: number; rgba: Uint8Array }> {
  const SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (SIGNATURE.some((byte, i) => png[i] !== byte)) throw new Error('not a PNG');
  const view = new DataView(png.buffer, png.byteOffset, png.byteLength);
  const latin1 = new TextDecoder('latin1');
  let offset = 8;
  let width = 0;
  let height = 0;
  let channels = 0;
  const idat: Uint8Array[] = [];
  while (offset < png.length) {
    const length = view.getUint32(offset);
    const type = latin1.decode(png.subarray(offset + 4, offset + 8));
    const data = png.subarray(offset + 8, offset + 8 + length);
    if (type === 'IHDR') {
      width = view.getUint32(offset + 8);
      height = view.getUint32(offset + 12);
      const bitDepth = data[8];
      const colourType = data[9];
      const interlace = data[12];
      if (bitDepth !== 8 || interlace !== 0 || (colourType !== 2 && colourType !== 6)) {
        throw new Error(`unsupported PNG: depth ${bitDepth}, colour type ${colourType}`);
      }
      channels = colourType === 6 ? 4 : 3;
    } else if (type === 'IDAT') {
      idat.push(data);
    } else if (type === 'IEND') {
      break;
    }
    offset += 12 + length;
  }
  // zlib-wrapped deflate, which the web platform's stream decodes; Node has it
  // as a global too.
  const inflated = new Blob(idat as BlobPart[])
    .stream()
    .pipeThrough(new DecompressionStream('deflate'));
  const raw = new Uint8Array(await new Response(inflated).arrayBuffer());
  const stride = width * channels;
  const pixels = new Uint8Array(height * stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)]!;
    const line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    for (let i = 0; i < stride; i++) {
      const left = i >= channels ? pixels[y * stride + i - channels]! : 0;
      const up = y > 0 ? pixels[(y - 1) * stride + i]! : 0;
      const upLeft = y > 0 && i >= channels ? pixels[(y - 1) * stride + i - channels]! : 0;
      let predicted = 0;
      if (filter === 1) predicted = left;
      else if (filter === 2) predicted = up;
      else if (filter === 3) predicted = (left + up) >> 1;
      else if (filter === 4) {
        const p = left + up - upLeft;
        const pa = Math.abs(p - left);
        const pb = Math.abs(p - up);
        const pc = Math.abs(p - upLeft);
        predicted = pa <= pb && pa <= pc ? left : pb <= pc ? up : upLeft;
      } else if (filter !== 0) throw new Error(`bad PNG filter ${filter}`);
      pixels[y * stride + i] = (line[i]! + predicted) & 0xff;
    }
  }
  const rgba = new Uint8Array(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    rgba[4 * i] = pixels[i * channels]!;
    rgba[4 * i + 1] = pixels[i * channels + 1]!;
    rgba[4 * i + 2] = pixels[i * channels + 2]!;
    rgba[4 * i + 3] = channels === 4 ? pixels[i * channels + 3]! : 255;
  }
  return { width, height, rgba };
}
