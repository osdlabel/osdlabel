import type { Dialog, Page } from '@playwright/test';
import { encodeCanonical } from '@osdlabel/mask';
import { test, expect } from './helpers/fixtures.js';
import { importDocument, readAnnotations } from './helpers/annotations.js';
import {
  canvasLimitReport,
  emulateIosCanvasLimit,
  resetCanvasLimitReport,
  type CanvasLimitVariant,
} from './helpers/ios-canvas-limit.js';
import { colourDistance, screenColourAt, type Rgb } from './helpers/screen-colour.js';
import {
  fabricAlphaAt,
  imageToClient,
  openFromFilmstrip,
  zoomToImageScale,
  zoomToMaxAt,
} from './helpers/viewer.js';
import { waitForStableView } from './rectangle/helpers.js';

/**
 * The brush at whole-slide scale under iOS Safari's canvas limit (16,777,216
 * pixels a canvas, 4,096²), emulated in Chromium by
 * `helpers/ios-canvas-limit.ts`: a canvas past it draws blank, and in the
 * `'null'` variant has no 2D context at all. These turn the manual iPad checks
 * on `?largeImage` (a 100,000 x 80,000 synthetic image, id `large`) into specs.
 *
 * What is on screen is read from screenshots (`helpers/screen-colour.ts`), so a
 * canvas drawn blank shows as blank, whichever layer it is on.
 *
 * The mid-stroke tests here pin "I8": a mask whose box passes 4,096² once had
 * its live preview drawn on one canvas of the box's size or more, while the
 * committed mask was hidden for the stroke, so on iOS everything the stroke
 * covered went blank until the pointer lifted. The preview past the display
 * budget is now drawn from a display mip, as the committed mask is
 * (`rebuildPreview()` and `tools/preview-mip.ts` in `packages/fabric-annotations`),
 * so no canvas it asks for passes the limit. Each mid-stroke test shares its
 * setup with a sibling that checks the same stroke after lift.
 */

const LARGE = { width: 100_000, height: 80_000 } as const;

/** The largest brush radius the toolbar offers (`MAX_BRUSH_RADIUS`). */
const RADIUS = 512;

/** A colour this far from the untouched background is the mask's tint. */
const TINTED = 30;
/** A colour this close to the untouched background is no tint at all. */
const UNTINTED = 12;

type Point = { x: number; y: number };

/** Opens `?largeImage` on the synthetic image, in `context`. */
async function openLarge(page: Page, context: string): Promise<void> {
  await page.goto('/?largeImage');
  await page.waitForSelector('[data-testid="tool-navigate"]', { timeout: 10_000 });
  await openFromFilmstrip(page, 'large', LARGE);
  await page.getByRole('combobox').selectOption({ label: context });
  await page.locator('canvas.upper-canvas').waitFor({ state: 'attached', timeout: 15_000 });
}

async function takeBrush(page: Page, radius = RADIUS): Promise<void> {
  await page.getByTestId('tool-segmentationBrush').click();
  await page.getByTestId('brush-radius').fill(String(radius));
  await expect(page.getByTestId('brush-radius-value')).toHaveText(`${radius}px`);
  // The brush's controls can re-flow a wrapped toolbar and shrink the viewer,
  // which OSD answers by re-fitting the view on its next update; a stroke
  // placed through `imageToClient` before then lands elsewhere
  // (`segmentation-brush.spec.ts`, "coarsening on overflow").
  await waitForStableView(page);
}

/** Resolves once the page has drawn two more frames. */
function frames(page: Page): Promise<void> {
  return page.evaluate(
    () =>
      new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      ),
  );
}

/** The screen's colour at each image point, sampled one after the other. */
async function coloursAt(page: Page, points: readonly Point[]): Promise<Rgb[]> {
  const colours: Rgb[] = [];
  for (const point of points) {
    colours.push(await screenColourAt(page, await imageToClient(page, point)));
  }
  return colours;
}

/**
 * The screen's colour at each image point once the tiles there are in: two
 * samples in a row agree, and neither is the viewer's black before a tile.
 */
async function settledColours(page: Page, points: readonly Point[]): Promise<Rgb[]> {
  let previous: Rgb[] | null = null;
  await expect
    .poll(
      async () => {
        const now = await coloursAt(page, points);
        const drawn = now.every((c) => c.r + c.g + c.b > 150);
        const stable =
          previous !== null && now.every((c, i) => colourDistance(c, previous![i]!) < 2);
        previous = now;
        return drawn && stable;
      },
      { timeout: 20_000, intervals: [250], message: 'tiles did not settle' },
    )
    .toBe(true);
  return previous!;
}

/** Polls whether the screen at `point` is tinted relative to its untouched `background`. */
function expectTinted(page: Page, point: Point, background: Rgb, message: string, timeout = 3_000) {
  return expect
    .poll(async () => colourDistance((await coloursAt(page, [point]))[0]!, background) > TINTED, {
      timeout,
      message,
    })
    .toBe(true);
}

/**
 * Presses at image point `from` and drags to `to`, leaving the pointer down:
 * the stroke is still open when this returns, and its frame is drawn.
 */
async function pressAndDrag(page: Page, from: Point, to: Point, steps = 12): Promise<void> {
  const a = await imageToClient(page, from);
  const b = await imageToClient(page, to);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps });
  await frames(page);
}

/**
 * A document of solid masks on `large` in the General context, encoded with
 * the library's own canonical encoder rather than hand-written runs.
 */
function solidMasks(
  masks: readonly { id: string; box: Point & { width: number; height: number } }[],
) {
  return masks.map(({ id, box }) => ({
    id,
    imageId: 'large',
    contextId: 'ctx-3',
    toolType: 'segmentationBrush',
    geometry: {
      type: 'mask',
      origin: { x: box.x, y: box.y },
      width: box.width,
      height: box.height,
      pixelCount: box.width * box.height,
    },
    rawAnnotationData: {
      format: 'osdlabel-mask',
      data: encodeCanonical({
        cells: box,
        imageWidth: LARGE.width,
        imageHeight: LARGE.height,
        downsample: 1,
        data: new Uint8Array(box.width * box.height).fill(1),
      }),
    },
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  }));
}

/** 5,000², past the 16 Mi display budget: drawn from a display mip. */
const OVER_BUDGET = { x: 45_000, y: 35_000, width: 5_000, height: 5_000 } as const;
/** 3,800², under it: drawn in full. */
const UNDER_BUDGET = { x: 60_000, y: 30_000, width: 3_800, height: 3_800 } as const;

for (const variant of ['blank', 'null'] as const satisfies readonly CanvasLimitVariant[]) {
  test.describe(`iOS canvas limit, emulated (${variant} context)`, () => {
    test.beforeEach(async ({ page }) => {
      await emulateIosCanvasLimit(page, variant);
    });

    test.describe('a fresh stroke whose box passes 4,096²', () => {
      // (40,000, 30,000) to (45,000, 35,000) at radius 512: about 6,026² cells,
      // 36 Mi, past the 16 Mi a canvas draws and well within the 64 Mi cap.
      const from = { x: 40_000, y: 30_000 };
      const to = { x: 45_000, y: 35_000 };
      // Inside the first dab, up-left of the press: clear of the grid label
      // drawn at the bottom right of the (40,000, 30,000) intersection.
      const start = { x: 39_750, y: 29_750 };
      // Over 3,000 px from the stroke's path: never painted.
      const reference = { x: 39_750, y: 34_250 };

      async function begin(page: Page): Promise<Rgb[]> {
        await openLarge(page, 'General');
        // 20 image pixels a screen pixel: the stroke spans 250 screen pixels
        // and the brush 50, so the probe sits well inside the first dab.
        await zoomToImageScale(page, { x: 42_500, y: 32_500 }, 1 / 20);
        const background = await settledColours(page, [start, reference]);
        await takeBrush(page);
        await resetCanvasLimitReport(page);
        return background;
      }

      // I8: the preview past 4,096² was one over-limit canvas, so the stroke
      // went blank mid-stroke. It is drawn from a display mip now.
      test('stays visible while the pointer is down', async ({ page }) => {
        const [startBackground, referenceBackground] = await begin(page);
        await pressAndDrag(page, from, to);

        await expectTinted(
          page,
          start,
          startBackground!,
          'the start of the stroke is not visible mid-stroke',
        );
        // Untouched ground is unchanged: the probe saw the stroke, not a
        // repaint of the whole view.
        const [referenceNow] = await coloursAt(page, [reference]);
        expect(colourDistance(referenceNow!, referenceBackground!)).toBeLessThan(UNTINTED);
        const report = await canvasLimitReport(page);
        expect(report.overLimit, 'a canvas past 4,096² was needed').toEqual([]);
        await page.mouse.up();
      });

      test('is visible once lifted, and commits whole at full resolution', async ({ page }) => {
        const [startBackground, referenceBackground] = await begin(page);
        await pressAndDrag(page, from, to);
        await page.mouse.up();

        await expect.poll(async () => (await readAnnotations(page)).length).toBe(1);
        await expectTinted(page, start, startBackground!, 'the committed mask is not visible');
        const [referenceNow] = await coloursAt(page, [reference]);
        expect(colourDistance(referenceNow!, referenceBackground!)).toBeLessThan(UNTINTED);

        const [mask] = await readAnnotations(page);
        const g = mask!.geometry;
        expect(g.type).toBe('mask');
        // Absent: full resolution, never coarsened.
        expect(g.downsample).toBeUndefined();
        // Where it was pressed and released, to within a few screen pixels.
        const slack = 60;
        expect(Math.abs(g.origin!.x - (from.x - RADIUS))).toBeLessThanOrEqual(slack);
        expect(Math.abs(g.origin!.y - (from.y - RADIUS))).toBeLessThanOrEqual(slack);
        expect(Math.abs(g.width! - (to.x - from.x + 2 * RADIUS))).toBeLessThanOrEqual(2 * slack);
        expect(Math.abs(g.height! - (to.y - from.y + 2 * RADIUS))).toBeLessThanOrEqual(2 * slack);
      });
    });

    test('a stroke whose box stays under 4,096² stays visible while painting', async ({ page }) => {
      // The control for the expected failure above: about 3,026 x 2,526
      // cells, whose preview (margin included) fits the limit.
      const from = { x: 40_000, y: 30_000 };
      const to = { x: 42_000, y: 31_500 };
      const start = { x: 39_750, y: 29_750 };
      await openLarge(page, 'General');
      await zoomToImageScale(page, { x: 41_000, y: 30_750 }, 1 / 20);
      const [background] = await settledColours(page, [start]);
      await takeBrush(page);
      await resetCanvasLimitReport(page);

      await pressAndDrag(page, from, to);
      await expectTinted(page, start, background!, 'the start of the stroke is not visible');
      expect((await canvasLimitReport(page)).overLimit).toEqual([]);
      await page.mouse.up();

      await expect.poll(async () => (await readAnnotations(page)).length).toBe(1);
      await expectTinted(page, start, background!, 'the committed mask is not visible');
    });

    test.describe('erasing across an imported mask past the display budget', () => {
      // A horizontal band through the middle of the 5,000² mask, from outside
      // its left edge to outside its right one.
      const from = { x: 44_500, y: 37_500 };
      const to = { x: 50_500, y: 37_500 };
      // Inside the mask, 1,500 px above the band: never erased.
      const kept = { x: 46_000, y: 36_000 };
      // On the band, and clear of the measurement labels the dev app draws at
      // the mask's centre: erased.
      const erased = { x: 45_500, y: 37_500 };

      async function begin(page: Page): Promise<Rgb[]> {
        await openLarge(page, 'General');
        await zoomToImageScale(page, { x: 47_500, y: 37_500 }, 1 / 20);
        const background = await settledColours(page, [kept, erased]);
        await importDocument(page, solidMasks([{ id: 'over-budget', box: OVER_BUDGET }]));
        // Drawn from its display mip, so it shows under the limit before any
        // stroke.
        await expectTinted(page, kept, background[0]!, 'the imported mask is not visible');
        // Selected, so the brush refines it.
        await page.getByTestId('tool-select').click();
        const click = await imageToClient(page, kept);
        await page.mouse.click(click.x, click.y);
        await takeBrush(page);
        await resetCanvasLimitReport(page);
        await page.keyboard.down('Alt');
        return background;
      }

      // I8: the committed mask is hidden for the stroke, and its preview was
      // one 5,000²-plus canvas, so the whole mask went blank mid-stroke. It is
      // drawn from a display mip now.
      test('keeps the mask visible while the pointer is down', async ({ page }) => {
        const [keptBackground] = await begin(page);
        await pressAndDrag(page, from, to);

        await expectTinted(page, kept, keptBackground!, 'the mask is not visible mid-stroke');
        expect(
          (await canvasLimitReport(page)).overLimit,
          'a canvas past 4,096² was needed',
        ).toEqual([]);
        await page.mouse.up();
        await page.keyboard.up('Alt');
      });

      test('shows the refined mask once lifted, still at full resolution', async ({ page }) => {
        const [keptBackground, erasedBackground] = await begin(page);
        await pressAndDrag(page, from, to);
        await page.mouse.up();
        await page.keyboard.up('Alt');

        await expectTinted(page, kept, keptBackground!, 'the refined mask is not visible');
        await expect
          .poll(async () =>
            colourDistance((await coloursAt(page, [erased]))[0]!, erasedBackground!),
          )
          .toBeLessThan(UNTINTED);

        const masks = await readAnnotations(page);
        expect(masks).toHaveLength(1);
        const g = masks[0]!.geometry;
        // The band crossed the whole mask, so its box is unchanged.
        expect(g.origin).toEqual({ x: OVER_BUDGET.x, y: OVER_BUDGET.y });
        expect(g.width).toBe(OVER_BUDGET.width);
        expect(g.height).toBe(OVER_BUDGET.height);
        expect(g.downsample).toBeUndefined();
        // About 1,024 rows erased of 5,000.
        const full = OVER_BUDGET.width * OVER_BUDGET.height;
        expect(g.pixelCount!).toBeLessThan(full - 900 * OVER_BUDGET.width);
        expect(g.pixelCount!).toBeGreaterThan(full - 1_100 * OVER_BUDGET.width);
      });
    });

    test.describe('visible after every step of the stroke (I8)', () => {
      /**
       * Drags from `from` to `to` in `steps` moves, and after each one reads
       * the Fabric canvas at every probe: the image points that must be drawn
       * by then. Returns where each probe was blank.
       */
      async function stepAndProbe(
        page: Page,
        from: Point,
        to: Point,
        steps: number,
        probes: (p: Point) => readonly Point[],
      ): Promise<string[]> {
        const blank: string[] = [];
        const a = await imageToClient(page, from);
        await page.mouse.move(a.x, a.y);
        await page.mouse.down();
        for (let i = 1; i <= steps; i++) {
          const p = {
            x: Math.round(from.x + ((to.x - from.x) * i) / steps),
            y: Math.round(from.y + ((to.y - from.y) * i) / steps),
          };
          const c = await imageToClient(page, p);
          await page.mouse.move(c.x, c.y);
          await frames(page);
          for (const probe of probes(p)) {
            const client = await imageToClient(page, probe);
            if ((await fabricAlphaAt(page, client.x, client.y)) === 0) {
              blank.push(`(${probe.x}, ${probe.y}) with the pointer at (${p.x}, ${p.y})`);
            }
          }
        }
        await page.mouse.up();
        return blank;
      }

      test('a fresh stroke past 4,096² (L6 b)', async ({ page }) => {
        // The stroke the iPad blanked at about (44,000, 34,000): its preview
        // passed 4,096² near (43,000, 33,000) and reached 8,688 x 8,598.
        const from = { x: 40_000, y: 30_000 };
        const to = { x: 45_000, y: 35_000 };
        const start = { x: 39_750, y: 29_750 };
        await openLarge(page, 'General');
        await zoomToImageScale(page, { x: 42_500, y: 32_500 }, 1 / 20);
        await takeBrush(page);
        await resetCanvasLimitReport(page);

        // The start, and the pointer's own dab, a quarter radius behind it.
        const blank = await stepAndProbe(page, from, to, 40, (p) => [
          start,
          { x: p.x - RADIUS / 4, y: p.y - RADIUS / 4 },
        ]);
        expect(blank, 'the stroke was blank').toEqual([]);
        expect((await canvasLimitReport(page)).overLimit, 'a canvas past 4,096²').toEqual([]);
        await expect.poll(async () => (await readAnnotations(page)).length).toBe(1);
      });

      test('refining an imported mask past the display budget (L7)', async ({ page }) => {
        // From inside the 5,000² mask out past its bottom-right corner: the
        // mask, hidden for the stroke, must stay drawn by the preview, and so
        // must the new paint outside it.
        const from = { x: 48_000, y: 38_000 };
        const to = { x: 52_000, y: 41_500 };
        // Inside the mask, far from the stroke.
        const kept = { x: 46_000, y: 36_000 };
        await openLarge(page, 'General');
        await zoomToImageScale(page, { x: 48_500, y: 38_500 }, 1 / 20);
        await importDocument(page, solidMasks([{ id: 'over-budget', box: OVER_BUDGET }]));
        await expect
          .poll(async () => {
            const c = await imageToClient(page, kept);
            return fabricAlphaAt(page, c.x, c.y);
          })
          .toBeGreaterThan(0);
        await page.getByTestId('tool-select').click();
        const click = await imageToClient(page, kept);
        await page.mouse.click(click.x, click.y);
        await takeBrush(page);
        await resetCanvasLimitReport(page);

        const blank = await stepAndProbe(page, from, to, 32, (p) => [
          kept,
          { x: p.x - RADIUS / 4, y: p.y - RADIUS / 4 },
        ]);
        expect(blank, 'the mask or the stroke was blank').toEqual([]);
        expect((await canvasLimitReport(page)).overLimit, 'a canvas past 4,096²').toEqual([]);

        // Committed into the same mask, at full resolution, grown past its box.
        await expect
          .poll(async () => {
            const masks = await readAnnotations(page);
            return masks.length === 1 ? masks[0]!.geometry.width : 0;
          })
          .toBeGreaterThan(OVER_BUDGET.width);
        const g = (await readAnnotations(page))[0]!.geometry;
        expect(g.downsample).toBeUndefined();
        expect(g.origin).toEqual({ x: OVER_BUDGET.x, y: OVER_BUDGET.y });
      });
    });

    test('masks over and under the display budget draw at all four corners at max zoom, and export unchanged', async ({
      page,
    }) => {
      await openLarge(page, 'General');
      const doc = solidMasks([
        { id: 'over-budget', box: OVER_BUDGET },
        { id: 'under-budget', box: UNDER_BUDGET },
      ]);
      await resetCanvasLimitReport(page);
      await importDocument(page, doc);

      // A quarter-millimetre on screen at max zoom: 0.4 CSS px an image pixel,
      // so 25 image pixels is 10 CSS pixels in from each edge, or out.
      const inset = 25;
      for (const box of [OVER_BUDGET, UNDER_BUDGET]) {
        const corners = [
          { x: box.x, y: box.y, sx: 1, sy: 1 },
          { x: box.x + box.width, y: box.y, sx: -1, sy: 1 },
          { x: box.x, y: box.y + box.height, sx: 1, sy: -1 },
          { x: box.x + box.width, y: box.y + box.height, sx: -1, sy: -1 },
        ];
        for (const c of corners) {
          await zoomToMaxAt(page, c);
          const label = `${box.width}² mask, corner (${c.x}, ${c.y})`;
          const alphaAt = async (p: Point) => {
            const client = await imageToClient(page, p);
            return fabricAlphaAt(page, client.x, client.y);
          };
          const inside = { x: c.x + c.sx * inset, y: c.y + c.sy * inset };
          const outside = { x: c.x - c.sx * inset, y: c.y - c.sy * inset };
          await expect
            .poll(() => alphaAt(inside), { message: `${label}: inside` })
            .toBeGreaterThan(60);
          expect(await alphaAt(outside), `${label}: outside`).toBe(0);
        }
      }
      // Neither needed a canvas past the limit to draw.
      expect((await canvasLimitReport(page)).overLimit).toEqual([]);

      // Drawing from a mip never touches the stored mask.
      await page.getByRole('button', { name: 'Export JSON', exact: true }).click();
      const exported = JSON.parse(await page.getByTestId('exported-json').inputValue()) as {
        id: string;
        geometry: unknown;
        rawAnnotationData: unknown;
      }[];
      expect(exported).toHaveLength(2);
      for (const original of doc) {
        const out = exported.find((a) => a.id === original.id);
        expect(out, original.id).toBeDefined();
        expect(out!.geometry).toEqual(original.geometry);
        expect(out!.rawAnnotationData).toEqual(original.rawAnnotationData);
      }
    });
  });
}

for (const variant of ['blank', 'null'] as const satisfies readonly CanvasLimitVariant[]) {
  test.describe(`WebKit's total canvas memory, emulated (${variant} context)`, () => {
    // 384 MB of RGBA, the total iOS Safari has reported refusing past, and
    // 8,192² a canvas, the iOS simulator's limit (`apps/ios-sim/README.md`):
    // a per-canvas limit this stroke's previews stay under until it ends
    // (they reach 7,150² by (44,000, 34,000)), so only the total is tested.
    test.beforeEach(async ({ page }) => {
      await emulateIosCanvasLimit(page, variant, {
        limit: 8_192 * 8_192,
        totalPixels: (384 * 1024 * 1024) / 4,
      });
    });

    test('a stroke past 4,096² never goes blank while the pointer is down', async ({ page }) => {
      // L6 on the iPad: the stroke flashed out and back near (43,100, 33,100),
      // where the preview is rebuilt six times in a few hundred image pixels
      // (four 4,096² canvases, then 5,882²). Each replaced canvas held its
      // memory until collected, about 160 Mpx by then; the swap to a canvas
      // refused for it blanked the whole stroke until the next growth.
      const from = { x: 40_000, y: 30_000 };
      const start = { x: 39_750, y: 29_750 };
      const steps = 90;
      await openLarge(page, 'General');
      await zoomToImageScale(page, { x: 42_500, y: 32_500 }, 1 / 20);
      await takeBrush(page);
      await resetCanvasLimitReport(page);

      const a = await imageToClient(page, from);
      await page.mouse.move(a.x, a.y);
      await page.mouse.down();
      const blank: string[] = [];
      for (let i = 1; i <= steps; i++) {
        const p = { x: from.x + 50 * i, y: from.y + 50 * i };
        const c = await imageToClient(page, p);
        await page.mouse.move(c.x, c.y);
        await frames(page);
        const probe = await imageToClient(page, start);
        if ((await fabricAlphaAt(page, probe.x, probe.y)) === 0) blank.push(`(${p.x}, ${p.y})`);
      }
      await page.mouse.up();
      expect(blank, 'the stroke was blank with the pointer at').toEqual([]);
      expect(
        (await canvasLimitReport(page)).overLimit.filter((c) => c.via !== 'budget'),
        'a canvas past 8,192² was needed',
      ).toEqual([]);
    });
  });
}

test.describe('a stroke longer than a canvas side, zoomed far out', () => {
  // (30,000, 40,000) to (70,000, 40,000) at radius 128: about 40,256 x 257
  // cells, 10 M, inside the 16 Mi display budget but past the 32,767 pixels a
  // canvas side may have in Firefox. The committed mask's renderer draws it
  // from its half-resolution display mip, so the live preview does too; the
  // stroke used to be refused ("Stroke too large") at the press of a long
  // drag on a whole-slide image.
  const from = { x: 30_000, y: 40_000 };
  const to = { x: 70_000, y: 40_000 };
  const radius = 128;

  /** Records the longest side any canvas on the page is given. */
  async function recordCanvasSides(page: Page): Promise<void> {
    await page.addInitScript(() => {
      const record = { longest: 0 };
      (window as unknown as { __canvasSides: typeof record }).__canvasSides = record;
      for (const key of ['width', 'height'] as const) {
        const descriptor = Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, key)!;
        Object.defineProperty(HTMLCanvasElement.prototype, key, {
          ...descriptor,
          set(this: HTMLCanvasElement, value: number) {
            record.longest = Math.max(record.longest, value);
            descriptor.set!.call(this, value);
          },
        });
      }
    });
  }

  const longestCanvasSide = (page: Page) =>
    page.evaluate(
      () => (window as unknown as { __canvasSides: { longest: number } }).__canvasSides.longest,
    );

  test('is drawn from a display mip while painting, and commits whole', async ({ page }) => {
    const dialogs: string[] = [];
    page.on('dialog', (dialog: Dialog) => {
      dialogs.push(dialog.message());
      void dialog.dismiss();
    });
    await recordCanvasSides(page);
    await openLarge(page, 'General');
    // 60 image pixels a screen pixel: the drag spans about 667 screen pixels,
    // and the stroke is about 4 thick.
    await zoomToImageScale(page, { x: 50_000, y: 40_000 }, 1 / 60);
    await takeBrush(page, radius);

    await pressAndDrag(page, from, to, 20);
    // The start of the stroke is drawn while the pointer is down.
    const start = await imageToClient(page, { x: from.x + 300, y: from.y });
    await expect.poll(() => fabricAlphaAt(page, start.x, start.y)).toBeGreaterThan(0);
    expect(dialogs).toEqual([]);
    await page.mouse.up();

    await expect.poll(async () => (await readAnnotations(page)).length).toBe(1);
    expect(dialogs).toEqual([]);
    const g = (await readAnnotations(page))[0]!.geometry;
    // Stored at full resolution and full length: only the drawing is coarser.
    expect(g.downsample).toBeUndefined();
    expect(g.width!).toBeGreaterThan(32_767);
    // Drawn once committed, at both ends.
    for (const x of [from.x + 300, to.x - 300]) {
      const client = await imageToClient(page, { x, y: from.y });
      await expect
        .poll(() => fabricAlphaAt(page, client.x, client.y), { message: `at x = ${x}` })
        .toBeGreaterThan(0);
    }
    // No canvas, preview or committed, was given a side past the limit.
    expect(await longestCanvasSide(page)).toBeLessThanOrEqual(32_767);
  });
});

test.describe('a stroke past the 64 Mi cell cap on the large image', () => {
  // (40,000, 30,000) to (55,000, 45,000) at radius 512: about 16,026² cells,
  // 245 Mi at full resolution, 61 Mi at downsample 2.
  const from = { x: 40_000, y: 30_000 };
  const to = { x: 55_000, y: 45_000 };

  async function paint(page: Page): Promise<void> {
    await takeBrush(page);
    const a = await imageToClient(page, from);
    const b = await imageToClient(page, to);
    await page.mouse.move(a.x, a.y);
    await page.mouse.down();
    await page.mouse.move(b.x, b.y, { steps: 30 });
    await page.mouse.up();
  }

  test('is refused with the capacity alert where the context does not coarsen', async ({
    page,
  }) => {
    const dialogs: string[] = [];
    page.on('dialog', (dialog: Dialog) => {
      dialogs.push(dialog.message());
      void dialog.dismiss();
    });
    await openLarge(page, 'General');
    await paint(page);

    await expect.poll(() => dialogs.length).toBe(1);
    expect(dialogs[0]).toMatch(/^Stroke too large: Mask would need \d+ cells at downsample 1/);
    await frames(page);
    expect(await readAnnotations(page)).toHaveLength(0);
    await expect(page.getByTestId('brush-coarsen-notice')).toHaveCount(0);
  });

  test('commits at downsample 2 where the context coarsens, and says so', async ({ page }) => {
    // Each of the stroke's 30 moves re-grids and repaints a box of up to
    // 16,026² image pixels. Measured alone on the Mac this was triaged on,
    // the test takes about 15s in Chromium and 22s in WebKit (the moves alone
    // 9s and 17s), so the default 30s leaves no headroom once other workers
    // share the machine: it timed out mid-stroke in WebKit under a parallel
    // run, and in Chromium with both engines in one worker pool (as in CI) on
    // a busy machine. Nothing here is a speed assertion: give it the time.
    test.slow();
    const dialogs: string[] = [];
    page.on('dialog', (dialog: Dialog) => {
      dialogs.push(dialog.message());
      void dialog.dismiss();
    });
    await openLarge(page, 'Brush (coarsen)');
    await paint(page);

    await expect
      .poll(async () => (await readAnnotations(page)).length, { timeout: 15_000 })
      .toBe(1);
    expect(dialogs).toEqual([]);
    const g = (await readAnnotations(page))[0]!.geometry;
    expect(g.downsample).toBe(2);
    // On the 2-pixel grid, where the stroke went.
    expect(g.origin!.x % 2).toBe(0);
    expect(g.origin!.y % 2).toBe(0);
    const slack = 300;
    expect(Math.abs(g.origin!.x - (from.x - RADIUS))).toBeLessThanOrEqual(slack);
    expect(Math.abs(g.width! - (to.x - from.x + 2 * RADIUS))).toBeLessThanOrEqual(2 * slack);
    await expect(page.getByTestId('brush-coarsen-notice')).toHaveText(
      'The mask was coarsened from 1x to 2x to fit its cap.',
    );
  });
});
