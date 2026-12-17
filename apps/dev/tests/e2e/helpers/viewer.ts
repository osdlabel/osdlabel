import type { Page } from '@playwright/test';
import { expect } from './fixtures.js';

/**
 * Reading and driving the first cell's viewer through the hooks the dev apps
 * publish in `testMode` (`.openseadragon-canvas.__osdViewer` / `__osdOverlay`).
 */

interface ViewportHooks {
  imageToViewportCoordinates(x: number, y: number): unknown;
  imageToViewportZoom(imageZoom: number): number;
  getMinZoom(): number;
  getMaxZoom(): number;
  zoomTo(zoom: number, ref: unknown, immediately: boolean): void;
  panTo(center: unknown, immediately: boolean): void;
  applyConstraints(immediately: boolean): void;
}

/** Where an image-space point is on the page, through the overlay's flip-aware mapping. */
export function imageToClient(page: Page, point: { x: number; y: number }) {
  return page.evaluate((pt) => {
    const el = document.querySelector('.openseadragon-canvas') as
      | (Element & {
          __osdOverlay?: { imageToScreen(p: { x: number; y: number }): { x: number; y: number } };
        })
      | null;
    if (!el?.__osdOverlay) throw new Error('test hooks not installed');
    const rect = el.getBoundingClientRect();
    const screen = el.__osdOverlay.imageToScreen(pt);
    return { x: rect.left + screen.x, y: rect.top + screen.y };
  }, point);
}

/** Alpha of the Fabric layer at a client point: only annotations draw there. */
export function fabricAlphaAt(page: Page, x: number, y: number): Promise<number> {
  return page.evaluate(
    ([px, py]) => {
      const canvas = document.querySelector<HTMLCanvasElement>('canvas.lower-canvas');
      if (!canvas) throw new Error('no lower canvas');
      const rect = canvas.getBoundingClientRect();
      const scale = canvas.width / rect.width;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('no 2d context');
      const sx = Math.round((px - rect.left) * scale);
      const sy = Math.round((py - rect.top) * scale);
      return ctx.getImageData(sx, sy, 1, 1).data[3] ?? 0;
    },
    [x, y] as const,
  );
}

/**
 * Zooms the active viewer onto an image point at once, at `screenPerImage`
 * screen pixels to an image pixel — what decides the grid a stroke on a
 * downsampled mask paints on. `null` asks for the farthest out the viewer
 * allows.
 */
export async function zoomToImageScale(
  page: Page,
  point: { x: number; y: number },
  screenPerImage: number | null,
): Promise<void> {
  await page.evaluate(
    ([pt, scale]) => {
      const el = document.querySelector('.openseadragon-canvas') as
        | (Element & { __osdViewer?: { viewport: ViewportHooks } })
        | null;
      const viewport = el?.__osdViewer?.viewport;
      if (!viewport) throw new Error('test hooks not installed');
      const center = viewport.imageToViewportCoordinates(pt.x, pt.y);
      // Anything past the viewer's limits springs back on the next
      // interaction, so the view the stroke is pressed in would depend on
      // timing; settle it now instead.
      const zoom = scale === null ? viewport.getMinZoom() : viewport.imageToViewportZoom(scale);
      viewport.zoomTo(zoom, center, true);
      viewport.panTo(center, true);
      viewport.applyConstraints(true);
    },
    [point, screenPerImage] as const,
  );
  await page.waitForTimeout(300);
}

/** Zooms the viewer as far in as it goes, at once, centred on an image point. */
export async function zoomToMaxAt(page: Page, point: { x: number; y: number }): Promise<void> {
  await page.evaluate((pt) => {
    const el = document.querySelector('.openseadragon-canvas') as
      | (Element & { __osdViewer?: { viewport: ViewportHooks } })
      | null;
    const viewport = el?.__osdViewer?.viewport;
    if (!viewport) throw new Error('test hooks not installed');
    const center = viewport.imageToViewportCoordinates(pt.x, pt.y);
    viewport.zoomTo(viewport.getMaxZoom(), center, true);
    viewport.panTo(center, true);
    viewport.applyConstraints(true);
  }, point);
}

/** Image pixels per screen pixel in the active cell, as the overlay maps them. */
export function imagePerScreen(page: Page): Promise<number> {
  return page.evaluate(() => {
    const el = document.querySelector('.openseadragon-canvas') as
      | (Element & { __osdOverlay?: { canvas: { getZoom(): number } } })
      | null;
    if (!el?.__osdOverlay) throw new Error('test hooks not installed');
    return 1 / el.__osdOverlay.canvas.getZoom();
  });
}

/** The content size of the image the (single) cell has open, or null before one opens. */
export function openedSize(page: Page): Promise<{ width: number; height: number } | null> {
  return page.evaluate(() => {
    const el = document.querySelector('.openseadragon-canvas') as
      | (Element & {
          __osdViewer?: {
            world: {
              getItemCount(): number;
              getItemAt(i: number): { getContentSize(): { x: number; y: number } };
            };
          };
        })
      | null;
    const world = el?.__osdViewer?.world;
    if (!world || world.getItemCount() === 0) return null;
    const size = world.getItemAt(0).getContentSize();
    return { width: size.x, height: size.y };
  });
}

/** Opens a filmstrip image, and waits until the viewer has it open at `size`. */
export async function openFromFilmstrip(
  page: Page,
  id: string,
  size: { width: number; height: number },
): Promise<void> {
  await page.getByTestId(`filmstrip-item-${id}`).click();
  await expect
    .poll(() => openedSize(page), { timeout: 15_000, message: `${id} did not open` })
    .toEqual(size);
}
