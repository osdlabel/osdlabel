import type { Page } from '@playwright/test';
import { test, expect } from './helpers/fixtures.js';

/**
 * `getInitialCellTransform` (#256), on the stock-layout page.
 *
 * `annotator.html?initialTransform=on` gives the portrait image a stored
 * orientation of 90° flipped left-to-right and the landscape image none.
 * Assigning an image through the filmstrip starts its cell there, and both the
 * reset button and the reset shortcut return to it rather than to the default,
 * and the reset button is offered only while the cell differs from it. Without the parameter the page keeps the defaults, which the last test pins.
 */

interface ViewState {
  readonly rotation: number;
  readonly flipped: boolean;
}

/** The OSD viewport's rotation and flip, through the `testMode` hook. */
const readView = (page: Page): Promise<ViewState | null> =>
  page.evaluate(() => {
    const el = document.querySelector('.openseadragon-canvas') as
      | (Element & {
          __osdViewer?: {
            isOpen?: () => boolean;
            viewport?: { getRotation: () => number; getFlip: () => boolean };
          };
        })
      | null;
    const viewer = el?.__osdViewer;
    if (!viewer?.viewport || viewer.isOpen?.() !== true) return null;
    return { rotation: viewer.viewport.getRotation(), flipped: viewer.viewport.getFlip() };
  });

const STORED: ViewState = { rotation: 90, flipped: true };
const DEFAULT: ViewState = { rotation: 0, flipped: false };

async function open(page: Page, query: string): Promise<void> {
  await page.goto(`/annotator.html?width=900${query}`);
  await page.getByTestId('annotator-root').waitFor({ state: 'visible', timeout: 10000 });
  await page.getByTestId('filmstrip-thumb-portrait').waitFor({ state: 'visible' });
}

async function assign(page: Page, image: 'portrait' | 'landscape'): Promise<void> {
  await page.getByTestId(`filmstrip-thumb-${image}`).click();
  await expect(page.getByTestId(`filmstrip-item-${image}`)).toHaveAttribute(
    'data-assignment',
    'active',
  );
}

test.describe('getInitialCellTransform (#256)', () => {
  test.beforeEach(async ({ page }) => {
    await open(page, '&initialTransform=on');
  });

  test('a cell given the image starts at its stored orientation', async ({ page }) => {
    await assign(page, 'portrait');
    await expect.poll(() => readView(page)).toEqual(STORED);
    // The toolbar reads the same state the viewer does.
    await expect(page.getByTestId('view-flip-h')).toHaveCSS(
      'background-color',
      'rgb(33, 150, 243)',
    );
  });

  test('an image with no stored orientation starts at the default', async ({ page }) => {
    await assign(page, 'portrait');
    await expect.poll(() => readView(page)).toEqual(STORED);

    await assign(page, 'landscape');
    await expect.poll(() => readView(page)).toEqual(DEFAULT);
  });

  test('the reset button returns to the stored orientation', async ({ page }) => {
    await assign(page, 'portrait');
    await expect.poll(() => readView(page)).toEqual(STORED);

    await page.getByTestId('view-rotate-cw').click();
    await page.getByTestId('view-flip-h').click();
    await expect.poll(() => readView(page)).toEqual({ rotation: 180, flipped: false });

    await page.getByTestId('view-reset').click();
    await expect.poll(() => readView(page)).toEqual(STORED);
  });

  test('the reset button is offered only while the cell differs from its stored orientation', async ({
    page,
  }) => {
    await assign(page, 'portrait');
    await expect.poll(() => readView(page)).toEqual(STORED);
    // Already where a reset would take it.
    await expect(page.getByTestId('view-reset')).toBeHidden();

    await page.getByTestId('view-rotate-cw').click();
    await expect.poll(() => readView(page)).toEqual({ rotation: 180, flipped: true });
    await expect(page.getByTestId('view-reset')).toBeVisible();

    await page.getByTestId('view-reset').click();
    await expect.poll(() => readView(page)).toEqual(STORED);
    await expect(page.getByTestId('view-reset')).toBeHidden();
  });

  test('the reset shortcut returns to the stored orientation', async ({ page }) => {
    await assign(page, 'portrait');
    await expect.poll(() => readView(page)).toEqual(STORED);

    await page.keyboard.press('Shift+R');
    await expect.poll(() => readView(page)).toEqual({ rotation: 180, flipped: true });

    await page.keyboard.press('Shift+0');
    await expect.poll(() => readView(page)).toEqual(STORED);
  });
});

test('without getInitialCellTransform every image starts at, and resets to, the default', async ({
  page,
}) => {
  await open(page, '');
  await assign(page, 'portrait');
  await expect.poll(() => readView(page)).toEqual(DEFAULT);

  await page.getByTestId('view-rotate-cw').click();
  await expect.poll(() => readView(page)).toEqual({ rotation: 90, flipped: false });
  await page.getByTestId('view-reset').click();
  await expect.poll(() => readView(page)).toEqual(DEFAULT);
});
