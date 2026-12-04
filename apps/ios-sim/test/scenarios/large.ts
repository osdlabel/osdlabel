// Large-image scenarios on ?largeImage (100,000 x 80,000 synthetic): L4, L5, L9 (a).
import { check, defined, equal, near } from '../../src/expect.ts';
import { log, sleep } from '../../src/log.ts';
import type {
  AnchorProbeResult,
  AppPage,
  MaskGeometry,
  RectangleGeometry,
} from '../../src/page.ts';
import type { Scenario } from '../../src/scenario.ts';
import { path, pinchFrames, type Point } from '../../src/touch.ts';
import { fixture } from './brush.ts';
import { stroke } from './common.ts';

/** /?largeImage[...], General, then a native tap on the Large (synthetic) tile. */
async function openLarge(page: AppPage, query = '?largeImage'): Promise<void> {
  await page.open(query);
  await page.selectContext('General');
  // Choosing the image is setup, done by a native tap on its tile. A tap
  // that lands while the filmstrip is still settling does nothing (run
  // probe5), so it is tried twice, the second time logged.
  for (let attempt = 1; ; attempt++) {
    await page.tapTestId('filmstrip-item-large', { settleMs: 1000 });
    try {
      await page.waitFor(
        () => page.imageSize(),
        (s) => s.x === 100000 && s.y === 80000,
        { what: 'the 100,000 x 80,000 image to open', timeoutMs: 15_000 },
      );
      break;
    } catch (error) {
      if (attempt >= 2) throw error;
      log('the Large (synthetic) tile tap opened nothing; tapping again');
    }
  }
  await page.settleLayout();
  await sleep(1000);
}

/**
 * Moves the view onto an image point at OSD's maximum zoom. SETUP through
 * OSD's viewport API (L5 checks how masks draw there, not how one gets there).
 */
async function jumpToMaxZoom(page: AppPage, p: Point): Promise<void> {
  await page.device.run((pt: Point) => {
    const el = document.querySelector('.openseadragon-canvas') as
      | (Element & {
          __osdViewer?: {
            viewport: {
              imageToViewportCoordinates(x: number, y: number): unknown;
              getMaxZoom(): number;
              zoomTo(z: number, ref: unknown, now: boolean): void;
              panTo(c: unknown, now: boolean): void;
            };
          };
        })
      | null;
    const vp = el?.__osdViewer?.viewport;
    if (!vp) throw new Error('test hooks not installed');
    const c = vp.imageToViewportCoordinates(pt.x, pt.y);
    vp.zoomTo(vp.getMaxZoom(), c, true);
    vp.panTo(c, true);
  }, p);
  await sleep(1200);
}

/** L4 · Pinch and a finger rectangle deep in, far from the origin; brush by finger (not palm + Pencil). */
export const L4: Scenario = {
  id: 'L4',
  title: 'Pinch, finger rectangle and finger brush, deep in and far from the origin',
  apps: 'both',
  run: async ({ page, shot, note }) => {
    await openLarge(page);
    await page.chooseTool('tool-navigate');
    const target = { x: 73000, y: 41000 };
    let z = await page.settledZoom();
    // Each pinch is centred on the target. The synthesised fingers do not
    // stay exactly symmetric, so the label is measured against the midpoint
    // of the fingers AS THE PAGE RECEIVED THEM, not the planned one (and
    // against OSD's own pinch centre, for the report). 18 steps over 1.8 s
    // give OSD 33-45 pinch events per pinch, about a real pinch's count.
    //
    // OPEN FINDING (asserted last, so the rest of L4 is checked every run):
    // while the zoom changes, the label does not stay between the fingers.
    // Runs fix6/fix7 (6 steps per pinch): 33-66 css px off at the end of each
    // zooming pinch; run pinch18 (18 steps): 20.2, 34.2, 14.9. A pinch at
    // maximum zoom, where only the pan applies, tracks the fingers within
    // 1 px, which validates the measurement; Safari's visual viewport stays
    // at scale 1 (the page itself never zooms). The error shrinks with
    // smaller steps, so the simulator's coarse input amplifies it; whether a
    // real pinch shows it is not established. Navigate mode hands touches to
    // OSD's own pinch handling, so the cause is likely there or in its
    // options, not in osdlabel's annotation code. The reliability runs' data
    // is in the README ("Open finding: L4 pinch anchoring").
    const drift: (AnchorProbeResult & { zoom: number })[] = [];
    for (let i = 0; i < 8; i++) {
      const c = await page.imageToClient(target);
      await page.startAnchorProbe(target);
      await page.gesture(pinchFrames(c, 100, 420, { steps: 18, durationMs: 1800 }));
      const next = await page.settledZoom();
      drift.push({ ...(await page.stopAnchorProbe()), zoom: +next.toFixed(2) });
      if (Math.abs(next - z) < z * 0.01) break;
      z = next;
    }
    note('pinchDriftCssPx', drift);
    note('maxZoom', z);
    const perCss = await page.imagePxPerCssPx();
    note('imagePxPerCssPx', perCss);
    check(z >= 39.9, 'the pinches reach maximum zoom (labels every 100)', z);
    equal((await page.annotations()).length, 0, 'pinching drew nothing');
    shot('max-zoom');

    // Rect: one finger from x 73,000 / y 41,000 to x 73,400 / y 41,300.
    await page.chooseTool('tool-rectangle');
    const a = await page.imageToClient(target);
    const b = await page.imageToClient({ x: 73400, y: 41300 });
    await page.drag(path([a, b], 12), { stepMs: 20 });
    await sleep(600);
    equal((await page.tool('tool-rectangle')).text, 'Rect 1', '"Rect 1"');
    const rect = defined(
      (await page.exportJson()).find((x) => x.geometry.type === 'rectangle'),
      'rect',
    );
    const g = rect.geometry as RectangleGeometry;
    note('rect', g);
    near(g.origin.x, 73000, 25, 'rect origin x');
    near(g.origin.y, 41000, 25, 'rect origin y');
    near(g.width, 400, 25, 'rect width');
    near(g.height, 300, 25, 'rect height');
    check(!g.rotation, 'rect rotation 0', g.rotation);
    // One decoration carries both lines: "A: 121553.26 px²\nP: 1408.45 px".
    const texts = (await page.labels('A:')).map((l) => l.text);
    const valuesOf = (key: string): number[] =>
      texts.flatMap((t) =>
        [...t.matchAll(new RegExp(`${key}:\\s*([\\d.,]+)`, 'g'))].map((m) =>
          Number.parseFloat((m[1] ?? '').replace(/,/g, '')),
        ),
      );
    const area = valuesOf('A');
    const perim = valuesOf('P');
    note('labels', { area, perim });
    check(
      area.some((v) => Math.abs(v - 120000) < 120000 * 0.15),
      'labelled A: about 120,000 px²',
      area,
    );
    check(
      perim.some((v) => Math.abs(v - 1400) < 1400 * 0.08),
      'labelled P: about 1,400 px',
      perim,
    );

    // Brush by finger along y 41,500 from x 73,100 to x 73,300.
    await page.chooseTool('tool-segmentationBrush');
    const r = await page.brushRadius();
    await stroke(page, [
      await page.imageToClient({ x: 73100, y: 41500 }),
      await page.imageToClient({ x: 73300, y: 41500 }),
    ]);
    shot('after-brush');
    equal((await page.tool('tool-segmentationBrush')).text, 'Brush 1', '"Brush 1"');
    const mask = defined(
      (await page.exportJson()).find((x) => x.geometry.type === 'mask'),
      'mask',
    );
    const m = mask.geometry as MaskGeometry;
    note('mask', { ...m, radius: r });
    const tol = 4 * perCss + 3;
    near(m.origin.x, 73100 - r, tol, `mask origin x (73,100 - radius ${r})`);
    near(m.origin.y, 41500 - r, tol, `mask origin y (41,500 - radius ${r})`);
    near(m.width, 200 + 2 * r, 2 * tol, 'mask width (200 + 2 x radius)');
    near(m.height, 2 * r, 2 * tol, 'mask height (2 x radius)');

    // Last: the guide's "each pinch zooms about the point between your
    // fingers (the label there stays put)". See OPEN FINDING above.
    //
    // 15 css px is the measurement's own noise, with margin: the pinches at
    // maximum zoom (no zoom change) stayed within 0.2-10.8 px over five runs.
    // An earlier 25 px bound sat inside the zooming pinches' spread (the
    // worst pinch per run was 24.5-34.2 px), so L4 passed or failed by
    // chance; at 15 px it fails every run until the drift is explained.
    check(
      drift.every((d) => d.offFingers < 15 && d.offFingersFinal < 15),
      'each pinch zooms about the point between the fingers (within 15 css px)',
      drift,
    );
  },
};

/** L5 · Masks either side of the budget import, draw on their pixels and export unchanged. */
export const L5: Scenario = {
  id: 'L5',
  title: 'Masks either side of the display budget import, draw and export unchanged',
  apps: 'both',
  run: async ({ page, shot, note }) => {
    await openLarge(page);
    await page.importJson(fixture('l-ab'));
    equal(await page.alerts(), [], 'no alert');
    equal((await page.tool('tool-segmentationBrush')).text, 'Brush 2', '"Brush 2"');
    const areas = (await page.labels('A:')).map((l) => l.text).sort();
    equal(areas, ['A: 14440000.00 px²', 'A: 25000000.00 px²'], 'the two A: labels');
    shot('whole-image');

    const blocks = {
      'L-A': { x0: 45000, y0: 35000, x1: 50000, y1: 40000 },
      'L-B': { x0: 60000, y0: 30000, x1: 63800, y1: 33800 },
    } as const;
    for (const [name, b] of Object.entries(blocks)) {
      const tl = await page.imageToClient({ x: b.x0, y: b.y0 });
      const br = await page.imageToClient({ x: b.x1, y: b.y1 });
      const w = br.x - tl.x;
      const h = br.y - tl.y;
      const share = await page.paintedShare(
        { left: tl.x + w * 0.1, top: tl.y + h * 0.1, width: w * 0.8, height: h * 0.8 },
        8,
      );
      check(share >= 0.98, `${name} looks solid at the whole-image view`, share);
    }

    // Each corner at maximum zoom: inside painted right up to the edge, outside not.
    const corners: [string, Point, Point][] = [
      ['L-A top-left', { x: 45000, y: 35000 }, { x: 1, y: 1 }],
      ['L-A bottom-right', { x: 50000, y: 40000 }, { x: -1, y: -1 }],
      ['L-B top-left', { x: 60000, y: 30000 }, { x: 1, y: 1 }],
      ['L-B bottom-right', { x: 63800, y: 33800 }, { x: -1, y: -1 }],
    ];
    const results: Record<string, unknown> = {};
    for (const [name, corner, inward] of corners) {
      await jumpToMaxZoom(page, corner);
      const perCss = await page.imagePxPerCssPx();
      // 3 CSS px either side of each edge, and along both edges.
      const off = 3 * perCss;
      const sample = async (dx: number, dy: number): Promise<number> =>
        page.annotationAlphaAt(
          await page.imageToClient({ x: corner.x + inward.x * dx, y: corner.y + inward.y * dy }),
        );
      const inside = await sample(off, off);
      const outside = await sample(-off, -off);
      const alongX: number[] = [];
      const alongY: number[] = [];
      for (const k of [10, 25, 50]) {
        alongX.push(await sample(k * perCss, off));
        alongY.push(await sample(off, k * perCss));
      }
      const outX = await sample(25 * perCss, -off);
      const outY = await sample(-off, 25 * perCss);
      results[name] = { perCss: +perCss.toFixed(2), inside, outside, alongX, alongY, outX, outY };
      log(name, results[name]);
      check(
        inside > 0 && alongX.every((a) => a > 0) && alongY.every((a) => a > 0),
        `${name}: painted up to both edges (no blank band)`,
        results[name],
      );
      check(
        outside === 0 && outX === 0 && outY === 0,
        `${name}: nothing painted outside`,
        results[name],
      );
    }
    note('corners', results);
    shot('last-corner');

    const exported = await page.exportJson();
    const pick = (id: string): MaskGeometry =>
      defined(
        exported.find((x) => x.id === id),
        id,
      ).geometry as MaskGeometry;
    const a = pick('large-5000');
    const b = pick('large-3800');
    equal(
      [
        a.origin,
        a.width,
        a.pixelCount,
        a.downsample,
        b.origin,
        b.width,
        b.pixelCount,
        b.downsample,
      ],
      [
        { x: 45000, y: 35000 },
        5000,
        25000000,
        undefined,
        { x: 60000, y: 30000 },
        3800,
        14440000,
        undefined,
      ],
      'export: pixelCounts, origins and widths as imported, no downsample',
    );
  },
};

/** L9 (a) · Past the 64 Mi cap, General refuses and Brush (coarsen) coarsens (finger). */
export const L9: Scenario = {
  id: 'L9',
  title: 'Past the 64 Mi cap, General refuses and Brush (coarsen) coarsens (a)',
  apps: 'both',
  run: async ({ page, shot, note }) => {
    await openLarge(page);
    await page.chooseTool('tool-segmentationBrush');
    equal(await page.dragBrushSlider(1), 512, 'slider at 512px');
    const from = await page.imageToClient({ x: 40000, y: 30000 });
    const to = await page.imageToClient({ x: 55000, y: 45000 });
    await stroke(page, [from, to]);
    shot('general-refused');
    const alerts = await page.alerts();
    check(
      alerts.length === 1 &&
        /^Stroke too large: Mask would need \d+ cells at downsample 1, more than its limit of 67108864 — an image-pixel bounding box of 67108864 at that downsample\. Paint a smaller region, or start a separate mask\.$/.test(
          alerts[0]!.message,
        ),
      'General alerts "Stroke too large: Mask would need N cells at downsample 1, more than its limit of 67108864 ..."',
      alerts,
    );
    equal((await page.masks()).length, 0, 'no mask');
    equal((await page.tool('tool-segmentationBrush')).text, 'Brush 0', '"Brush 0"');
    const lineShare = await page.paintedShare(
      {
        left: Math.min(from.x, to.x),
        top: Math.min(from.y, to.y),
        width: Math.abs(to.x - from.x),
        height: Math.abs(to.y - from.y),
      },
      8,
    );
    check(lineShare === 0, 'the line disappears', lineShare);

    await page.selectContext('Brush (coarsen)');
    check((await page.tool('tool-navigate')).active, 'the switch leaves Navigate active');
    await page.chooseTool('tool-segmentationBrush');
    equal(await page.brushRadius(), 512, 'the slider stays at 512px');
    const from2 = await page.imageToClient({ x: 40000, y: 30000 });
    const to2 = await page.imageToClient({ x: 55000, y: 45000 });
    await page.clearRecordedEvents();
    // The press rests 400 ms before moving. Without it the page, still busy
    // after the refusal, received the press 26 css px along the line (run
    // probe5: planned 406,582.5, received 432,609), and the mask rightly
    // started there.
    await page.drag(path([from2, to2], 40), { stepMs: 45, pressMs: 400 });
    await sleep(600);
    const got = (await page.recordedEvents()).filter(
      (e) => e.trusted && e.tgt === 'canvas-container',
    );
    const down = defined(
      got.find((e) => e.type === 'pointerdown'),
      'the stroke reached the page',
    );
    const lastMove = defined(
      got.filter((e) => e.type === 'pointermove').at(-1),
      'the stroke moved',
    );
    const pressAt = { x: down.x ?? NaN, y: down.y ?? NaN };
    const endAt = { x: lastMove.x ?? NaN, y: lastMove.y ?? NaN };
    const pressImg = await page.clientToImage(pressAt);
    const endImg = await page.clientToImage(endAt);
    note('coarsenStroke', { planned: [from2, to2], received: [pressAt, endAt], pressImg, endImg });
    check(
      Math.hypot(pressAt.x - from2.x, pressAt.y - from2.y) < 6 &&
        Math.hypot(endAt.x - to2.x, endAt.y - to2.y) < 6,
      'HARNESS: the stroke reached the page where it was planned (within 6 px)',
      { planned: [from2, to2], received: [pressAt, endAt] },
    );
    shot('coarsened');
    equal((await page.alerts()).length, 1, 'no further alert');
    equal(
      await page.coarsenNotice(),
      'The mask was coarsened from 1x to 2x to fit its cap.',
      'notice "The mask was coarsened from 1x to 2x to fit its cap."',
    );
    equal((await page.tool('tool-segmentationBrush')).text, 'Brush 1', '"Brush 1"');
    const exported = defined((await page.exportJson())[0], 'export');
    const g = exported.geometry as MaskGeometry;
    note('mask', g);
    equal(
      [g.downsample, exported.rawAnnotationData?.data?.['downsample']],
      [2, 2],
      '"downsample": 2 in geometry and data',
    );
    // The guide's numbers are for a line from exactly 40,000 / 30,000 to
    // 55,000 / 45,000; the harness check above holds the line to within 6 css
    // px (about 450 image px here) of that.
    const perCss = 100000 / (await page.imageRect()).width;
    const tol = 6 * perCss + 50;
    near(g.origin.x, 39488, tol, 'origin x about 39,488');
    near(g.origin.y, 29488, tol, 'origin y about 29,488');
    near(g.width, 16024, 2 * tol, 'width about 16,024');
    near(g.height, 16024, 2 * tol, 'height about 16,024');
    near(g.pixelCount ?? 0, 22435840, 22435840 * 0.1, 'pixelCount about 22,435,840');
    // And precisely, against where the page received the line: the 512 px
    // brush's box around it, on the 2x grid (one cell = 2 px; the received
    // points are whole css px, about perCss image px apart).
    const cell = 2 + perCss;
    near(
      g.origin.x,
      Math.min(pressImg.x, endImg.x) - 512,
      cell,
      'origin x = the received line - 512',
    );
    near(
      g.origin.y,
      Math.min(pressImg.y, endImg.y) - 512,
      cell,
      'origin y = the received line - 512',
    );
    near(g.width, Math.abs(endImg.x - pressImg.x) + 1024, 2 * cell, 'width = the line + 1,024');
    near(g.height, Math.abs(endImg.y - pressImg.y) + 1024, 2 * cell, 'height = the line + 1,024');
    const capsule =
      Math.hypot(endImg.x - pressImg.x, endImg.y - pressImg.y) * 1024 + Math.PI * 512 * 512;
    near(g.pixelCount ?? 0, capsule, capsule * 0.03, 'pixelCount = the stroked line (within 3%)');
  },
};
