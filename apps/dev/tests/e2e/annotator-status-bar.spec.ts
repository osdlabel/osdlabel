import type { Page } from '@playwright/test';
import { test, expect } from './helpers/fixtures.js';

/**
 * `<Annotator showStatusBar={false}>` and `contextLabel` (#250), on the
 * stock-layout page.
 *
 * `annotator.html?statusBar=hidden` passes `showStatusBar={false}` and
 * `?contextLabel=<word>` passes `contextLabel`; without them the page keeps the
 * defaults, so the loads below differ only in those props.
 */

/** The row holding the filmstrip and the grid: the root's second child. */
const MAIN_AREA = '[data-testid="annotator-root"] > div:nth-child(2)';

async function open(page: Page, query: string): Promise<void> {
  await page.goto(`/annotator.html?width=900${query}`);
  await page.getByTestId('annotator-root').waitFor({ state: 'visible', timeout: 10000 });
  await page.getByTestId('tool-navigate').waitFor({ state: 'visible' });
}

const heightOf = async (page: Page, selector: string): Promise<number> => {
  const box = await page.locator(selector).boundingBox();
  if (!box) throw new Error(`${selector} has no layout box`);
  return box.height;
};

test('the status bar shows by default', async ({ page }) => {
  await open(page, '');
  await expect(page.getByTestId('status-tool')).toBeVisible();
  await expect(page.getByTestId('status-context')).toBeVisible();
});

test('showStatusBar={false} leaves the bar out and gives its height to the viewer', async ({
  page,
}) => {
  await open(page, '');
  const shownMain = await heightOf(page, MAIN_AREA);
  // The bar is the root's last child; measure it rather than assume a height.
  const bar = page.getByTestId('status-tool').locator('..');
  const barBox = await bar.boundingBox();
  expect(barBox).not.toBeNull();
  const barHeight = barBox!.height;
  expect(barHeight).toBeGreaterThan(0);
  const rootHeight = await heightOf(page, '[data-testid="annotator-root"]');

  await open(page, '&statusBar=hidden');
  await expect(page.getByTestId('status-tool')).toHaveCount(0);
  await expect(page.getByTestId('status-context')).toHaveCount(0);
  await expect(page.getByTestId('status-count')).toHaveCount(0);

  // The root keeps its size; the main area grows by exactly the bar's height.
  expect(await heightOf(page, '[data-testid="annotator-root"]')).toBeCloseTo(rootHeight, 0);
  const hiddenMain = await heightOf(page, MAIN_AREA);
  expect(Math.abs(hiddenMain - (shownMain + barHeight))).toBeLessThanOrEqual(1);
});

test('keyboard shortcuts and context cycling work with the status bar hidden', async ({ page }) => {
  await open(page, '&statusBar=hidden');
  await expect(page.getByTestId('status-tool')).toHaveCount(0);

  // Drawing tools are disabled until the active cell shows an image.
  await page.getByTestId('filmstrip-item-landscape').click();

  // The status bar is gone, so read the toolbar: the active tool's button is
  // bold (as `keyboard.spec.ts` checks), and the context switcher's value.
  const rectangle = page.getByTestId('tool-rectangle');
  await expect(rectangle).toBeEnabled({ timeout: 10000 });
  await expect(rectangle).toHaveCSS('font-weight', '400');
  await page.keyboard.press('r');
  await expect(rectangle).toHaveCSS('font-weight', '700');
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('tool-navigate')).toHaveCSS('font-weight', '700');

  const switcher = page.getByRole('combobox');
  await expect(switcher).toHaveValue('general');
  await page.keyboard.press('.');
  await expect(switcher).toHaveValue('review');
  await page.keyboard.press(',');
  await expect(switcher).toHaveValue('general');
});

/** The context switcher's label: the text beside its `<select>`. */
const switcherLabel = (page: Page) =>
  page.getByRole('combobox').evaluate((el) => el.previousElementSibling?.textContent ?? null);

test('the context wording defaults to "Context"', async ({ page }) => {
  await open(page, '');
  await expect(page.getByTestId('status-context')).toHaveText('Context: General');
  expect(await switcherLabel(page)).toBe('Context:');
});

test('contextLabel relabels the status bar and the context switcher', async ({ page }) => {
  await open(page, '&contextLabel=Task');
  await expect(page.getByTestId('status-context')).toHaveText('Task: General');
  expect(await switcherLabel(page)).toBe('Task:');
});
