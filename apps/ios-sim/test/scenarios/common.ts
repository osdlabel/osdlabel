// Building blocks shared by the scenarios.
import { check } from '../../src/expect.ts';
import { log, sleep } from '../../src/log.ts';
import type { AppPage, MaskGeometry, RectangleGeometry, StoredAnnotation } from '../../src/page.ts';
import { path, pinchFrames, type Frame, type Point } from '../../src/touch.ts';

/** How many times a system-cancel step is set up and tried before it fails. */
const CANCEL_ATTEMPTS = 3;

/**
 * Runs a gesture that includes a Control Center pull and checks that iOS
 * really cancelled the page's touch.
 *
 * The pull is the harness's stand-in for the tester's other hand, and it
 * misses: in the probe runs about one pull in eight opened nothing, and the
 * page got a plain `pointerup`, so the gesture completed instead. That says
 * nothing about the library, and the page is then in a state the step's
 * assertions were not written for. So `setup` (which must start from a fresh
 * page) and the gesture are redone, up to three times, and only a missing
 * cancel is redone: the step's own assertions run once, afterwards, on the
 * attempt that was cancelled. Each miss is logged as a harness event. This is
 * not a test retry: an assertion failure is never retried.
 */
export async function cancelledGesture<T>(
  page: AppPage,
  setup: () => Promise<T>,
  frames: (prepared: T) => Promise<readonly Frame[]>,
): Promise<T> {
  let lastSeen: string[] = [];
  for (let attempt = 1; attempt <= CANCEL_ATTEMPTS; attempt++) {
    if (attempt > 1) await page.dismissSystemUi();
    const prepared = await setup();
    const f = await frames(prepared);
    await page.clearRecordedEvents();
    await page.gesture(f);
    await sleep(300);
    const ev = await page.recordedEvents();
    if (ev.some((e) => e.trusted && e.type === 'pointercancel')) {
      log('ok - iOS cancelled the touch (a trusted pointercancel reached the page)');
      return prepared;
    }
    lastSeen = ev.filter((e) => e.type !== 'pointermove').map((e) => e.type);
    log(
      `HARNESS: the Control Center pull did not cancel (attempt ${attempt}): ${lastSeen.join(',')}`,
    );
  }
  check(false, `iOS cancelled the touch within ${CANCEL_ATTEMPTS} attempts (HARNESS)`, lastSeen);
  throw new Error('unreachable');
}

/** How many times a gesture whose input was lost is set up and tried before it fails. */
const DELIVERY_ATTEMPTS = 3;

/**
 * Runs a gesture and checks that the page received it whole: `presses`
 * trusted pointerdowns, each ended by a trusted pointerup or pointercancel
 * (see src/delivery.ts).
 *
 * On the hosted runner a gesture's tail can be lost before it reaches Safari
 * (run 47345292314, Solid I13: no pointerup and no second finger ever
 * arrived, and the next tap was swallowed). The page is then mid-gesture, in
 * a state the step's assertions were not written for, so, as with
 * cancelledGesture, `setup` (which must start from a fresh page) and the
 * gesture are redone, up to three times, and only lost input is redone: the
 * step's assertions run once, afterwards, on the attempt the page received
 * whole. Each loss is logged as a harness event. This is not a test retry: an
 * assertion failure is never retried.
 */
export async function deliveredGesture<T>(
  page: AppPage,
  presses: number,
  setup: () => Promise<T>,
  frames: (prepared: T) => Promise<readonly Frame[]>,
): Promise<T> {
  let last: unknown = null;
  for (let attempt = 1; attempt <= DELIVERY_ATTEMPTS; attempt++) {
    const prepared = await setup();
    const f = await frames(prepared);
    const since = await page.pageTime();
    await page.gesture(f);
    const d = await page.waitForDelivery(since, presses);
    if (d.complete) return prepared;
    last = d;
    log(
      `HARNESS: the gesture did not reach the page whole (attempt ${attempt}): ` +
        `${d.pressed} of ${presses} presses, still down: ${JSON.stringify(d.open)}; ${d.seen.join(' ')}`,
    );
  }
  check(
    false,
    `the page received the gesture whole within ${DELIVERY_ATTEMPTS} attempts (HARNESS)`,
    last,
  );
  throw new Error('unreachable');
}

/** A one-finger brush (or erase) stroke along page points; waits for the commit. */
export async function stroke(page: AppPage, points: readonly Point[]): Promise<void> {
  // WebDriverAgent interpolates each move over its duration, so coarse
  // frames trace the same line; every frame costs wall time, not pixels.
  await page.drag(path(points, 40), { stepMs: 45 });
  await sleep(600);
}

/** Draws a rectangle by one-finger drag with the Rect tool; returns it. */
export async function drawRect(
  page: AppPage,
  from: Point,
  to: Point,
): Promise<StoredAnnotation & { geometry: RectangleGeometry }> {
  const before = (await page.rects()).map((r) => r.id);
  await page.chooseTool('tool-rectangle');
  await page.drag(path([from, to], 40), { stepMs: 45 });
  const rects = await page.waitFor(
    () => page.rects(),
    (list) => list.some((r) => !before.includes(r.id)),
    { what: 'a new rectangle' },
  );
  const rect = rects.find((r) => !before.includes(r.id));
  if (!rect) throw new Error('no new rectangle');
  return rect;
}

/** The page point at fractions (fx, fy) across a stored rectangle (rotation 0). */
export async function inRect(
  page: AppPage,
  g: RectangleGeometry,
  fx: number,
  fy: number,
): Promise<Point> {
  return page.imageToClient({ x: g.origin.x + g.width * fx, y: g.origin.y + g.height * fy });
}

export async function rectById(
  page: AppPage,
  id: string,
): Promise<StoredAnnotation & { geometry: RectangleGeometry }> {
  const r = (await page.rects()).find((x) => x.id === id);
  if (!r) throw new Error(`rectangle ${id} is gone`);
  return r;
}

export async function maskById(
  page: AppPage,
  id: string,
): Promise<StoredAnnotation & { geometry: MaskGeometry }> {
  const m = (await page.masks()).find((x) => x.id === id);
  if (!m) throw new Error(`mask ${id} is gone`);
  return m;
}

/** Badge of an annotation, found by its label text ("★ rectangle"). */
export async function badgeCentre(page: AppPage, text: string): Promise<Point> {
  const all = (await page.badges()).filter((b) => b.text.includes(text));
  check(
    all.length === 1,
    `exactly one badge reading "${text}"`,
    all.map((b) => b.text),
  );
  const b = all[0]!;
  return { x: b.rect.left + b.rect.width / 2, y: b.rect.top + b.rect.height / 2 };
}

export const dist = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.y - b.y);

/** General context on the default image (Landscape). */
export async function openGeneral(page: AppPage, query = ''): Promise<void> {
  await page.open(query);
  await page.selectContext('General');
}

/** Pinch until OSD's zoom stops changing in that direction; returns the final zoom. */
export async function pinchUntilStops(
  page: AppPage,
  centre: () => Promise<Point>,
  zoomIn: boolean,
  maxPinches = 8,
): Promise<number> {
  let z = await page.settledZoom();
  for (let i = 0; i < maxPinches; i++) {
    const c = await centre();
    await page.gesture(zoomIn ? pinchFrames(c, 100, 420) : pinchFrames(c, 420, 100));
    const next = await page.settledZoom();
    if (Math.abs(next - z) < z * 0.01) return next;
    z = next;
  }
  return z;
}
