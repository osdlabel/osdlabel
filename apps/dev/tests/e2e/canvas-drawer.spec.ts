import type { Page } from '@playwright/test';
import { test, expect } from './helpers/fixtures.js';
import { colourDistance, decodePng } from './helpers/screen-colour.js';
import type { Rgb } from './helpers/screen-colour.js';
import { waitForStableView } from './rectangle/helpers.js';
import { imageToClient, openFromFilmstrip, zoomToImageScale } from './helpers/viewer.js';

/**
 * Every viewer draws with OpenSeadragon's canvas drawer
 * (`DEFAULT_VIEWER_OPTIONS.drawer`). Its WebGL drawer holds a WebGL context per
 * viewer, and a browser keeps only so many per page (16 in Chrome), so cells of
 * a 4x4 grid went blank.
 *
 * What the image looks like is read from screenshots, so these see what the
 * user does: a filter on the wrong element, or an image canvas above the
 * annotations, fails here though the DOM looks plausible.
 */

interface ImagePoint {
  readonly x: number;
  readonly y: number;
  readonly colour: Rgb;
}

const rgb = (r: number, g: number, b: number): Rgb => ({ r, g, b });
const MARKER = rgb(20, 20, 20);

/**
 * `landscape.png`, 1280x800: the origin marker (60 px square) and the four
 * colour bands, sampled either side of an edge so a shift of a few pixels
 * shows. Clear of the white grid lines, which are 100 px apart.
 */
const LANDSCAPE: readonly ImagePoint[] = [
  { x: 48, y: 48, colour: MARKER },
  { x: 80, y: 48, colour: rgb(38, 70, 120) },
  { x: 48, y: 80, colour: rgb(38, 70, 120) },
  { x: 340, y: 750, colour: rgb(46, 96, 138) },
  { x: 940, y: 150, colour: rgb(54, 122, 156) },
  { x: 980, y: 650, colour: rgb(62, 148, 174) },
  { x: 1250, y: 750, colour: rgb(62, 148, 174) },
];

/** `tiled.dzi`, 800x600, 256 px tiles: the same design in other colours. */
const TILED_ORIGIN: readonly ImagePoint[] = [
  { x: 52, y: 52, colour: MARKER },
  { x: 68, y: 52, colour: rgb(120, 78, 38) },
  { x: 52, y: 68, colour: rgb(120, 78, 38) },
];

/** The colour bands of `tiled.dzi`, each 200 px wide. */
const TILED_BANDS = [rgb(120, 78, 38), rgb(140, 96, 46), rgb(160, 114, 54), rgb(180, 132, 62)];

/** Points 25 px apart all over `tiled.dzi`, clear of its grid lines and marker. */
const TILED_EVERYWHERE: readonly ImagePoint[] = Array.from({ length: 32 * 24 }, (_, i) => ({
  x: 25 * (i % 32),
  y: 25 * Math.floor(i / 32),
}))
  .filter(({ x, y }) => x % 100 !== 0 && y % 100 !== 0 && (x > 75 || y > 75))
  .map(({ x, y }) => ({ x, y, colour: TILED_BANDS[Math.floor(x / 200)]! }));

/** Colours on screen at client points, all from one screenshot. */
async function screenColours(
  page: Page,
  points: readonly { x: number; y: number }[],
): Promise<Rgb[]> {
  const { width, rgba } = await decodePng(await page.screenshot({ scale: 'css' }));
  return points.map(({ x, y }) => {
    const i = 4 * (Math.floor(y) * width + Math.floor(x));
    return { r: rgba[i]!, g: rgba[i + 1]!, b: rgba[i + 2]! };
  });
}

/** The image points whose colour on screen is not the expected one. */
async function mismatches(
  page: Page,
  points: readonly ImagePoint[],
  expected: (colour: Rgb) => Rgb = (c) => c,
): Promise<unknown[]> {
  const at = await Promise.all(points.map((p) => imageToClient(page, p)));
  const seen = await screenColours(page, at);
  return points.flatMap(({ x, y, colour }, i) =>
    colourDistance(seen[i]!, expected(colour)) > 12
      ? [{ x, y, seen: seen[i], expected: expected(colour) }]
      : [],
  );
}

/**
 * Colours on screen at image points, once the page has stopped changing: two
 * reads in a row agree on where the points are, that no decoration covers
 * them, and what colour they are.
 *
 * Where the points are is asked again for every read. Toolbar buttons come and
 * go with the tool and the view, which can re-wrap the header and move the
 * viewer (CI's Linux WebKit at 1280 px, whose fonts are wider), and OSD refits
 * the image a frame later.
 */
async function settledColours(
  page: Page,
  points: readonly { x: number; y: number }[],
): Promise<Rgb[]> {
  const locate = async () => {
    const at = await Promise.all(points.map((p) => imageToClient(page, p)));
    const coveredBy = await page.evaluate(
      (at) =>
        [...document.querySelectorAll('[data-osdlabel="decoration-layer"] > *')]
          .filter((el) => {
            const r = el.getBoundingClientRect();
            return at.some(
              ({ x, y }) => x > r.left - 2 && x < r.right + 2 && y > r.top - 2 && y < r.bottom + 2,
            );
          })
          .map((el) => el.textContent),
      at,
    );
    return { at, coveredBy };
  };
  const read = async () => {
    const before = await locate();
    const colours = await screenColours(page, before.at);
    return { ...before, colours, after: await locate() };
  };
  let last = await read();
  await expect
    .poll(
      async () => {
        const previous = last;
        last = await read();
        const settled =
          JSON.stringify(previous) === JSON.stringify(last) &&
          JSON.stringify(last.at) === JSON.stringify(last.after.at);
        return settled && last.coveredBy.length === 0 ? 'settled' : { previous, last };
      },
      { message: 'the sampled points settle, clear of every decoration' },
    )
    .toBe('settled');
  return last.colours;
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    const requested: string[] = [];
    (window as unknown as { __gpuContexts: string[] }).__gpuContexts = requested;
    for (const proto of [HTMLCanvasElement.prototype, OffscreenCanvas.prototype]) {
      const original = proto.getContext as (...args: unknown[]) => unknown;
      Object.defineProperty(proto, 'getContext', {
        configurable: true,
        writable: true,
        value: function (this: unknown, ...args: unknown[]) {
          if (args[0] !== '2d') requested.push(String(args[0]));
          return original.apply(this, args);
        },
      });
    }
  });
  await page.goto('/');
  await page.waitForSelector('[data-testid="tool-navigate"]', { timeout: 10_000 });
  await page.locator('canvas.upper-canvas').waitFor({ state: 'attached', timeout: 15_000 });
});

test('a 4x4 grid shows an image in all 16 cells and asks for no WebGL context', async ({
  page,
}) => {
  await page.getByTestId('grid-selector-trigger').click();
  await page.getByTestId('grid-cell-4-4').click();
  await expect(page.locator('text=Assign an image')).toHaveCount(15);
  for (let cell = 1; cell < 16; cell++) {
    await page.getByTestId(`cell-placeholder-${cell}`).click();
    await page.getByTestId('filmstrip-item-landscape').click();
  }
  await expect(page.locator('canvas.upper-canvas')).toHaveCount(16);

  // A point in the first and in the last colour band of every cell.
  const [left, right] = [
    { x: 150, y: 350, colour: rgb(38, 70, 120) },
    { x: 1150, y: 350, colour: rgb(62, 148, 174) },
  ];
  const blankCells = async (): Promise<number[]> => {
    const at = await page.evaluate(
      (points) =>
        [...document.querySelectorAll('.openseadragon-canvas')].flatMap((el) => {
          const overlay = (
            el as unknown as {
              __osdOverlay: {
                imageToScreen(p: { x: number; y: number }): { x: number; y: number };
              };
            }
          ).__osdOverlay;
          const rect = el.getBoundingClientRect();
          return points.map((point) => {
            const s = overlay.imageToScreen(point);
            return { x: rect.left + s.x, y: rect.top + s.y };
          });
        }),
      [left, right],
    );
    const seen = await screenColours(page, at);
    return Array.from({ length: 16 }, (_, cell) => cell).filter(
      (cell) =>
        colourDistance(seen[2 * cell]!, left.colour) > 12 ||
        colourDistance(seen[2 * cell + 1]!, right.colour) > 12,
    );
  };
  await expect.poll(blankCells, { timeout: 15_000, message: 'cells not showing' }).toEqual([]);

  const drawers = await page.evaluate(() =>
    [...document.querySelectorAll('.openseadragon-canvas')].map((el) =>
      (
        el as unknown as { __osdViewer: { drawer: { getType(): string } } }
      ).__osdViewer.drawer.getType(),
    ),
  );
  expect(drawers).toEqual(Array.from({ length: 16 }, () => 'canvas'));
  expect(
    await page.evaluate(() => (window as unknown as { __gpuContexts: string[] }).__gpuContexts),
  ).toEqual([]);
});

test('a tone filter changes the image on screen and leaves the annotation above it alone', async ({
  page,
}) => {
  await openFromFilmstrip(page, 'landscape', { width: 1280, height: 800 });
  await page.getByRole('combobox').selectOption({ label: 'General' });
  await page.getByTestId('tool-segmentationBrush').click();
  // The brush's own controls can re-wrap the header and move the viewer.
  await waitForStableView(page);
  // A brush stroke, because it is a solid area to sample. Long enough to be
  // sampled away from its area label, which sits on its middle.
  const from = await imageToClient(page, { x: 350, y: 450 });
  const to = await imageToClient(page, { x: 620, y: 450 });
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 8 });
  await page.mouse.up();
  await expect(page.getByTestId('annotations-json')).toContainText('"mask"');
  await page.getByTestId('tool-navigate').click();
  await page.mouse.move(0, 0);

  // One drawer canvas, below the Fabric canvas and the decorations.
  const layers = await page.evaluate(() => {
    const el = document.querySelector('.openseadragon-canvas') as Element & {
      __osdViewer: { drawer: { canvas: Element } };
    };
    const children = [...el.children];
    return {
      drawer: children.indexOf(el.__osdViewer.drawer.canvas),
      canvases: children.filter((child) => child.tagName === 'CANVAS').length,
      fabric: children.findIndex((child) => child.querySelector('canvas.lower-canvas')),
      decorations: children.findIndex((child) =>
        child.matches('[data-osdlabel="decoration-layer"]'),
      ),
    };
  });
  expect(layers).toMatchObject({ drawer: 0, canvases: 1 });
  expect(layers.fabric).toBeGreaterThan(layers.drawer);
  expect(layers.decorations).toBeGreaterThan(layers.fabric);

  const read = async () => {
    const [mask, image] = await settledColours(page, [
      { x: 580, y: 450 },
      { x: 580, y: 650 },
    ]);
    return { mask: mask!, image: image! };
  };
  await expect.poll(() => mismatches(page, LANDSCAPE)).toEqual([]);
  const plain = await read();
  expect(colourDistance(plain.mask, plain.image), JSON.stringify(plain)).toBeGreaterThan(40);

  await page.getByTestId('view-negative').click();
  await expect
    .poll(() => mismatches(page, LANDSCAPE, (c) => rgb(255 - c.r, 255 - c.g, 255 - c.b)))
    .toEqual([]);
  // The mask is translucent, so inverting only the image under it moves the
  // colour seen there by the same share of the image's change in every channel:
  // `1 - alpha`, fitted here over all three. Inverting the mask too would move
  // it by about as much as the image, in other proportions.
  const inverted = await read();
  const change = (key: 'mask' | 'image'): number[] =>
    (['r', 'g', 'b'] as const).map((c) => inverted[key][c] - plain[key][c]);
  const maskChange = change('mask');
  const imageChange = change('image');
  const dot = (a: number[], b: number[]): number => a.reduce((sum, v, i) => sum + v * b[i]!, 0);
  const share = dot(maskChange, imageChange) / dot(imageChange, imageChange);
  const alpha = 1 - share;
  const unexplained = Math.hypot(...maskChange.map((v, i) => v - share * imageChange[i]!));
  const seen = JSON.stringify({ plain, inverted, alpha, unexplained });
  expect(alpha, `the mask moved with the image: ${seen}`).toBeGreaterThan(0.1);
  expect(alpha, `the mask moved against the image: ${seen}`).toBeLessThanOrEqual(1.01);
  expect(unexplained, `the mask's own colour changed: ${seen}`).toBeLessThan(12);
  await page.getByTestId('view-negative').click();

  // Exposure and contrast, one button step each: brightness(1.1) contrast(1.1).
  await page.getByTestId('view-exposure-increase').click();
  await page.getByTestId('view-contrast-increase').click();
  const tone = (v: number): number =>
    Math.min(255, Math.max(0, (Math.min(255, v * 1.1) - 127.5) * 1.1 + 127.5));
  await expect
    .poll(() => mismatches(page, LANDSCAPE, (c) => rgb(tone(c.r), tone(c.g), tone(c.b))))
    .toEqual([]);
});

/** Steps the view through every rotation and flip with the toolbar. */
async function forEachOrientation(page: Page, check: (name: string) => Promise<void>) {
  for (const flip of ['none', 'h', 'hv', 'v'] as const) {
    // none -> h -> hv -> v, one button at a time.
    if (flip === 'h' || flip === 'v') await page.getByTestId('view-flip-h').click();
    if (flip === 'hv') await page.getByTestId('view-flip-v').click();
    for (const rotation of [0, 90, 180, 270]) {
      await check(`rotation ${rotation}, flip ${flip}`);
      await page.getByTestId('view-rotate-cw').click();
    }
  }
}

test('the image is drawn where annotations are mapped, in every rotation and flip', async ({
  page,
}) => {
  await openFromFilmstrip(page, 'landscape', { width: 1280, height: 800 });
  // A quarter turn does not refit the view, so zoom out until the whole image
  // is inside the cell either way round.
  await zoomToImageScale(page, { x: 640, y: 400 }, 0.4);
  await forEachOrientation(page, async (name) => {
    await expect.poll(() => mismatches(page, LANDSCAPE), { message: name }).toEqual([]);
  });
});

/**
 * How far, in CSS px, the white grid line through an image point is drawn from
 * where the overlay maps it, measured across the line on a screenshot: the
 * line's brightness-weighted centre against the mapped centre of its pixel
 * column (`across: 'x'`) or row.
 */
async function gridLineError(
  page: Page,
  line: { x: number; y: number },
  across: 'x' | 'y',
): Promise<number> {
  const step = across === 'x' ? { x: 1, y: 0 } : { x: 0, y: 1 };
  const centre = await imageToClient(page, line);
  const next = await imageToClient(page, { x: line.x + step.x, y: line.y + step.y });
  const length = Math.hypot(next.x - centre.x, next.y - centre.y);
  const direction = { x: (next.x - centre.x) / length, y: (next.y - centre.y) / length };
  // The view is only ever turned by quarters, so the line runs along one
  // screen axis: walk the other, one screen pixel at a time.
  const reach = Math.ceil(length) + 3;
  const pixels = Array.from({ length: 2 * reach + 1 }, (_, i) => ({
    x: Math.floor(centre.x) + 0.5 + Math.round(direction.x) * (i - reach),
    y: Math.floor(centre.y) + 0.5 + Math.round(direction.y) * (i - reach),
  }));
  const brightness = (await screenColours(page, pixels)).map((c) => c.r + c.g + c.b);
  const background = Math.max(brightness[0]!, brightness[brightness.length - 1]!) + 30;
  let weight = 0;
  let sum = 0;
  pixels.forEach((pixel, i) => {
    const w = Math.max(0, brightness[i]! - background);
    weight += w;
    sum += w * ((pixel.x - centre.x) * direction.x + (pixel.y - centre.y) * direction.y);
  });
  // No line there at all is a bigger error than any this can measure.
  return weight === 0 ? Infinity : Math.abs(sum / weight);
}

test('the far edges of a plain image are within half a pixel of their annotations', async ({
  page,
}) => {
  // Left to itself, OSD's canvas drawer stretches a tile by 1 CSS px, which
  // moves these lines 0.94 and 0.88 px (`prepareViewer`).
  await openFromFilmstrip(page, 'landscape', { width: 1280, height: 800 });
  // Four screen pixels to the image pixel, so a line's centre is well defined.
  await zoomToImageScale(page, { x: 1200.5, y: 700.5 }, 4);
  await forEachOrientation(page, async (name) => {
    const worst = async (): Promise<number> =>
      Math.max(
        await gridLineError(page, { x: 1200.5, y: 710 }, 'x'),
        await gridLineError(page, { x: 1210, y: 700.5 }, 'y'),
      );
    await expect.poll(worst, { message: name }).toBeLessThan(0.5);
  });
});

test('a tiled image past full size is drawn there too', async ({ page }) => {
  // Past 110% OSD draws several tiles through a second canvas, which it sizes
  // and places differently under rotation.
  await openFromFilmstrip(page, 'tiled', { width: 800, height: 600 });
  await zoomToImageScale(page, { x: 150, y: 150 }, 1.8);
  expect(
    await page.evaluate(() => {
      const el = document.querySelector('.openseadragon-canvas') as Element & {
        __osdViewer: { drawer: { sketchCanvas?: HTMLCanvasElement | null } };
      };
      return Boolean(el.__osdViewer.drawer.sketchCanvas);
    }),
    'the second canvas is in use',
  ).toBe(true);
  await forEachOrientation(page, async (name) => {
    await expect.poll(() => mismatches(page, TILED_ORIGIN), { message: name }).toEqual([]);
  });
});

test('a rotated tiled image fills the cell again after the cell was resized', async ({ page }) => {
  // OSD enlarges its second canvas for a rotated view only on the first turn.
  // A resize at 0 degrees shrinks it again, and the next turn then left both
  // sides of the cell blank (`prepareViewer`).
  await openFromFilmstrip(page, 'tiled', { width: 800, height: 600 });
  // Large enough that the image covers the cell whichever way it is turned.
  await zoomToImageScale(page, { x: 400, y: 300 }, 2.5);
  const wrong = async (): Promise<unknown> => {
    const client = await page.evaluate((points) => {
      const el = document.querySelector('.openseadragon-canvas') as Element & {
        __osdOverlay: { imageToScreen(p: { x: number; y: number }): { x: number; y: number } };
      };
      const { width, height } = el.getBoundingClientRect();
      const inside = points.map((point) => {
        const { x, y } = el.__osdOverlay.imageToScreen(point);
        return x > 5 && y > 5 && x < width - 5 && y < height - 5 ? x : null;
      });
      return { inside, width };
    }, TILED_EVERYWHERE);
    const across = client.inside.filter((x) => x !== null);
    // The points must reach both sides, where the blank was.
    if (Math.min(...across) > 100 || Math.max(...across) < client.width - 100) {
      return 'the sampled points do not span the cell';
    }
    return mismatches(
      page,
      TILED_EVERYWHERE.filter((_, i) => client.inside[i] !== null),
    );
  };
  await expect.poll(wrong, { message: 'as opened' }).toEqual([]);

  await page.getByTestId('view-rotate-cw').click();
  await expect.poll(wrong, { message: 'first turn' }).toEqual([]);
  await page.getByTestId('view-rotate-ccw').click();
  await expect.poll(wrong, { message: 'turned back' }).toEqual([]);

  const drawnWidth = (): Promise<number> =>
    page.evaluate(() => {
      const el = document.querySelector('.openseadragon-canvas') as Element & {
        __osdViewer: { drawer: { canvas: HTMLCanvasElement } };
      };
      return el.__osdViewer.drawer.canvas.width;
    });
  const before = await drawnWidth();
  await page.setViewportSize({ width: 1180, height: 700 });
  await expect.poll(drawnWidth, { message: 'OSD drew the new size' }).toBeLessThan(before);
  await expect.poll(wrong, { message: 'resized' }).toEqual([]);

  for (const turn of ['90', '180', '270']) {
    await page.getByTestId('view-rotate-cw').click();
    await expect.poll(wrong, { message: `${turn} degrees, after the resize` }).toEqual([]);
  }
  await page.getByTestId('view-flip-h').click();
  await expect.poll(wrong, { message: '270 degrees and flipped' }).toEqual([]);
});
