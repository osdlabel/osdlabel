import type { Page } from '@playwright/test';
import { test, expect } from './helpers/fixtures.js';
import { selectedAnnotationId } from './helpers/selection.js';

/*
 * What the canvas marks as selected is what the state names, whoever changed it:
 * a click, the host's own list, or Escape. Delete used to go by the mark, which
 * stayed on the annotation the user had last had hold of.
 */

type OsdTestWindow = Window & {
  readonly __osdTest: {
    serialize(): { readonly id: string }[];
    selectAnnotation(id: string | null): void;
  };
};
const storedIds = (page: Page): Promise<string[]> =>
  page.evaluate(() => (window as unknown as OsdTestWindow).__osdTest.serialize().map((a) => a.id));
const hostSelects = (page: Page, id: string | null): Promise<void> =>
  page.evaluate((to) => (window as unknown as OsdTestWindow).__osdTest.selectAnnotation(to), id);

test.describe('The canvas marks what the state has selected', () => {
  let first: string;
  let second: string;
  let at: (x: number, y: number) => [number, number];

  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    const canvas = page.locator('canvas.upper-canvas');
    await canvas.waitFor({ state: 'attached', timeout: 15000 });
    await page.waitForTimeout(1000);
    const box = await canvas.boundingBox();
    if (!box) throw new Error('canvas not found');
    at = (x, y) => [box.x + x, box.y + y];
    const draw = async (x: number) => {
      await page.getByTestId('tool-rectangle').click();
      await page.mouse.move(...at(x, 100));
      await page.mouse.down();
      await page.mouse.move(...at(x + 80, 180), { steps: 5 });
      await page.mouse.up();
      await page.waitForTimeout(300);
    };
    await draw(100);
    await draw(250);
    [first, second] = (await storedIds(page)) as [string, string];
    await page.getByTestId('tool-select').click();
    // Drags the first, which the rebuild it causes leaves selected.
    await page.mouse.move(...at(140, 140));
    await page.mouse.down();
    await page.mouse.move(...at(140, 200), { steps: 5 });
    await page.mouse.up();
    await expect.poll(() => selectedAnnotationId(page)).toBe(first);
  });

  test('Delete deletes the one the host selected, not the one last dragged', async ({ page }) => {
    await hostSelects(page, second);
    await expect.poll(() => selectedAnnotationId(page)).toBe(second);
    await page.keyboard.press('Delete');
    await expect.poll(() => storedIds(page)).toEqual([first]);
  });

  test('Delete deletes nothing after Escape', async ({ page }) => {
    await page.keyboard.press('Escape');
    await expect.poll(() => selectedAnnotationId(page)).toBeNull();
    await page.keyboard.press('Delete');
    await page.waitForTimeout(300);
    expect(await storedIds(page)).toEqual([first, second]);
  });

  test('a press on empty canvas ends the user’s selection, and leaves the host’s', async ({
    page,
  }) => {
    await hostSelects(page, second);
    await expect.poll(() => selectedAnnotationId(page)).toBe(second);
    await page.mouse.click(...at(400, 350));
    await page.waitForTimeout(300);
    expect(await selectedAnnotationId(page)).toBe(second);

    await page.mouse.click(...at(290, 140));
    await page.mouse.click(...at(400, 350));
    await expect.poll(() => selectedAnnotationId(page)).toBeNull();
    await page.keyboard.press('Delete');
    await page.waitForTimeout(300);
    expect(await storedIds(page)).toEqual([first, second]);
  });
});

test('at the limit of masks, a stray press does not take the brush away', async ({ page }) => {
  await page.goto('/');
  const canvas = page.locator('canvas.upper-canvas');
  await canvas.waitFor({ state: 'attached', timeout: 15000 });
  await page.waitForTimeout(1000);
  // One mask per image: the brush is usable then only while that mask is selected.
  await page.locator('select').selectOption({ label: 'Single mask' });
  const brush = page.getByTestId('tool-segmentationBrush');
  const box = await canvas.boundingBox();
  if (!box) throw new Error('canvas not found');
  const stroke = async (x: number) => {
    await brush.click();
    await page.mouse.move(box.x + x, box.y + 150);
    await page.mouse.down();
    await page.mouse.move(box.x + x + 60, box.y + 150, { steps: 5 });
    await page.mouse.up();
    await page.waitForTimeout(400);
  };
  const width = () =>
    page.evaluate(() => {
      const all = (window as unknown as OsdTestWindow).__osdTest.serialize() as unknown as {
        readonly geometry: { readonly width: number };
      }[];
      return all.map((a) => Math.round(a.geometry.width));
    });
  await stroke(150);
  const [painted] = await width();
  expect(painted).toBeGreaterThan(0);
  const [id] = await storedIds(page);

  await page.getByTestId('tool-select').click();
  await page.mouse.click(box.x + 400, box.y + 350);
  await page.waitForTimeout(300);
  await expect(brush).toBeEnabled();
  await stroke(210);
  expect(await storedIds(page)).toEqual([id]);
  expect((await width())[0]).toBeGreaterThan(painted!);
});
