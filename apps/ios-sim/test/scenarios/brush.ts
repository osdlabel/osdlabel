// Brush scenarios: I1 (by finger), I6, I7 (by finger), I8 (the capped part), I9 (by finger).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PACKAGE_DIR } from '../../src/config.ts';
import { check, defined, equal } from '../../src/expect.ts';
import { sleep } from '../../src/log.ts';
import type { AppPage, MaskGeometry, PageAlert } from '../../src/page.ts';
import type { Scenario } from '../../src/scenario.ts';
import { path, type Point } from '../../src/touch.ts';
import { maskById, openGeneral, pinchUntilStops, stroke } from './common.ts';

export const fixture = (name: string): string =>
  readFileSync(join(PACKAGE_DIR, 'fixtures', `${name}.json`), 'utf8');

/**
 * Page-time window of the recorded gesture: its first real pointerdown and
 * its last real pointerup (the overlay's own forwarded copies are skipped).
 */
async function lastPressWindow(page: AppPage): Promise<{ down: number; up: number }> {
  const ev = (await page.recordedEvents()).filter((e) => e.trusted);
  const downs = ev.filter((e) => e.type === 'pointerdown');
  const ups = ev.filter((e) => e.type === 'pointerup' || e.type === 'pointercancel');
  return { down: defined(downs[0], 'a pointerdown').t, up: defined(ups.at(-1), 'a pointerup').t };
}

function oneAlert(alerts: readonly PageAlert[], pattern: RegExp, what: string): PageAlert {
  check(alerts.length === 1 && pattern.test(alerts[0]!.message), what, alerts);
  return alerts[0]!;
}

/** I1 · Paint, refine, New mask, erase a mask away -- by finger (the guide uses the Pencil). */
export const I1: Scenario = {
  id: 'I1',
  title: 'Paint, refine, New mask, erase a mask away (finger)',
  apps: 'both',
  run: async ({ page, shot, note }) => {
    await openGeneral(page);
    await page.chooseTool('tool-segmentationBrush');
    const nm0 = await page.newMask();
    check(nm0.pressed && !nm0.disabled, 'New mask is blue and bold before line 1', nm0);

    await stroke(page, [await page.inImage(0.08, 0.2), await page.inImage(0.4, 0.2)]);
    const nm1 = await page.newMask();
    check(!nm1.pressed, 'New mask is grey after line 1', nm1);
    const m1 = defined((await page.masks())[0], 'mask after line 1');
    const area1 = await areaLabel(page);

    await stroke(page, [await page.inImage(0.08, 0.4), await page.inImage(0.4, 0.4)]);
    const afterLine2 = await page.masks();
    equal(afterLine2.length, 1, 'lines 1-2 make one mask');
    equal((await page.tool('tool-segmentationBrush')).text, 'Brush 1', '"Brush 1"');
    const area2 = await areaLabel(page);
    check(area2 > area1, 'A: grows with line 2', { area1, area2 });

    await page.tapTestId('brush-new-mask');
    const line3From = await page.inImage(0.62, 0.1);
    const line3To = await page.inImage(0.62, 0.6);
    await stroke(page, [line3From, line3To]);
    const two = await page.masks();
    equal(two.length, 2, 'line 3 makes a second mask');
    equal((await page.tool('tool-segmentationBrush')).text, 'Brush 2', '"Brush 2"');
    const m2 = defined(
      two.find((m) => m.id !== m1.id),
      'mask 2',
    );

    // Select, tap line 1 off its badge and A: label.
    await page.chooseTool('tool-select');
    const onLine1 = await page.inImage(0.1, 0.2);
    await page.tapAt(onLine1);
    await sleep(600);
    equal(await page.activeObjectId(), m1.id, 'the tap on line 1 selects its mask');
    const onLine3 = await page.inImage(0.62, 0.15);
    const a1 = await page.annotationAlphaAt(onLine1);
    const a3 = await page.annotationAlphaAt(onLine3);
    note('alpha', { line1: a1, line3: a3 });
    check(a1 > 40 && a3 > 0 && a3 < a1 * 0.6, 'with line 1 selected, line 3 dims (to about 40%)', {
      a1,
      a3,
    });
    shot('line-1-selected');

    // Brush, 512px, Erase over lines 1-2, crossing line 3.
    await page.chooseTool('tool-segmentationBrush');
    const r = await page.dragBrushSlider(1);
    equal(r, 512, 'slider at 512px');
    await page.tapTestId('brush-eraser');
    check((await page.tool('brush-eraser')).active, 'Erase on');
    await stroke(page, [await page.inImage(0.05, 0.3), await page.inImage(0.75, 0.3)]);
    shot('after-erase');
    const left = await page.masks();
    equal(
      left.map((m) => m.id),
      [m2.id],
      'the emptied mask goes; line 3 stays',
    );
    equal(left[0]!.geometry, m2.geometry, 'the eraser spares line 3');
    equal((await page.tool('tool-segmentationBrush')).text, 'Brush 1', '"Brush 1"');
  },
};

/** The single "A: <n> px²" label's number. */
async function areaLabel(page: AppPage): Promise<number> {
  const labels = await page.labels('A:');
  check(
    labels.length === 1,
    'one A: label',
    labels.map((l) => l.text),
  );
  const n = Number.parseFloat(labels[0]!.text.replace(/^A:\s*/, '').replace(/,/g, ''));
  check(Number.isFinite(n), 'A: label is a number', labels[0]!.text);
  return n;
}

/** I6 · A mask over the 16 Mi display budget draws. */
export const I6: Scenario = {
  id: 'I6',
  title: 'A mask over the 16 Mi display budget draws',
  apps: 'solid',
  run: async ({ page, shot, note }) => {
    await openGeneral(page);
    await page.importJson(fixture('json-a'));
    await page.chooseTool('tool-navigate');
    // Pinch out to minimum zoom.
    const z = await pinchUntilStops(page, () => page.inViewer(0.5, 0.5), false);
    note('minZoom', z);
    await sleep(800);
    shot('min-zoom');
    equal(await page.alerts(), [], 'no alert');
    const img = await page.imageRect();
    const v = await page.viewerRect();
    const share = await page.paintedShare(img, 14);
    note('imageTintedShare', share);
    check(share >= 0.98, 'the whole image is tinted, no part blank', share);
    const rightGap = v.left + v.width - (img.left + img.width);
    const bottomGap = v.top + v.height - (img.top + img.height);
    note('gaps', { rightGap, bottomGap });
    check(rightGap > 12 && bottomGap > 12, 'the view shows space right of and below the image', {
      rightGap,
      bottomGap,
    });
    const right = await page.paintedShare(
      {
        left: img.left + img.width + 4,
        top: img.top + 4,
        width: Math.min(rightGap - 8, 60),
        height: img.height - 8,
      },
      6,
    );
    const below = await page.paintedShare(
      {
        left: img.left + 4,
        top: img.top + img.height + 4,
        width: img.width - 8,
        height: Math.min(bottomGap - 8, 60),
      },
      6,
    );
    check(right > 0.9 && below > 0.9, 'the tint runs past the right and bottom edges', {
      right,
      below,
    });
    const exported = await page.exportJson();
    const g = defined(exported[0], 'exported mask').geometry as MaskGeometry;
    equal(
      { width: g.width, pixelCount: g.pixelCount, downsample: g.downsample },
      { width: 4500, pixelCount: 20250000, downsample: undefined },
      'export: width 4500, pixelCount 20250000, no downsample',
    );
  },
};

/** I7 · Erasing in a 14 Mi-cell mask stays visible and quick (finger for the Pencil). */
export const I7: Scenario = {
  id: 'I7',
  title: 'Erasing in a 14 Mi-cell mask stays visible (finger)',
  apps: 'solid',
  run: async ({ page, shot, note }) => {
    await openGeneral(page);
    await page.importJson(fixture('json-b'));
    await page.chooseTool('tool-select');
    await page.tapAt(await page.imageToClient({ x: 1000, y: 650 }));
    await sleep(500);
    equal(await page.activeObjectId(), 'block-14m', 'the block is selected');
    await page.chooseTool('tool-segmentationBrush');
    await page.tapTestId('brush-eraser');
    check((await page.tool('brush-eraser')).active, 'Erase on');

    const keep = await page.imageToClient({ x: 1150, y: 450 });
    await page.startPaintProbe([keep]);
    await stroke(page, [
      await page.imageToClient({ x: 700, y: 600 }),
      await page.imageToClient({ x: 1220, y: 600 }),
    ]);
    const p1 = await page.stopPaintProbe();
    note('eraseProbe', p1);
    check(p1.frames > 10 && p1.zero[0] === 0, 'the block stays visible while erasing', p1);
    const e1 = defined((await page.exportJson())[0], 'export 1').geometry as MaskGeometry;
    note('export1', e1);
    check(
      (e1.pixelCount ?? Infinity) < 14440000,
      'export 1: pixelCount below 14440000',
      e1.pixelCount,
    );

    await page.tapTestId('brush-eraser');
    check(!(await page.tool('brush-eraser')).active, 'Erase off');
    await page.startPaintProbe([keep]);
    await stroke(page, [
      await page.imageToClient({ x: 750, y: 520 }),
      await page.imageToClient({ x: 480, y: 290 }),
    ]);
    const p2 = await page.stopPaintProbe();
    note('paintProbe', p2);
    shot('after-paint');
    check(
      p2.frames > 10 && p2.zero[0] === 0,
      'the block stays visible while painting outwards',
      p2,
    );
    const e2 = defined((await page.exportJson())[0], 'export 2').geometry as MaskGeometry;
    note('export2', e2);
    check(
      e2.origin.x < 600 && e2.origin.y < 400,
      'export 2: origin x below 600, y below 400',
      e2.origin,
    );
    equal((await page.masks()).length, 1, 'still one mask');
    note('longestFrameGapMs', Math.max(p1.maxGapMs, p2.maxGapMs));
  },
};

/** I8, the capped half · Refining a 20 Mi-cell mask under ?brushMaxPixels=16777216 is refused. */
export const I8: Scenario = {
  id: 'I8',
  title: 'Refining a 20 Mi-cell mask past the cap is refused at the press',
  apps: 'solid',
  run: async ({ page, shot, note }) => {
    await openGeneral(page, '?brushMaxPixels=16777216');
    await page.importJson(fixture('json-a'));
    equal(await page.alerts(), [], 'the import itself raises nothing');
    await page.chooseTool('tool-select');
    await page.tapAt(await page.imageToClient({ x: 300, y: 300 }));
    await sleep(500);
    equal(await page.activeObjectId(), 'block-20m', 'the block is selected');
    await page.chooseTool('tool-segmentationBrush');
    await page.tapTestId('brush-eraser');
    await page.clearRecordedEvents();
    // A short line, held at its end so the press and the lift are well apart.
    await page.drag(
      path(
        [
          await page.imageToClient({ x: 300, y: 300 }),
          await page.imageToClient({ x: 420, y: 360 }),
        ],
        40,
      ),
      { stepMs: 45, holdMs: 600 },
    );
    await sleep(600);
    shot('after-refused-erase');
    const alert = oneAlert(
      await page.alerts(),
      /^Stroke too large: Mask would need 20250000 cells[\s\S]*limit of 16777216/,
      'an alert "Stroke too large: Mask would need 20250000 cells ... limit of 16777216 ..."',
    );
    const w = await lastPressWindow(page);
    note('timing', { alertT: alert.t, ...w });
    check(alert.t <= w.down + 250, 'the alert came at the press, not at the lift', {
      alertT: alert.t,
      ...w,
    });
    const g = (await maskById(page, 'block-20m')).geometry;
    equal(
      { origin: g.origin, width: g.width, height: g.height, pixelCount: g.pixelCount },
      { origin: { x: 0, y: 0 }, width: 4500, height: 4500, pixelCount: 20250000 },
      'the block is unchanged',
    );
  },
};

/** I9 · A stroke past the cap coarsens in Brush (coarsen); General refuses it (finger, no palm). */
export const I9: Scenario = {
  id: 'I9',
  title: 'A stroke past the cap coarsens; General refuses it (finger)',
  apps: 'solid',
  run: async ({ page, shot, note }) => {
    await page.open('?brushMaxPixels=65536');
    const L = async (): Promise<Point[]> => [
      await page.inImage(1 / 6, 1 / 4),
      await page.inImage(0.5, 1 / 4),
      await page.inImage(0.5, 5 / 8),
    ];

    // (a) Brush (coarsen).
    await page.selectContext('Brush (coarsen)');
    await page.chooseTool('tool-segmentationBrush');
    await stroke(page, await L());
    shot('a-coarsened');
    equal(await page.alerts(), [], '(a) no alert');
    const masks = await page.masks();
    equal(masks.length, 1, '(a) one mask');
    const notice = await page.coarsenNotice();
    note('notice', notice);
    check(
      /from 1x to (2|4)x/.test(notice ?? ''),
      '(a) notice "...from 1x to 2x..." (or 4x)',
      notice,
    );
    const exported = defined((await page.exportJson())[0], '(a) export');
    const g = exported.geometry as MaskGeometry;
    const dataDownsample = exported.rawAnnotationData?.data?.['downsample'];
    note('downsample', { geometry: g.downsample, data: dataDownsample });
    check(
      (g.downsample === 2 || g.downsample === 4) && dataDownsample === g.downsample,
      '(a) "downsample" matches in geometry and data',
      { geometry: g.downsample, data: dataDownsample },
    );
    const noticeFactor = Number(/to (\d+)x/.exec(notice ?? '')?.[1]);
    equal(noticeFactor, g.downsample, '(a) the notice names the stored downsample');

    // (b) General, the same L.
    await page.selectContext('General');
    await page.chooseTool('tool-segmentationBrush');
    await page.clearRecordedEvents();
    await stroke(page, await L());
    shot('b-refused');
    const alert = oneAlert(
      await page.alerts(),
      /^Stroke too large: [\s\S]*limit of 65536/,
      '(b) "Stroke too large: ... limit of 65536 ..."',
    );
    const w = await lastPressWindow(page);
    note('timing', { alertT: alert.t, ...w });
    check(alert.t > w.down + 50 && alert.t < w.up, '(b) the alert came mid-stroke', {
      alertT: alert.t,
      ...w,
    });
    equal((await page.masks()).length, 1, '(b) no new mask');
  },
};
