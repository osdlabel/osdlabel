import type { Page } from '@playwright/test';
import type { HostStateReadout } from '../../src/host-store-harness.js';
import { test, expect } from './helpers/fixtures.js';
import { selectedAnnotationId } from './helpers/selection.js';
import { imageToClient } from './helpers/viewer.js';

/**
 * A store the host creates and owns (#229), on `host-store.html`: an
 * `<Annotator>` that unmounts and mounts again on the same store, beside
 * controls of the page's own that read and write the store.
 */

const readState = async (page: Page): Promise<HostStateReadout> =>
  JSON.parse((await page.getByTestId('host-state').textContent()) ?? '') as HostStateReadout;

/** Ids drawn on the first cell's canvas, and its viewer's rotation; `null` until it has opened. */
const readCell = (page: Page) =>
  page.evaluate(() => {
    const el = document.querySelector('.openseadragon-canvas') as
      | (Element & {
          __osdOverlay?: { canvas: { getObjects(): { id?: string }[] } };
          __osdViewer?: { isOpen(): boolean; viewport: { getRotation(): number } };
        })
      | null;
    if (!el?.__osdOverlay || !el.__osdViewer?.isOpen()) return null;
    return {
      drawn: el.__osdOverlay.canvas.getObjects().flatMap((o) => o.id ?? []),
      rotation: el.__osdViewer.viewport.getRotation(),
    };
  });
const drawn = async (page: Page) => (await readCell(page))?.drawn;

async function drag(
  page: Page,
  from: { x: number; y: number },
  to: { x: number; y: number },
): Promise<void> {
  const a = await imageToClient(page, from);
  const b = await imageToClient(page, to);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps: 5 });
  await page.mouse.up();
}

test.describe('a host-owned store (#229)', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/host-store.html');
    await page.getByTestId('filmstrip-thumb-landscape').click();
    await expect.poll(() => drawn(page)).toEqual([]);
    await page.getByRole('combobox').selectOption('general');
    await page.getByTestId('tool-rectangle').click();
    await drag(page, { x: 300, y: 200 }, { x: 420, y: 320 });
    await expect(page.getByTestId('host-count')).toHaveText('1');
  });

  test('keeps the state while the annotator is unmounted, and shows what was written then', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    page.on('console', (m) => {
      if (m.type() === 'warning' && m.text().startsWith('osdlabel')) errors.push(m.text());
    });

    // A second cell with the other image, and the first turned, with its
    // rectangle selected.
    await page.getByTestId('grid-selector-trigger').click();
    await page.getByTestId('grid-cell-2-1').click();
    await page.getByTestId('grid-cell-1').click();
    await page.getByTestId('filmstrip-thumb-portrait').click();
    await page.getByTestId('grid-cell-0').click({ position: { x: 5, y: 5 } });
    await page.getByTestId('host-rotate').click();
    await expect.poll(async () => (await readCell(page))?.rotation).toBe(90);
    await page.getByTestId('tool-select').click();
    const inside = await imageToClient(page, { x: 360, y: 260 });
    await page.mouse.click(inside.x, inside.y);
    const before = await readState(page);
    const [id] = before.annotations as [string];
    expect(before.ui).toMatchObject({
      gridColumns: 2,
      gridAssignments: { 0: 'landscape', 1: 'portrait' },
      activeCellIndex: 0,
      activeTool: 'select',
      selectedAnnotationId: id,
    });
    expect(before.activeContextId).toBe('general');
    expect(await selectedAnnotationId(page)).toBe(id);
    await expect(page.getByTestId('host-changes')).toHaveText('1');

    await page.getByTestId('host-toggle').click();
    await expect(page.getByTestId('annotator-root')).toHaveCount(0);
    expect(await readState(page)).toEqual(before);
    // No annotator handles the keys, and the host's own controls still work.
    await page.keyboard.press('Delete');
    await page.getByTestId('host-add').click();
    await expect(page.getByTestId('host-count')).toHaveText('2');

    await page.getByTestId('host-toggle').click();
    await expect.poll(() => drawn(page)).toEqual([id, 'from-host']);
    await expect.poll(async () => (await readCell(page))?.rotation).toBe(90);
    expect(await readState(page)).toEqual({ ...before, annotations: [id, 'from-host'] });
    await expect(page.getByTestId('grid-cell-1')).toBeVisible();
    await expect(page.getByRole('combobox')).toHaveValue('general');
    // Not told of what was written while there was no annotator.
    await expect(page.getByTestId('host-changes')).toHaveText('1');

    // The store still names the selection, but the new canvas marks nothing, and
    // Delete removes the annotation all the same. Observed, not wanted: #279
    // decides when a canvas built anew marks the selection.
    expect(await selectedAnnotationId(page)).toBeNull();
    await page.keyboard.press('Delete');
    await expect.poll(() => drawn(page)).toEqual(['from-host']);
    expect((await readState(page)).annotations).toEqual(['from-host']);
    await expect(page.getByTestId('host-changes')).toHaveText('2');

    // And the annotator works on: a second rectangle, drawn now.
    await page.getByTestId('tool-rectangle').click();
    await drag(page, { x: 500, y: 200 }, { x: 600, y: 300 });
    await expect(page.getByTestId('host-count')).toHaveText('2');
    await expect.poll(async () => (await drawn(page))?.length).toBe(2);
    expect(errors).toEqual([]);
  });

  test('shares the store with controls outside the annotator, both ways', async ({ page }) => {
    // From the page to the annotator.
    await page.getByTestId('host-add').click();
    await expect.poll(async () => (await drawn(page))?.length).toBe(2);
    await page.getByTestId('host-rotate').click();
    await expect.poll(async () => (await readCell(page))?.rotation).toBe(90);

    // From the annotator to the page.
    await page.getByTestId('view-rotate-cw').click();
    await page.getByTestId('tool-circle').click();
    await expect
      .poll(async () => (await readState(page)).ui)
      .toMatchObject({ activeTool: 'circle', cellTransforms: { 0: { rotation: 180 } } });
    await expect(page.getByTestId('host-count')).toHaveText('2');
    await expect(page.getByTestId('host-changes')).toHaveText('2');
  });
});
