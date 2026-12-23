import type { Page } from '@playwright/test';
import { test, expect } from './helpers/fixtures.js';
import { clearAnnotations, readAnnotations } from './helpers/annotations.js';
import { fabricAlphaAt, imageToClient } from './helpers/viewer.js';

/**
 * A brush stroke whose tool is taken away with the button still down is
 * committed, not lost (#239). Each test paints part of a stroke, interrupts
 * it, and expects the pixels painted so far, before and after the release.
 */

const lastCanvas = (page: Page) => page.locator('canvas.upper-canvas').last();

/** Presses and drags 80 screen pixels in the given cell's canvas, and holds. */
async function beginStroke(page: Page, canvas = page.locator('canvas.upper-canvas').first()) {
  const box = await canvas.boundingBox();
  if (!box) throw new Error('canvas not found');
  const from = { x: box.x + box.width / 2 - 40, y: box.y + box.height / 2 };
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + 80, from.y, { steps: 8 });
  expect(await readAnnotations(page)).toHaveLength(0);
}

/** The one mask in state; the stroke is 80 screen pixels at a zoom of 1 or less. */
async function expectOneMask(page: Page) {
  await expect.poll(async () => (await readAnnotations(page)).length).toBe(1);
  const [mask] = await readAnnotations(page);
  expect(mask!.geometry.type).toBe('mask');
  expect(mask!.geometry.width!).toBeGreaterThanOrEqual(80);
  return mask!;
}

test.describe('A brush stroke interrupted mid-press', () => {
  const errors: string[] = [];

  test.beforeEach(async ({ page }) => {
    errors.length = 0;
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto('/');
    await page.waitForSelector('[data-testid="tool-navigate"]', { timeout: 10000 });
    await page.getByTestId('filmstrip-item-landscape').click();
    await page.getByRole('combobox').selectOption({ label: 'General' });
    await page.locator('canvas.upper-canvas').waitFor({ state: 'attached', timeout: 15000 });
    await page.waitForTimeout(1000);
  });

  test.afterEach(() => {
    expect(errors).toEqual([]);
  });

  /** Committed, on screen, and not committed again by the release. */
  async function expectKept(page: Page) {
    const mask = await expectOneMask(page);
    const { origin, width, height } = mask.geometry;
    const middle = { x: origin!.x + width! / 2, y: origin!.y + height! / 2 };
    // Mapped at each poll: a change of context resizes the toolbar, and with
    // it the viewer.
    await expect
      .poll(async () => {
        const at = await imageToClient(page, middle);
        return fabricAlphaAt(page, at.x, at.y);
      })
      .toBeGreaterThan(60);
    await page.mouse.up();
    await page.waitForTimeout(200);
    expect(await readAnnotations(page)).toEqual([mask]);
  }

  test('by a tool shortcut', async ({ page }) => {
    await page.getByTestId('tool-segmentationBrush').click();
    await beginStroke(page);
    await page.keyboard.press('v');
    await expectKept(page);
    await expect(page.getByTestId('brush-eraser')).toHaveCount(0);
  });

  test('by a toolbar button', async ({ page }) => {
    await page.getByTestId('tool-segmentationBrush').click();
    await beginStroke(page);
    // The mouse is busy painting: activated as another finger or assistive
    // technology would.
    await page.getByTestId('tool-rectangle').dispatchEvent('click');
    await expectKept(page);
  });

  test('by the context shortcut, to a context without the brush', async ({ page }) => {
    await page.getByTestId('tool-segmentationBrush').click();
    await page.getByTestId('display-ctx-ctx-3').check();
    await beginStroke(page);
    await page.keyboard.press(',');
    await expectKept(page);
    await expect(page.getByTestId('tool-segmentationBrush')).toHaveCount(0);
    const doc = await page.evaluate(() =>
      (
        window as unknown as { __osdTest: { serialize(): { contextId: string }[] } }
      ).__osdTest.serialize(),
    );
    expect(doc.map((a) => a.contextId)).toEqual(['ctx-3']);
  });

  test('while refining, by the context picker', async ({ page }) => {
    await page.getByTestId('tool-segmentationBrush').click();
    await beginStroke(page);
    await page.mouse.up();
    const first = await expectOneMask(page);

    const box = (await lastCanvas(page).boundingBox())!;
    const y = box.y + box.height / 2 + 60;
    await page.mouse.move(box.x + box.width / 2 - 40, y);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2 + 40, y, { steps: 8 });
    await page.getByRole('combobox').selectOption({ label: 'Fracture' });

    await expect
      .poll(async () => (await readAnnotations(page))[0]!.geometry.pixelCount!)
      .toBeGreaterThan(first.geometry.pixelCount! * 1.5);
    await page.mouse.up();
    expect(await readAnnotations(page)).toHaveLength(1);
  });

  test('by making another cell active', async ({ page }) => {
    await page.keyboard.press('=');
    await expect(page.getByTestId('grid-cell-1')).toBeVisible();
    await page.waitForTimeout(500);
    await page.getByTestId('tool-segmentationBrush').click();
    await beginStroke(page);
    await page.keyboard.press('2');
    await expect(page.getByTestId('grid-cell-1')).toHaveAttribute('data-active', 'true');
    await expectKept(page);
  });

  test('by a grid change that removes its cell', async ({ page }) => {
    await page.keyboard.press('=');
    await page.keyboard.press('2');
    await page.getByTestId('filmstrip-item-portrait').click();
    await expect(page.locator('canvas.upper-canvas')).toHaveCount(2);
    await page.waitForTimeout(1000);
    await page.getByTestId('tool-segmentationBrush').click();
    await beginStroke(page, lastCanvas(page));
    await page.keyboard.press('-');
    await expect(page.locator('canvas.upper-canvas')).toHaveCount(1);
    await expectOneMask(page);
    await page.mouse.up();

    // Back in the grid, the cell shows what was painted.
    await page.keyboard.press('=');
    await expect(page.locator('canvas.upper-canvas')).toHaveCount(2);
    await expectOneMask(page);
  });

  test('by clearing its cell', async ({ page }) => {
    await page.getByTestId('tool-segmentationBrush').click();
    await beginStroke(page);
    await page.getByTestId('filmstrip-clear-landscape').dispatchEvent('click');
    await expect(page.locator('canvas.upper-canvas')).toHaveCount(0);
    await expectOneMask(page);
    await page.mouse.up();
  });

  test('by another image in its cell', async ({ page }) => {
    await page.getByTestId('tool-segmentationBrush').click();
    await beginStroke(page);
    await page.getByTestId('filmstrip-thumb-portrait').dispatchEvent('click');
    await expectOneMask(page);
    await page.mouse.up();
    const images = await page.evaluate(() =>
      (window as unknown as { __osdTest: { serialize(): { imageId: string }[] } }).__osdTest
        .serialize()
        .map((a) => a.imageId),
    );
    expect(images).toEqual(['landscape']);
  });

  /** Imports `doc` with the mouse button still down on the image. */
  async function loadMidStroke(page: Page, doc: unknown, paint: () => Promise<void>) {
    await page.getByRole('button', { name: 'Import JSON', exact: true }).click();
    const input = page.getByPlaceholder('Paste exported JSON here...');
    await input.fill(JSON.stringify(doc));
    await paint();
    await page.getByRole('button', { name: 'Confirm', exact: true }).dispatchEvent('click');
    await expect(input).toHaveCount(0);
  }

  test('but not by another image once a document was loaded under it', async ({ page }) => {
    await page.getByTestId('tool-segmentationBrush').click();
    await loadMidStroke(page, [], () => beginStroke(page));
    await page.getByTestId('filmstrip-thumb-portrait').dispatchEvent('click');
    await page.mouse.up();
    await page.waitForTimeout(300);
    expect(await readAnnotations(page)).toHaveLength(0);
  });

  test('but not past the limit of one mask, filled by the document loaded', async ({ page }) => {
    await page.getByRole('combobox').selectOption({ label: 'Single mask' });
    await page.getByTestId('tool-segmentationBrush').click();
    await beginStroke(page);
    await page.mouse.up();
    const first = await expectOneMask(page);
    const doc = await page.evaluate(() =>
      (window as unknown as { __osdTest: { serialize(): unknown } }).__osdTest.serialize(),
    );
    // Emptied with the mask still selected, then its document loaded back
    // while a stroke is painting a new one.
    await clearAnnotations(page);
    await loadMidStroke(page, doc, () => beginStroke(page));
    await page.mouse.up();
    await page.waitForTimeout(300);
    expect((await readAnnotations(page)).map((a) => a.geometry)).toEqual([first.geometry]);
  });

  test('and not lost to its own document loaded back, released after', async ({ page }) => {
    await page.getByTestId('tool-segmentationBrush').click();
    await beginStroke(page);
    await page.mouse.up();
    const first = await expectOneMask(page);
    const doc = await page.evaluate(() =>
      (window as unknown as { __osdTest: { serialize(): unknown } }).__osdTest.serialize(),
    );

    const box = (await lastCanvas(page).boundingBox())!;
    const y = box.y + box.height / 2 + 60;
    await loadMidStroke(page, doc, async () => {
      await page.mouse.move(box.x + box.width / 2 - 40, y);
      await page.mouse.down();
      await page.mouse.move(box.x + box.width / 2 + 40, y, { steps: 8 });
    });
    await page.waitForTimeout(300);
    await page.mouse.up();
    await expect
      .poll(async () => (await readAnnotations(page))[0]!.geometry.pixelCount!)
      .toBeGreaterThan(first.geometry.pixelCount! * 1.5);
    expect(await readAnnotations(page)).toHaveLength(1);
  });

  test('but Escape still abandons it', async ({ page }) => {
    await page.getByTestId('tool-segmentationBrush').click();
    await beginStroke(page);
    await page.keyboard.press('Escape');
    await page.keyboard.press('v');
    await page.mouse.up();
    await page.waitForTimeout(200);
    expect(await readAnnotations(page)).toHaveLength(0);
  });
});
