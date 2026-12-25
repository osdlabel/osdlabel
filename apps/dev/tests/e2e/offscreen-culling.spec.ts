import type { Page } from '@playwright/test';
import { test, expect } from './helpers/fixtures.js';

/**
 * The overlay skips annotations that are out of view while the image is at a
 * quarter turn (`packages/fabric-osd/src/overlay/offscreen-culling.ts`). It must
 * never show: every view here is painted twice, with the culling and without
 * it, and the two must match pixel for pixel. The page is `viewer-cell.html`,
 * with every shape type the library draws in several styles.
 *
 * The views that matter are the ones where a shape is only just in or out, so
 * shapes are put against each side of the cell in turn, their boxes just past it,
 * where only the reach of a mitre still shows.
 *
 * "Without" is Fabric's own `_renderObjects`, back in place once the overlay's
 * is deleted from the canvas instance.
 */

interface XY {
  x: number;
  y: number;
}
interface ObjectLike {
  top: number;
  scaleX: number;
  id?: string;
  objectCaching: boolean;
  render(ctx: unknown): void;
  getBoundingRect(): { left: number; top: number; width: number; height: number };
  getCoords(): XY[];
}
interface CanvasLike {
  _renderObjects?: unknown;
  readonly width: number;
  readonly height: number;
  getObjects(): ObjectLike[];
  getElement(): HTMLCanvasElement;
  setActiveObject(object: ObjectLike): void;
  discardActiveObject(): void;
  renderAll(): void;
}
interface ViewportLike {
  setRotation(degrees: number, immediately: boolean): void;
  setFlip(flipped: boolean): void;
  zoomTo(zoom: number, ref: unknown, immediately: boolean): void;
  panTo(center: unknown, immediately: boolean): void;
  imageToViewportCoordinates(x: number, y: number): unknown;
  imageToViewportZoom(zoom: number): number;
}
interface OverlayLike {
  readonly canvas: CanvasLike;
  readonly _viewer: { readonly viewport: ViewportLike };
  imageToScreen(p: XY): XY;
  screenToImage(p: XY): XY;
  setMode(mode: string): void;
  sync(): void;
}
interface Tally {
  /** Views compared. */
  views: number;
  /** Annotations culled, over all of them. */
  culled: number;
  /** Views that differ, with how many pixels do. */
  differences: string[];
}
interface CullingProbe {
  compare(label: string, tally: Tally): void;
  /** Moves the view so that the image point `at` is at the screen point `to`. */
  place(at: XY, to: XY): void;
  view(zoom: number, degrees: number, flipped: boolean): void;
  readonly overlay: OverlayLike;
}
type ProbeWindow = Window & {
  __viewerCell?: { loadShapes(): number; overlay: OverlayLike | undefined };
  __culling?: CullingProbe;
};

async function openShapes(page: Page): Promise<void> {
  await page.goto('/viewer-cell.html');
  await page.waitForFunction(() => (window as ProbeWindow).__viewerCell?.overlay !== undefined);
  const count = await page.evaluate(() => (window as ProbeWindow).__viewerCell!.loadShapes());
  await expect
    .poll(() =>
      page.evaluate(
        () => (window as ProbeWindow).__viewerCell!.overlay!.canvas.getObjects().length,
      ),
    )
    .toBe(count);

  await page.evaluate(() => {
    const overlay = (window as ProbeWindow).__viewerCell!.overlay!;
    const { canvas } = overlay;
    const viewport = overlay._viewer.viewport;
    /** Paints the canvas and returns its pixels and how many objects were drawn. */
    const paint = (): { pixels: Uint32Array; drawn: number } => {
      let drawn = 0;
      const objects = canvas.getObjects();
      for (const obj of objects) {
        const render = obj.render;
        obj.render = (ctx) => {
          drawn++;
          render.call(obj, ctx);
        };
      }
      canvas.renderAll();
      for (const obj of objects) delete (obj as Partial<ObjectLike>).render;
      const el = canvas.getElement();
      const { data } = el.getContext('2d')!.getImageData(0, 0, el.width, el.height);
      return { pixels: new Uint32Array(data.buffer), drawn };
    };
    (window as ProbeWindow).__culling = {
      overlay,
      compare(label, tally) {
        const on = paint();
        const culling = canvas._renderObjects;
        if (!Object.hasOwn(canvas, '_renderObjects')) throw new Error('nothing to switch off');
        delete canvas._renderObjects;
        const off = paint();
        canvas._renderObjects = culling;
        let different = 0;
        for (let i = 0; i < on.pixels.length; i++) if (on.pixels[i] !== off.pixels[i]) different++;
        tally.views++;
        tally.culled += off.drawn - on.drawn;
        if (different > 0) tally.differences.push(`${label}: ${different} px`);
      },
      place(at, to) {
        const centre = overlay.screenToImage({ x: canvas.width / 2, y: canvas.height / 2 });
        const now = overlay.screenToImage(to);
        viewport.panTo(
          viewport.imageToViewportCoordinates(centre.x + at.x - now.x, centre.y + at.y - now.y),
          true,
        );
        overlay.sync();
      },
      view(zoom, degrees, flipped) {
        viewport.setFlip(flipped);
        viewport.setRotation(degrees, true);
        viewport.zoomTo(viewport.imageToViewportZoom(zoom), undefined, true);
        overlay.sync();
      },
    };
  });
}

/**
 * The shapes put against each side: the ones with something past the box Fabric
 * tests (thick strokes, mitres), and one with nothing past it at all (a mask).
 * The others are in the scene, mostly out of view.
 */
const AT_EDGES = [
  'rectangle-thick',
  'rotated-dashed',
  'circle-translucent',
  'line-thick',
  'point-thick',
  'zigzag-thick',
  'star-thick',
  'spike-thick',
  'spike-plain',
  'needle-thick',
  'freehand-dashed',
  'skewed-thick',
  'mask-1',
  'mask-4',
];

/** The {@link AT_EDGES} shapes against every side of the cell, at one rotation and flip. */
function compareAtEdges(page: Page, degrees: number, flipped: boolean, cached: boolean) {
  return page.evaluate(
    ([degrees, flipped, cached, ids]) => {
      const probe = (window as ProbeWindow).__culling!;
      const { canvas } = probe.overlay;
      const tally: Tally = { views: 0, culled: 0, differences: [] };
      const annotations = canvas.getObjects();
      if (!cached) for (const obj of annotations) obj.objectCaching = false;
      for (const zoom of [0.6, 2.3]) {
        probe.view(zoom, degrees, flipped);
        for (const id of ids) {
          const obj = annotations.find((o) => o.id === id)!;
          const box = obj.getBoundingRect();
          const middle = { x: box.left + box.width / 2, y: box.top + box.height / 2 };
          // Half the box on screen, where a quarter turn swaps its sides.
          const sideways = degrees % 180 !== 0;
          const halfWidth = ((sideways ? box.height : box.width) / 2) * zoom;
          const halfHeight = ((sideways ? box.width : box.height) / 2) * zoom;
          for (const clear of [0.4, 5 * zoom]) {
            const beyond = { x: halfWidth + clear, y: halfHeight + clear };
            const sides: readonly (readonly [string, XY])[] = [
              ['left', { x: -beyond.x, y: canvas.height / 2 }],
              ['right', { x: canvas.width + beyond.x, y: canvas.height / 2 }],
              ['top', { x: canvas.width / 2, y: -beyond.y }],
              ['bottom', { x: canvas.width / 2, y: canvas.height + beyond.y }],
            ];
            for (const [side, to] of sides) {
              probe.place(middle, to);
              probe.compare(`${obj.id} ${clear} px past ${side} at ${zoom}`, tally);
            }
          }
        }
      }
      return tally;
    },
    [degrees, flipped, cached, AT_EDGES] as const,
  );
}

/** The client point of an image point. */
async function clientPoint(page: Page, at: XY): Promise<XY> {
  const host = (await page.getByTestId('viewer-cell-host').boundingBox())!;
  const screen = await page.evaluate(
    (p) => (window as ProbeWindow).__culling!.overlay.imageToScreen(p),
    at,
  );
  return { x: host.x + screen.x, y: host.y + screen.y };
}

const compareNow = (page: Page, label: string): Promise<Tally> =>
  page.evaluate((text) => {
    const tally: Tally = { views: 0, culled: 0, differences: [] };
    (window as ProbeWindow).__culling!.compare(text, tally);
    return tally;
  }, label);

for (const deviceScaleFactor of [1, 2]) {
  test.describe(`culling off-screen annotations, device pixel ratio ${deviceScaleFactor}`, () => {
    test.use({ deviceScaleFactor });
    test.beforeEach(({ page }) => openShapes(page));

    // Twice the pixels take twice as long, and add nothing the angle changes.
    for (const degrees of deviceScaleFactor === 1 ? [0, 90, 180, 270] : [0, 90]) {
      test(`paints the same pixels at ${degrees} degrees`, async ({ page }) => {
        test.setTimeout(90_000);
        // With Fabric's object cache first, which the second pass turns off.
        for (const [flipped, cached] of [
          [false, true],
          [true, false],
        ] as const) {
          const { views, culled, differences } = await compareAtEdges(
            page,
            degrees,
            flipped,
            cached,
          );
          expect(differences, `flipped ${flipped}, cached ${cached}`).toEqual([]);
          // Not vacuous: on average much of the scene is out of view.
          expect(culled / views).toBeGreaterThan(10);
        }
      });
    }

    test('keeps the handles of a selected shape at the edge', async ({ page }) => {
      const tally = await page.evaluate(() => {
        const probe = (window as ProbeWindow).__culling!;
        const { canvas } = probe.overlay;
        const total: Tally = { views: 0, culled: 0, differences: [] };
        probe.overlay.setMode('annotation');
        for (const degrees of [0, 90, 180, 270]) {
          for (const flipped of [false, true]) {
            probe.view(2.3, degrees, flipped);
            for (const id of ['rotated-thick', 'star-thick']) {
              const obj = canvas.getObjects().find((o) => o.id === id)!;
              canvas.setActiveObject(obj);
              // Each corner just inside and just outside two opposite corners
              // of the cell, so the shape is mostly or wholly out of view.
              for (const corner of obj.getCoords()) {
                for (const inset of [-6, 6]) {
                  probe.place(corner, { x: inset, y: inset });
                  probe.compare(`${id} ${degrees} ${flipped}`, total);
                  probe.place(corner, { x: canvas.width - inset, y: canvas.height - inset });
                  probe.compare(`${id} ${degrees} ${flipped}`, total);
                }
              }
            }
            canvas.discardActiveObject();
          }
        }
        return total;
      });
      expect(tally.differences).toEqual([]);
      expect(tally.culled / tally.views).toBeGreaterThan(10);
    });

    test('paints the same pixels while a shape is dragged or scaled over the edge', async ({
      page,
    }) => {
      const zoom = 2.3;
      // The star, 80 px from the cell's right edge.
      const centre = { x: 40 + 6 * 120 + 40, y: 40 + 150 + 40 };
      await page.evaluate(
        ([at, z]) => {
          const probe = (window as ProbeWindow).__culling!;
          probe.overlay.setMode('annotation');
          probe.view(z, 90, false);
          probe.place(at, { x: probe.overlay.canvas.width - 80, y: 240 });
        },
        [centre, zoom] as const,
      );
      const star = () =>
        page.evaluate(() => {
          const { canvas } = (window as ProbeWindow).__culling!.overlay;
          const { top, scaleX } = canvas.getObjects().find((o) => o.id === 'star-thick')!;
          return { top, scaleX };
        });
      const before = await star();
      const start = await clientPoint(page, centre);
      await page.mouse.move(start.x, start.y);
      await page.mouse.down();
      for (const dx of [40, 120, 175]) {
        await page.mouse.move(start.x + dx, start.y, { steps: 3 });
        const { differences, culled } = await compareNow(page, `dragged by ${dx}`);
        expect(differences).toEqual([]);
        expect(culled).toBeGreaterThan(0);
      }
      // The gesture really is a drag of the star, which at 90 degrees moves along y.
      expect((await star()).top).not.toBeCloseTo(before.top, 0);
      // Back, so that a handle is in view to scale by.
      await page.mouse.move(start.x - 60, start.y, { steps: 3 });
      await page.mouse.up();

      const handle = await page.evaluate(() => {
        const { canvas } = (window as ProbeWindow).__culling!.overlay;
        const star = canvas.getObjects().find((o) => o.id === 'star-thick')!;
        canvas.setActiveObject(star);
        canvas.renderAll();
        const { oCoords } = star as unknown as { oCoords: Record<string, XY> };
        // The scaling handle nearest the left edge, so the drag grows the shape.
        return ['tl', 'tr', 'bl', 'br']
          .map((key) => ({ x: oCoords[key]!.x, y: oCoords[key]!.y }))
          .sort((a, b) => a.x - b.x || a.y - b.y)[0]!;
      });
      const host = (await page.getByTestId('viewer-cell-host').boundingBox())!;
      await page.mouse.move(host.x + handle.x, host.y + handle.y);
      await page.mouse.down();
      for (const by of [60, 160, 260]) {
        await page.mouse.move(host.x + handle.x - by, host.y + handle.y - by / 2, { steps: 3 });
        const { differences, culled } = await compareNow(page, `scaled by ${by}`);
        expect(differences).toEqual([]);
        expect(culled).toBeGreaterThan(0);
      }
      expect((await star()).scaleX).toBeGreaterThan(1.5);
      await page.mouse.up();
    });

    test('draws everything at an angle set on the viewer itself', async ({ page }) => {
      const tallies = await page.evaluate(() => {
        const probe = (window as ProbeWindow).__culling!;
        const run = (degrees: number): Tally => {
          const tally: Tally = { views: 0, culled: 0, differences: [] };
          for (const flipped of [false, true]) {
            probe.view(2.3, degrees, flipped);
            for (const x of [100, 500, 900]) {
              probe.place({ x, y: 300 }, { x: 320, y: 240 });
              probe.compare(`${degrees} ${flipped} ${x}`, tally);
            }
          }
          return tally;
        };
        return { free: [1, 45, 137, 271].map(run), quarter: run(90) };
      });
      for (const { culled, differences } of tallies.free) {
        expect(differences).toEqual([]);
        expect(culled).toBe(0);
      }
      // And culls again once the image is back at a quarter turn.
      expect(tallies.quarter.differences).toEqual([]);
      expect(tallies.quarter.culled).toBeGreaterThan(0);
    });
  });
}

/**
 * The previews of shapes being drawn, whose Fabric corners (`setCoords`) are
 * still where the shape was started: with Fabric's own culling both vanished
 * here.
 */
test.describe('a shape being drawn, its start panned out of view', () => {
  for (const tool of ['rectangle', 'polyline']) {
    test(`keeps the ${tool} preview`, async ({ page }) => {
      await page.goto('/');
      await page.getByRole('combobox').selectOption({ label: 'General' });
      await page.waitForFunction(
        () => '__osdOverlay' in (document.querySelector('.openseadragon-canvas') ?? {}),
      );
      await page.waitForTimeout(500);
      await page.getByTestId(`tool-${tool}`).click();
      const box = (await page.locator('.openseadragon-canvas').boundingBox())!;
      const at = (part: number) => [box.x + box.width * part, box.y + box.height * part] as const;
      await page.mouse.move(...at(0.45));
      await page.mouse.down();
      if (tool === 'polyline') await page.mouse.up();
      await page.mouse.move(...at(0.5), { steps: 3 });

      await page.evaluate(() => {
        const el = document.querySelector('.openseadragon-canvas') as unknown as {
          __osdOverlay: OverlayLike;
        };
        const overlay = el.__osdOverlay;
        const { canvas, _viewer } = overlay;
        // The start is at 45% across and down; put it off the top left corner.
        const start = overlay.screenToImage({ x: canvas.width * 0.95, y: canvas.height * 0.99 });
        _viewer.viewport.panTo(_viewer.viewport.imageToViewportCoordinates(start.x, start.y), true);
        overlay.sync();
      });
      await page.mouse.move(...at(0.6), { steps: 3 });
      await expect
        .poll(() =>
          page.evaluate(() => {
            const el = document.querySelector<HTMLCanvasElement>('canvas.lower-canvas')!;
            const { data } = el.getContext('2d')!.getImageData(0, 0, el.width, el.height);
            return new Uint32Array(data.buffer).some((pixel) => pixel !== 0);
          }),
        )
        .toBe(true);
    });
  }
});
