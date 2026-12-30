/**
 * The ellipse, a tool the annotator does not ship: the dev apps give it to the
 * provider as `tools`, and it must behave as a built-in one does. Drawn,
 * resized, turned, moved in a multi-selection and imported, what is painted is
 * the stored geometry, judged from canvas pixels, also under a turned and
 * mirrored view.
 */
import type { Page } from '@playwright/test';
import { test, expect } from './helpers/fixtures.js';
import {
  EMPTY_ALPHA,
  alphasAt,
  annotationsText,
  controlOnPage,
  deselect,
  drag,
  imageToCanvas,
  imageToPage,
  importAnnotations,
  openAnnotator,
  readAnnotations,
  readView,
  selectAt,
  settle,
  waitForStableView,
  type Point,
} from './rectangle/helpers.js';

interface EllipseGeometry {
  readonly type: 'ellipse';
  readonly center: Point;
  readonly radiusX: number;
  readonly radiusY: number;
  readonly rotation: number;
}

async function readEllipse(page: Page): Promise<{ id: string; geometry: EllipseGeometry }> {
  const found = (await readAnnotations(page)).filter((a) => a.geometry.type === 'ellipse');
  expect(found, 'expected exactly one stored ellipse').toHaveLength(1);
  return { id: found[0]!.id, geometry: found[0]!.geometry as EllipseGeometry };
}

/** A point of the ellipse at parameter `t`, `grow` image px outside it (inside if negative). */
function outlinePoint(g: EllipseGeometry, t: number, grow: number): Point {
  const x = (g.radiusX + grow) * Math.cos(t);
  const y = (g.radiusY + grow) * Math.sin(t);
  const theta = (g.rotation * Math.PI) / 180;
  return {
    x: g.center.x + x * Math.cos(theta) - y * Math.sin(theta),
    y: g.center.y + x * Math.sin(theta) + y * Math.cos(theta),
  };
}

/** Just inside the stored outline is painted, just outside it is not, all the way round. */
async function expectPaintedAsStored(page: Page): Promise<void> {
  await deselect(page);
  const { geometry } = await readEllipse(page);
  const view = await readView(page);
  const ring = (grow: number) =>
    Array.from({ length: 24 }, (_, i) =>
      imageToCanvas(view, outlinePoint(geometry, (i * Math.PI) / 12, grow)),
    );
  for (const alpha of await alphasAt(page, ring(-3))) {
    expect(alpha).toBeGreaterThanOrEqual(EMPTY_ALPHA);
  }
  for (const alpha of await alphasAt(page, ring(5))) expect(alpha).toBeLessThan(EMPTY_ALPHA);
}

/** Draws an ellipse in the box between two image points. */
async function drawEllipse(page: Page, from: Point, to: Point): Promise<void> {
  const before = await annotationsText(page);
  await page.getByTestId('tool-ellipse').click();
  const view = await waitForStableView(page);
  await drag(page, imageToPage(view, from), imageToPage(view, to));
  await settle(page, before);
}

test.describe('a tool from outside the library', () => {
  test('draws an ellipse in the dragged box, and measures it', async ({ page }) => {
    await openAnnotator(page);
    await drawEllipse(page, { x: 300, y: 250 }, { x: 700, y: 450 });

    const { geometry } = await readEllipse(page);
    expect(Math.abs(geometry.center.x - 500)).toBeLessThan(2);
    expect(Math.abs(geometry.center.y - 350)).toBeLessThan(2);
    expect(Math.abs(geometry.radiusX - 200)).toBeLessThan(2);
    expect(Math.abs(geometry.radiusY - 100)).toBeLessThan(2);
    expect(geometry.rotation).toBe(0);
    await expectPaintedAsStored(page);

    const area = Math.PI * geometry.radiusX * geometry.radiusY;
    await expect(page.locator('[data-osdlabel="decoration-layer"]')).toContainText(
      `A: ${area.toFixed(2)}`,
    );
  });

  test('is chosen by its shortcut, and draws a circle with Shift held', async ({ page }) => {
    const view = await openAnnotator(page);
    await page.keyboard.press('e');
    await expect(page.getByTestId('status-tool')).toContainText(/ellipse/i);
    const before = await annotationsText(page);
    await page.keyboard.down('Shift');
    await drag(page, imageToPage(view, { x: 300, y: 250 }), imageToPage(view, { x: 700, y: 450 }));
    await page.keyboard.up('Shift');
    await settle(page, before);
    const { geometry } = await readEllipse(page);
    expect(geometry.radiusX).toBeCloseTo(geometry.radiusY);
    expect(Math.abs(geometry.radiusY - 100)).toBeLessThan(2);
  });

  test('keeps its geometry through edits, in a turned and mirrored view', async ({ page }) => {
    await openAnnotator(page);
    await page.keyboard.press('Shift+R');
    await page.keyboard.press('Shift+H');
    await waitForStableView(page);
    await drawEllipse(page, { x: 500, y: 320 }, { x: 760, y: 440 });
    await expectPaintedAsStored(page);

    // Turned about its centre.
    const drawn = await readEllipse(page);
    let view = await readView(page);
    view = await selectAt(page, imageToPage(view, drawn.geometry.center), drawn.id);
    let before = await annotationsText(page);
    const centre = imageToPage(view, drawn.geometry.center);
    const handle = await controlOnPage(page, 'mtr');
    const radius = Math.hypot(handle.x - centre.x, handle.y - centre.y);
    const start = Math.atan2(handle.y - centre.y, handle.x - centre.x);
    const turn = Math.PI / 6;
    await drag(page, handle, {
      x: centre.x + radius * Math.cos(start + turn),
      y: centre.y + radius * Math.sin(start + turn),
    });
    await settle(page, before);
    const turned = (await readEllipse(page)).geometry;
    // Mirrored, a clockwise turn on screen is anticlockwise in the image.
    expect(Math.abs(turned.rotation - 330)).toBeLessThan(2);
    expect(turned.radiusX).toBeCloseTo(drawn.geometry.radiusX, 3);
    await expectPaintedAsStored(page);

    // Stretched along one of its own axes.
    view = await selectAt(page, imageToPage(await readView(page), turned.center), drawn.id);
    before = await annotationsText(page);
    const side = await controlOnPage(page, 'mr');
    const middle = imageToPage(view, turned.center);
    await drag(page, side, {
      x: side.x + (side.x - middle.x) / 2,
      y: side.y + (side.y - middle.y) / 2,
    });
    await settle(page, before);
    const stretched = (await readEllipse(page)).geometry;
    expect(Math.abs(stretched.radiusX / turned.radiusX - 1.25)).toBeLessThan(0.03);
    expect(stretched.radiusY).toBeCloseTo(turned.radiusY, 3);
    expect(stretched.rotation).toBeCloseTo(turned.rotation, 3);
    await expectPaintedAsStored(page);
  });

  test('is edited in a multi-selection with a built-in shape', async ({ page }) => {
    const view = await openAnnotator(page);
    await drawEllipse(page, { x: 300, y: 250 }, { x: 500, y: 330 });
    await page.getByTestId('tool-rectangle').click();
    await drag(page, imageToPage(view, { x: 560, y: 300 }), imageToPage(view, { x: 640, y: 400 }));
    await settle(page);
    const drawn = (await readEllipse(page)).geometry;

    await page.getByTestId('tool-select').click();
    const now = await waitForStableView(page);
    await drag(page, imageToPage(now, { x: 270, y: 220 }), imageToPage(now, { x: 680, y: 430 }));
    const before = await annotationsText(page);
    const corner = await controlOnPage(page, 'br');
    await drag(page, corner, { x: corner.x + 60, y: corner.y + 40 });
    await settle(page, before);

    const scaled = (await readEllipse(page)).geometry;
    const factor = scaled.radiusX / drawn.radiusX;
    expect(factor).toBeGreaterThan(1.05);
    expect(scaled.radiusY / drawn.radiusY).toBeCloseTo(factor, 3);
    await expectPaintedAsStored(page);
  });

  test('survives an export and an import', async ({ page }) => {
    await openAnnotator(page);
    await drawEllipse(page, { x: 300, y: 250 }, { x: 700, y: 450 });
    const stored = await readAnnotations(page);
    await page.reload();
    await openAnnotator(page);
    await importAnnotations(page, JSON.stringify(stored));
    expect(await readAnnotations(page)).toEqual(stored);
    await expectPaintedAsStored(page);
  });
});
