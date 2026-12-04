// Multi-finger and system-cancel scenarios: I3, I13, I16, I17, I18.
import { check, defined, equal, near } from '../../src/expect.ts';
import { sleep } from '../../src/log.ts';
import type { AppPage, RectangleGeometry } from '../../src/page.ts';
import type { Scenario } from '../../src/scenario.ts';
import {
  dragFrames,
  path,
  pinchFrames,
  twoFingerPanFrames,
  withExtraFinger,
  type Frame,
  type Point,
} from '../../src/touch.ts';
import {
  badgeCentre,
  cancelledGesture,
  deliveredGesture,
  dist,
  drawRect,
  inRect,
  maskById,
  openGeneral,
  rectById,
  stroke,
} from './common.ts';

const add = (p: Point, d: Point, t = 1): Point => ({ x: p.x + d.x * t, y: p.y + d.y * t });

/** I3 · A second finger mid-stroke ends the stroke. */
export const I3: Scenario = {
  id: 'I3',
  title: 'A second finger mid-stroke ends the stroke',
  apps: 'solid',
  run: async ({ page, shot, note }) => {
    await openGeneral(page);
    await page.chooseTool('tool-segmentationBrush');
    await page.tapTestId('brush-new-mask');
    const radius = await page.brushRadius();
    const z0 = await page.settledZoom();
    const ref0 = await page.imageToClient({ x: 640, y: 400 });

    const p0 = await page.inImage(0.15, 0.3);
    const pm = await page.inImage(0.45, 0.3);
    const q0 = await page.inImage(0.45, 0.6);
    const d = { x: 120, y: 40 };
    const frames: Frame[] = [
      { ms: 0, contacts: [p0, null] },
      { ms: 80, contacts: [p0, null] },
      ...path([p0, pm], 12).map((p): Frame => ({ ms: 16, contacts: [p, null] })),
      // The second finger lands as if to pinch...
      { ms: 60, contacts: [pm, q0] },
      { ms: 120, contacts: [pm, q0] },
      // ...and both move.
      ...Array.from(
        { length: 10 },
        (_, i): Frame => ({
          ms: 30,
          contacts: [add(pm, d, (i + 1) / 10), add(q0, d, (i + 1) / 10)],
        }),
      ),
      { ms: 0, contacts: [null, null] },
    ];
    await page.gesture(frames);
    await sleep(800);
    shot('after-two-finger');

    const masks = await page.masks();
    equal(masks.length, 1, 'the stroke was saved: one mask');
    const m = masks[0]!.geometry;
    const pmImg = await page.clientToImage(pm);
    const p0Img = await page.clientToImage(p0);
    const slack = 3 * (await page.imagePxPerCssPx()) + 2;
    note('mask', m);
    note('expected', { leftAt: p0Img.x - radius, rightAt: pmImg.x + radius, radius });
    near(
      m.origin.x + m.width,
      pmImg.x + radius,
      slack,
      'stroke ends where the second finger landed (right edge)',
    );
    near(m.origin.x, p0Img.x - radius, slack, 'stroke starts at the press (left edge)');
    check(m.height <= 2 * radius + slack, 'moving both fingers painted nothing below/after', m);
    near(await page.settledZoom(), z0, z0 * 0.002, 'the view did not zoom');
    const ref1 = await page.imageToClient({ x: 640, y: 400 });
    check(dist(ref0, ref1) < 1.5, 'the view did not pan', { ref0, ref1 });

    // The next one-finger stroke paints at once and joins that mask.
    const before = masks[0]!;
    await stroke(page, [await page.inImage(0.2, 0.32), await page.inImage(0.3, 0.5)]);
    const after = await page.masks();
    equal(after.length, 1, 'the next stroke joined (still one mask)');
    equal(after[0]!.id, before.id, 'same mask');
    check(
      (after[0]!.geometry.pixelCount ?? 0) > (before.geometry.pixelCount ?? 0),
      'the next stroke painted',
      { before: before.geometry.pixelCount, after: after[0]!.geometry.pixelCount },
    );
  },
};

/**
 * I13's gesture: finger A drags the rectangle by `dA`; finger B then lands on
 * the mask and rests; both lift together.
 *
 * NOT the guide's "Lift A; move B". The simulator cannot deliver that step:
 * when one synthesised finger lifts while another stays down, the page gets
 * the `pointerup` with the RESTING finger's id at the LIFTED finger's
 * position, and the lifted finger's id then carries on along the resting
 * finger's path (probe run probe4, both source orders: A down at 548,561; B
 * down at 263,760; A lifts at 488,611 -> pointerup id=B at 488,611; the
 * remaining moves and the final pointerup at B's 313,730 carry id=A). The
 * page cannot tell that from A dragging on, so the library rightly keeps
 * dragging (run s1: the rectangle moved -355 image px instead of A's -108).
 * The step stays a manual check.
 */
async function i13Frames(page: AppPage, rect: RectangleGeometry, dA: Point): Promise<Frame[]> {
  const a0 = await inRect(page, rect, 0.2, 0.8);
  const b0 = await page.inImage(0.2, 0.75);
  return [
    { ms: 0, contacts: [a0, null] },
    { ms: 100, contacts: [a0, null] },
    ...Array.from(
      { length: 12 },
      (_, i): Frame => ({
        ms: 25,
        contacts: [add(a0, dA, (i + 1) / 12), null],
      }),
    ),
    { ms: 100, contacts: [add(a0, dA), b0] }, // B lands on the mask
    { ms: 400, contacts: [add(a0, dA), b0] }, // and rests
    { ms: 0, contacts: [null, null] }, // both lift
  ];
}

/** I13 · A second finger during a finger drag. */
export const I13: Scenario = {
  id: 'I13',
  title: 'A second finger during a finger drag (both lift together)',
  apps: 'both',
  run: async ({ page, shot }) => {
    const dA = { x: -60, y: 50 };
    // A fresh page with a mask and a rectangle, redone only when the
    // two-finger gesture does not reach the page whole (see deliveredGesture).
    const { mask, rect, z0, perCss } = await deliveredGesture(
      page,
      2,
      async () => {
        await openGeneral(page);
        // Brush: a small mask. Rect: a rectangle apart.
        await page.chooseTool('tool-segmentationBrush');
        await stroke(page, [await page.inImage(0.15, 0.75), await page.inImage(0.3, 0.75)]);
        const mask = defined((await page.masks())[0], 'mask');
        const rect = await drawRect(
          page,
          await page.inImage(0.45, 0.15),
          await page.inImage(0.85, 0.55),
        );
        await page.chooseTool('tool-select');
        await sleep(300);
        return {
          mask,
          rect,
          z0: await page.settledZoom(),
          perCss: await page.imagePxPerCssPx(),
        };
      },
      async ({ rect }) => i13Frames(page, rect.geometry, dA),
    );
    await sleep(800);
    shot('after-A-and-B');

    const r1 = await rectById(page, rect.id);
    near(
      r1.geometry.origin.x - rect.geometry.origin.x,
      dA.x * perCss,
      4 * perCss + 1,
      'export 1: x moved by A',
    );
    near(
      r1.geometry.origin.y - rect.geometry.origin.y,
      dA.y * perCss,
      4 * perCss + 1,
      'export 1: y moved by A',
    );
    const m1 = await maskById(page, mask.id);
    equal(m1.geometry, mask.geometry, 'the mask is untouched by B');
    near(await page.settledZoom(), z0, z0 * 0.002, 'B zoomed nothing');
    check((await page.activeObjectId()) !== mask.id, 'B did not select the mask');
    const c1 = await page.imageToClient({
      x: r1.geometry.origin.x + r1.geometry.width / 2,
      y: r1.geometry.origin.y + r1.geometry.height / 2,
    });
    const badge = await badgeCentre(page, 'rectangle');
    check(
      Math.abs(badge.x - c1.x) < 6 && badge.y < c1.y && c1.y - badge.y < 80,
      "the badge moved onto the rectangle at A's lift",
      { badge, centre: c1 },
    );

    // Then a new drag (finger "B") moves it and is saved.
    const b1 = await inRect(page, r1.geometry, 0.2, 0.8);
    const dB = { x: 70, y: -40 };
    const sinceB = await page.pageTime();
    await page.drag(path([b1, add(b1, dB)], 10), { stepMs: 25, pressMs: 100 });
    // Not redone (the page state before it is the step above's), but a lost
    // drag says so instead of failing as a library assertion.
    const dlvB = await page.waitForDelivery(sinceB, 1);
    check(dlvB.complete, 'the later drag reached the page whole (HARNESS)', dlvB);
    await sleep(600);
    const r2 = await rectById(page, rect.id);
    near(
      r2.geometry.origin.x - r1.geometry.origin.x,
      dB.x * perCss,
      4 * perCss + 1,
      'export 2: x moved by the later drag',
    );
    near(
      r2.geometry.origin.y - r1.geometry.origin.y,
      dB.y * perCss,
      4 * perCss + 1,
      'export 2: y moved by the later drag',
    );
  },
};

/** I16 (a)(b) · System cancel during a drag and a draw. (c) needs a double tap. */
export const I16: Scenario = {
  id: 'I16',
  title: 'System cancel during a drag and a draw (a, b)',
  apps: 'both',
  run: async ({ page, shot }) => {
    // A fresh page with one rectangle; the setup of each part, redone only
    // when the Control Center pull misses (see cancelledGesture).
    const withRect = async (): Promise<{
      rect: Awaited<ReturnType<typeof drawRect>>;
      rectsBefore: string;
    }> => {
      await openGeneral(page);
      const rect = await drawRect(
        page,
        await page.inImage(0.2, 0.2),
        await page.inImage(0.55, 0.55),
      );
      return { rect, rectsBefore: (await page.tool('tool-rectangle')).text };
    };

    // (a) Select: drag it by finger, cancel mid-drag.
    let badge0: Point = { x: 0, y: 0 };
    const { rect } = await cancelledGesture(
      page,
      async () => {
        const r = await withRect();
        await page.chooseTool('tool-select');
        await sleep(300);
        badge0 = await badgeCentre(page, 'rectangle');
        return r;
      },
      async ({ rect: r }) => {
        const pull = await page.controlCenterPull();
        const a0 = await inRect(page, r.geometry, 0.25, 0.75);
        const drag = dragFrames(path([a0, add(a0, { x: 140, y: 60 })], 8), {
          stepMs: 40,
          pressMs: 120,
        });
        // The pull starts when the drag is half done; the finger keeps moving.
        return withExtraFinger(drag, 5, 9, pull);
      },
    );
    await sleep(700);
    shot('a-after-cancel');
    const r1 = await rectById(page, rect.id);
    equal(r1.geometry.origin, rect.geometry.origin, '(a) nothing saved: origin unchanged');
    const badge1 = await badgeCentre(page, 'rectangle');
    check(dist(badge0, badge1) < 3, '(a) it jumped back with its badge', { badge0, badge1 });
    equal(await page.activeObjectId(), rect.id, '(a) it stays selected');
    await page.dismissSystemUi();
    // Then a drag on empty image leaves it.
    await page.drag(path([await page.inImage(0.7, 0.7), await page.inImage(0.85, 0.85)], 10), {
      stepMs: 30,
    });
    await sleep(500);
    equal(
      (await rectById(page, rect.id)).geometry.origin,
      rect.geometry.origin,
      '(a) a later drag on empty image leaves it',
    );

    // (b) Rect: start a rectangle, cancel. (On a fresh page with one
    // rectangle when the first pull misses; on this one otherwise.)
    let fresh = false;
    const { rectsBefore, objectsBefore } = await cancelledGesture(
      page,
      async () => {
        const r = fresh
          ? await withRect()
          : { rectsBefore: (await page.tool('tool-rectangle')).text };
        fresh = true;
        await page.chooseTool('tool-rectangle');
        return { rectsBefore: r.rectsBefore, objectsBefore: await fabricObjectCount(page) };
      },
      async () => {
        const pull = await page.controlCenterPull();
        const b0 = await page.inImage(0.6, 0.15);
        const draw = dragFrames(path([b0, add(b0, { x: 120, y: 120 })], 8), { stepMs: 40 });
        return withExtraFinger(draw, 5, 9, pull);
      },
    );
    await sleep(700);
    shot('b-after-cancel');
    equal(await fabricObjectCount(page), objectsBefore, '(b) no outline is left on the canvas');
    equal((await page.rects()).length, 1, '(b) no rectangle saved');
    equal((await page.tool('tool-rectangle')).text, rectsBefore, '(b) "Rect" count unchanged');
    await page.dismissSystemUi();
  },
};

async function fabricObjectCount(page: Parameters<Scenario['run']>[0]['page']): Promise<number> {
  return page.device.run(() => {
    const el = document.querySelector('.openseadragon-canvas') as
      | (Element & { __osdOverlay?: { canvas: { getObjects(): unknown[] } } })
      | null;
    if (!el?.__osdOverlay) throw new Error('test hooks not installed');
    return el.__osdOverlay.canvas.getObjects().length;
  });
}

/** I17 · A brush stroke cut short by a system cancel. */
export const I17: Scenario = {
  id: 'I17',
  title: 'A brush stroke cut short by a system cancel',
  apps: 'solid',
  run: async ({ page, shot, note }) => {
    // (a) New mask; a long stroke; cancel mid-stroke.
    await cancelledGesture(
      page,
      async () => {
        await openGeneral(page);
        await page.chooseTool('tool-segmentationBrush');
        await page.tapTestId('brush-new-mask');
      },
      async () => {
        const pull = await page.controlCenterPull();
        const long = dragFrames(
          path([await page.inImage(0.1, 0.25), await page.inImage(0.9, 0.25)], 14),
          { stepMs: 30 },
        );
        const mid = Math.floor(long.length / 2);
        return withExtraFinger(long, mid, mid + 5, pull);
      },
    );
    await sleep(800);
    shot('a-after-cancel');
    equal((await page.masks()).length, 0, '(a) no mask');
    equal((await page.tool('tool-segmentationBrush')).text, 'Brush 0', '(a) count unchanged');
    await page.dismissSystemUi();

    // (b) Paint a mask, lift, note its A: label; paint into it; cancel halfway.
    const { mask, label0 } = await cancelledGesture(
      page,
      async () => {
        await openGeneral(page);
        await page.chooseTool('tool-segmentationBrush');
        await stroke(page, [await page.inImage(0.2, 0.6), await page.inImage(0.5, 0.6)]);
        const m = defined((await page.masks())[0], '(b) mask');
        const labels = (await page.labels('A:')).map((l) => l.text);
        note('label', labels);
        check(labels.length === 1, '(b) one A: label', labels);
        await page.startPaintProbe([await page.inImage(0.3, 0.6)]);
        return { mask: m, label0: labels };
      },
      async () => {
        const pull = await page.controlCenterPull();
        const into = dragFrames(
          path(
            [
              await page.inImage(0.35, 0.6),
              await page.inImage(0.4, 0.85),
              await page.inImage(0.8, 0.85),
            ],
            14,
          ),
          { stepMs: 30 },
        );
        const half = Math.floor(into.length / 2);
        return withExtraFinger(into, half, half + 5, pull);
      },
    );
    await sleep(800);
    const probe = await page.stopPaintProbe();
    note('probe', probe);
    shot('b-after-cancel');
    const m1 = await maskById(page, mask.id);
    equal(m1.geometry, mask.geometry, '(b) the mask keeps only its first stroke');
    equal(
      (await page.labels('A:')).map((l) => l.text),
      label0,
      '(b) its A: label is unchanged',
    );
    check(probe.frames > 10 && probe.zero[0] === 0, '(b) it stayed visible throughout', probe);
    equal((await page.masks()).length, 1, '(b) still one mask');
    await page.dismissSystemUi();
  },
};

/** I18 · Fingers keep working after mixed use (finger-only subset). */
export const I18: Scenario = {
  id: 'I18',
  title: 'Fingers keep working after mixed use (finger subset)',
  apps: 'solid',
  run: async ({ page, shot }) => {
    await openGeneral(page);
    const rect = await drawRect(
      page,
      await page.inImage(0.55, 0.15),
      await page.inImage(0.85, 0.4),
    );
    await page.chooseTool('tool-segmentationBrush');
    let last = 0;
    const paintResponds = async (from: Point, to: Point, what: string): Promise<void> => {
      await stroke(page, [from, to]);
      const masks = await page.masks();
      const count = masks.reduce((s, m) => s + (m.geometry.pixelCount ?? 0), 0);
      check(count > last, `${what} painted first time`, { before: last, after: count });
      last = count;
    };
    await paintResponds(
      await page.inImage(0.1, 0.6),
      await page.inImage(0.4, 0.6),
      'finger stroke 1',
    );
    await paintResponds(
      await page.inImage(0.1, 0.7),
      await page.inImage(0.4, 0.7),
      'finger stroke 2',
    );
    await paintResponds(
      await page.inImage(0.1, 0.8),
      await page.inImage(0.4, 0.8),
      'finger stroke 3',
    );

    // Navigate: pinch, two-finger pan, bring the rectangle back.
    await page.chooseTool('tool-navigate');
    const z0 = await page.settledZoom();
    const c = await page.inViewer(0.5, 0.5);
    await page.gesture(pinchFrames(c, 120, 360));
    const z1 = await page.settledZoom();
    check(z1 > z0 * 1.3, 'pinch zoomed in', { z0, z1 });
    const anchor = { x: rect.geometry.origin.x, y: rect.geometry.origin.y };
    const before = await page.imageToClient(anchor);
    await page.gesture(twoFingerPanFrames(c, { x: -150, y: 0 }));
    await sleep(800);
    const moved = await page.imageToClient(anchor);
    check(moved.x < before.x - 80, 'two-finger pan moved the view', { before, moved });
    await page.gesture(twoFingerPanFrames(c, { x: 150, y: 0 }));
    await sleep(800);
    const back = await page.imageToClient(anchor);
    check(Math.abs(back.x - before.x) < 40, 'pan back brought the rectangle back', {
      before,
      back,
    });
    const v = await page.viewerRect();
    check(back.x > v.left && back.x < v.left + v.width, 'the rectangle is on screen');

    // Brush: finger. Select: drag the rectangle by finger.
    await page.chooseTool('tool-segmentationBrush');
    const r = await rectById(page, rect.id);
    // A point inside the viewer and clear of the rectangle: after the pinch the
    // rectangle can extend past the screen edge, so a point relative to it can
    // land off the canvas (run s1 landed on the screen's right edge).
    const p = await page.inViewer(0.4, 0.45);
    await paintResponds(p, add(p, { x: 60, y: 0 }), 'finger stroke after navigating');
    await page.chooseTool('tool-select');
    const g0 = await inRect(page, r.geometry, 0.2, 0.8);
    await page.drag(path([g0, add(g0, { x: -40, y: 30 })], 8), { stepMs: 30, pressMs: 120 });
    await sleep(600);
    const r2 = await rectById(page, rect.id);
    check(
      r2.geometry.origin.x < r.geometry.origin.x && r2.geometry.origin.y > r.geometry.origin.y,
      'the rectangle drag responded and was saved',
      { before: r.geometry.origin, after: r2.geometry.origin },
    );
    shot('end');
    const state = await page.overlayPressState();
    equal(
      state,
      { pendingPress: false, panPointer: false, heldPointers: 0 },
      'at rest: no pending press, pan pointer or held pointer',
    );
  },
};
