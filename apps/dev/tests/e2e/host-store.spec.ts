import type { Page } from '@playwright/test';
import { test, expect } from './helpers/fixtures.js';

/** #229 spike: `annotator.html?hostStore=on` owns the store and can unmount the annotator. */
interface Canvas {
  getObjects(): { id?: string }[];
  getActiveObject(): { id?: string } | undefined | null;
}
const canvas = (page: Page) =>
  page.evaluate(() => {
    for (const el of document.querySelectorAll('*')) {
      const c = (el as Element & { __osdOverlay?: { canvas: Canvas } }).__osdOverlay?.canvas;
      if (c)
        return {
          ids: c.getObjects().filter((o) => o.id).length,
          active: c.getActiveObject()?.id ?? null,
        };
    }
    return null;
  });
const selected = (page: Page) =>
  page.evaluate(() => {
    const s = (
      window as unknown as {
        __hostStore: {
          uiState?: { selectedAnnotationId: string | null };
          getSnapshot?: () => { uiState: { selectedAnnotationId: string | null } };
        };
      }
    ).__hostStore;
    return (s.uiState ?? s.getSnapshot!().uiState).selectedAnnotationId;
  });
async function drag(page: Page, x0: number, y0: number, x1: number, y1: number) {
  const box = (await page.getByTestId('grid-cell-0').boundingBox())!;
  await page.mouse.move(box.x + x0, box.y + y0);
  await page.mouse.down();
  await page.mouse.move(box.x + x1, box.y + y1, { steps: 5 });
  await page.mouse.up();
}

test('unmount and remount on one store: annotations return, drawing continues', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto('/annotator.html?width=900&hostStore=on');
  await page.getByTestId('filmstrip-thumb-landscape').click();
  await expect.poll(() => canvas(page)).not.toBeNull();
  await page.getByTestId('tool-rectangle').click();
  await drag(page, 200, 150, 300, 250);
  await expect(page.getByTestId('host-count')).toHaveText('1');
  await page.getByTestId('tool-select').click();
  await drag(page, 250, 200, 250, 200);
  await expect.poll(() => selected(page)).not.toBeNull();
  const before = { state: await selected(page), canvas: await canvas(page) };

  await page.getByTestId('host-toggle').click();
  await expect(page.getByTestId('annotator-root')).toHaveCount(0);
  const unmounted = await selected(page);
  await page.getByTestId('host-toggle').click();
  await expect.poll(async () => (await canvas(page))?.ids).toBe(1);
  const after = { state: await selected(page), canvas: await canvas(page) };
  // OPEN (see the report): the state still names a selected annotation, but
  // the new canvas shows none selected.
  expect(unmounted).toBe(before.state);
  expect(after.state).toBe(before.state);
  expect(after.canvas!.active).toBeNull();

  await page.getByTestId('tool-rectangle').click();
  await drag(page, 350, 150, 420, 250);
  await expect(page.getByTestId('host-count')).toHaveText('2');
  await expect.poll(async () => (await canvas(page))?.ids).toBe(2);
  expect(errors).toEqual([]);
});

test('OPEN: Delete after a remount removes an annotation nothing shows as selected', async ({
  page,
}) => {
  await page.goto('/annotator.html?width=900&hostStore=on');
  await page.getByTestId('filmstrip-thumb-landscape').click();
  await expect.poll(() => canvas(page)).not.toBeNull();
  await page.getByTestId('tool-rectangle').click();
  await drag(page, 200, 150, 300, 250);
  await page.getByTestId('tool-select').click();
  await drag(page, 250, 200, 250, 200);
  await expect.poll(() => selected(page)).not.toBeNull();
  await page.getByTestId('host-toggle').click();
  await page.getByTestId('host-toggle').click();
  await expect.poll(async () => (await canvas(page))?.ids).toBe(1);
  expect((await canvas(page))!.active).toBeNull();
  await page.keyboard.press('Delete');
  await expect(page.getByTestId('host-count')).toHaveText('0');
});

test('switching the cell image and back: the bindings differ today', async ({ page }, testInfo) => {
  await page.goto('/annotator.html?width=900&hostStore=on');
  await page.getByTestId('filmstrip-thumb-landscape').click();
  await expect.poll(() => canvas(page)).not.toBeNull();
  await page.getByTestId('tool-rectangle').click();
  await drag(page, 200, 150, 300, 250);
  await page.getByTestId('tool-select').click();
  await drag(page, 250, 200, 250, 200);
  await expect.poll(() => selected(page)).not.toBeNull();
  await page.getByTestId('filmstrip-thumb-portrait').click();
  await expect.poll(async () => (await canvas(page))?.ids).toBe(0);
  await page.getByTestId('filmstrip-thumb-landscape').click();
  await expect.poll(async () => (await canvas(page))?.ids).toBe(1);
  expect((await canvas(page))!.active).toBeNull();
  // Not caused by this branch: Solid clears the selection, React keeps it.
  expect((await selected(page)) !== null).toBe(testInfo.config.metadata.framework === 'react');
});
