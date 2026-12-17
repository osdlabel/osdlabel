import type { Dialog, Page } from '@playwright/test';
import { expect } from './fixtures.js';

/** An annotation as the dev apps' hidden `annotations-json` readout holds it. */
export interface StoredAnnotation {
  geometry: {
    type: string;
    pixelCount?: number;
    origin?: { x: number; y: number };
    width?: number;
    height?: number;
    downsample?: number;
  };
  toolType?: string;
  rawAnnotationData?: { format?: string; data?: Record<string, unknown> };
}
type ByImage = Record<string, Record<string, StoredAnnotation>>;

/** Every annotation in state, on every image. */
export async function readAnnotations(page: Page): Promise<StoredAnnotation[]> {
  const text = (await page.getByTestId('annotations-json').textContent()) ?? '{}';
  const byImage = JSON.parse(text) as ByImage;
  return Object.values(byImage).flatMap((forImage) => Object.values(forImage));
}

/**
 * Loads a document through the demo's Import JSON panel, and fails unless it
 * loaded cleanly.
 *
 * Both demos report a refused document, and any skipped annotation, with
 * `alert()` and leave state as it was. Playwright dismisses dialogs unseen, so
 * without these checks a re-import that was rejected outright left the old
 * state in place and passed every assertion made about it.
 */
export async function importDocument(page: Page, doc: unknown): Promise<void> {
  const dialogs: string[] = [];
  const onDialog = (dialog: Dialog) => {
    dialogs.push(dialog.message());
    void dialog.dismiss();
  };
  page.on('dialog', onDialog);
  try {
    await page.getByRole('button', { name: 'Import JSON', exact: true }).click();
    const input = page.getByPlaceholder('Paste exported JSON here...');
    await input.fill(JSON.stringify(doc));
    await page.getByRole('button', { name: 'Confirm', exact: true }).click();
    // The panel closes only after `loadAnnotations` ran; a refused import
    // raises a dialog and leaves it open. Wait for either, and report the
    // dialog's text first, so a refusal fails with its reason rather than as
    // a five-second timeout on the panel.
    await expect
      .poll(async () => dialogs.length > 0 || !(await input.isVisible()), { timeout: 10_000 })
      .toBe(true);
    expect(dialogs, 'the import raised a dialog').toEqual([]);
    await expect(input).toBeHidden();
    await page.waitForTimeout(300);
  } finally {
    page.off('dialog', onDialog);
  }
}

/** Empties the annotation state, so a re-import cannot pass by leaving it unchanged. */
export async function clearAnnotations(page: Page): Promise<void> {
  await importDocument(page, []);
  expect(await readAnnotations(page)).toHaveLength(0);
}
