import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { CDPSession, Page } from '@playwright/test';
import { test, expect } from './helpers/fixtures.js';
import {
  compareAnnotations,
  compareViews,
  currentView,
  exportedAnnotations,
  settleView,
  mapClient,
  type ClientMap,
  loadRecording,
  replayRecording,
  restoreRecording,
  toleranceFor,
} from './helpers/pointer-replay.js';
import {
  parsePointerRecording,
  type PointerRecording,
} from '../../src/pointer-recording-schema.js';

/**
 * Pointer recordings: raw input captured by the dev apps' opt-in recorder
 * (`?record`, `apps/dev/src/pointer-recorder.ts`) and replayed here as
 * synthetic events (`helpers/pointer-replay.ts`, which explains why synthetic
 * and what that cannot reproduce). Every file in
 * `fixtures/pointer-recordings/` is replayed, and must produce the
 * annotations and view it recorded; `README.md` there says how to record
 * more on an iPad.
 *
 * `synthetic-*` fixtures were recorded by this spec
 * (`RECORD_POINTER_FIXTURES=1`, Solid app, headless Chromium) from Playwright
 * mouse and CDP touch and pen input, which proves the pipeline end to end;
 * real-device takes are what it is for. Re-recording one is a deliberate
 * change of what it expects: review the diff of its `expected`.
 */

const FIXTURE_DIR = fileURLToPath(new URL('./fixtures/pointer-recordings/', import.meta.url));
const fixtureFiles = readdirSync(FIXTURE_DIR)
  .filter((f) => f.endsWith('.json'))
  .sort();

const TOUCH_EVENT_TYPES: readonly string[] = ['touchstart', 'touchmove', 'touchend', 'touchcancel'];

/** Errors the page raised: uncaught exceptions and `console.error`. */
function collectErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(`console.error: ${m.text()}`);
  });
  return errors;
}

/**
 * Replays a recording in `page`, and returns the problems found comparing
 * outcomes, with the map the replay used from recorded to replayed client
 * coordinates.
 */
async function replayAndCompare(
  page: Page,
  browserName: string,
  rec: PointerRecording,
): Promise<{ problems: string[]; map: ClientMap }> {
  const map = await restoreRecording(page, rec);
  expect(await exportedAnnotations(page), 'the start state was not restored').toHaveLength(
    rec.start.annotations.length,
  );
  expect(
    compareViews(rec.start.view, await currentView(page), 2, 0.01),
    'the start view was not restored',
  ).toEqual([]);
  const report = await replayRecording(page, rec, map);
  expect(report.dispatched, JSON.stringify(report)).toBeGreaterThan(0);
  // Chromium constructs every event a recording holds. Desktop WebKit cannot
  // construct touch events, and the take replays from its pointer events,
  // which is all the library listens to there (`helpers/pointer-replay.ts`);
  // anything else it skipped would be lost input.
  const skippable = browserName === 'chromium' ? [] : TOUCH_EVENT_TYPES;
  expect(
    Object.keys(report.skipped).filter((type) => !skippable.includes(type)),
    `events the browser could not construct: ${JSON.stringify(report.skipped)}`,
  ).toEqual([]);
  // Let anything the last event scheduled (a commit, a frame) run, and the
  // view's springs come to rest.
  await page.waitForTimeout(500);
  await settleView(page);
  const problems = [
    ...compareAnnotations(
      rec.expected.annotations,
      await exportedAnnotations(page),
      toleranceFor(rec),
    ),
    ...compareViews(rec.expected.view, await currentView(page)),
  ];
  return { problems, map };
}

// ── Gestures, driven as trusted input, for recording ──────────────────────

interface Scene {
  readonly name: string;
  readonly context: string;
  readonly tool: string;
  readonly notes: string;
  /**
   * Drives the gesture. `cdp` opens (once) a DevTools session for the touch
   * and pen input Playwright has no API for; a scene that never calls it
   * runs on any engine.
   */
  drive(page: Page, cdp: () => Promise<CDPSession>, box: Box): Promise<void>;
}
interface Box {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

const pen = (
  cdp: CDPSession,
  type: 'mousePressed' | 'mouseMoved' | 'mouseReleased',
  x: number,
  y: number,
  force: number,
) =>
  cdp.send('Input.dispatchMouseEvent', {
    type,
    x,
    y,
    button: type === 'mouseMoved' ? 'none' : 'left',
    buttons: type === 'mouseReleased' ? 0 : 1,
    clickCount: 1,
    pointerType: 'pen',
    force,
    tiltX: 20,
    tiltY: -10,
  });

const touch = (
  cdp: CDPSession,
  type: 'touchStart' | 'touchMove' | 'touchEnd' | 'touchCancel',
  points: { x: number; y: number; id: number }[],
) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points });

const SCENES: readonly Scene[] = [
  {
    name: 'synthetic-mouse-rectangle',
    context: 'General',
    tool: 'rectangle',
    notes: 'Playwright mouse: one rectangle dragged out.',
    async drive(page, _cdp, box) {
      const cx = box.x + box.width / 2;
      const cy = box.y + box.height / 2;
      await page.mouse.move(cx - 120, cy - 70);
      await page.mouse.down();
      await page.mouse.move(cx + 90, cy + 60, { steps: 12 });
      await page.mouse.up();
    },
  },
  {
    name: 'synthetic-pen-over-palm-brush',
    context: 'General',
    tool: 'segmentationBrush',
    notes:
      'CDP: a touch "palm" lands, a pen stroke starts while it is down, the palm is ' +
      'cancelled mid-stroke, the pen finishes. One mask, from the pen alone.',
    async drive(page, openCdp, box) {
      const cdp = await openCdp();
      const palm = { x: box.x + box.width / 2 + 200, y: box.y + box.height / 2 + 120, id: 7 };
      const y = box.y + box.height / 2;
      const x0 = box.x + box.width / 2 - 150;
      await touch(cdp, 'touchStart', [palm]);
      await page.waitForTimeout(30);
      await pen(cdp, 'mousePressed', x0, y, 0.3);
      for (let k = 1; k <= 4; k++) await pen(cdp, 'mouseMoved', x0 + 10 * k, y, 0.3 + 0.05 * k);
      await touch(cdp, 'touchCancel', []);
      for (let k = 5; k <= 14; k++) await pen(cdp, 'mouseMoved', x0 + 10 * k, y + k, 0.6);
      await pen(cdp, 'mouseReleased', x0 + 140, y + 14, 0);
    },
  },
  {
    name: 'synthetic-touch-brush-then-cancelled-palm',
    context: 'General',
    tool: 'segmentationBrush',
    notes:
      'CDP touch: a finger paints a stroke and lifts; then a second contact lands ' +
      'elsewhere and the platform cancels it (a rejected palm), which must paint nothing; ' +
      'then the finger paints a second stroke, which a press the cancel failed to end ' +
      'would swallow, committing the palm instead.',
    async drive(page, openCdp, box) {
      const cdp = await openCdp();
      const y = box.y + box.height / 2 - 60;
      const x0 = box.x + box.width / 2 - 160;
      await touch(cdp, 'touchStart', [{ x: x0, y, id: 1 }]);
      for (let k = 1; k <= 12; k++) await touch(cdp, 'touchMove', [{ x: x0 + 12 * k, y, id: 1 }]);
      await touch(cdp, 'touchEnd', [{ x: x0 + 144, y, id: 1 }]);
      await page.waitForTimeout(150);
      const palm = { x: box.x + box.width / 2 + 180, y: box.y + box.height / 2 + 140, id: 2 };
      await touch(cdp, 'touchStart', [palm]);
      await touch(cdp, 'touchMove', [{ ...palm, x: palm.x + 4 }]);
      await page.waitForTimeout(40);
      await touch(cdp, 'touchCancel', []);
      await page.waitForTimeout(150);
      const y2 = y + 50;
      await touch(cdp, 'touchStart', [{ x: x0, y: y2, id: 3 }]);
      for (let k = 1; k <= 8; k++)
        await touch(cdp, 'touchMove', [{ x: x0 + 12 * k, y: y2, id: 3 }]);
      await touch(cdp, 'touchEnd', [{ x: x0 + 96, y: y2, id: 3 }]);
    },
  },
  {
    name: 'synthetic-touch-pinch-navigate',
    context: 'General',
    tool: 'navigate',
    notes:
      'CDP touch, in Navigate: two fingers pinch outwards, a zoom in of about 2x. ' +
      'No annotations; the view must end as zoomed and centred as recorded.',
    async drive(page, openCdp, box) {
      const cdp = await openCdp();
      const cx = box.x + box.width / 2 - 40;
      const cy = box.y + box.height / 2 + 20;
      const at = (k: number) => [
        { x: cx - 40 - 8 * k, y: cy - 10 - 2 * k, id: 1 },
        { x: cx + 40 + 8 * k, y: cy + 10 + 2 * k, id: 2 },
      ];
      await touch(cdp, 'touchStart', [at(0)[0]!]);
      await page.waitForTimeout(20);
      await touch(cdp, 'touchStart', at(0));
      for (let k = 1; k <= 12; k++) {
        await touch(cdp, 'touchMove', at(k));
        await page.waitForTimeout(16);
      }
      await touch(cdp, 'touchEnd', []);
      // The springs settle before the take stops.
      await page.waitForTimeout(1500);
    },
  },
];

/** Opens the app with the recorder on, in a scene's start state. */
async function openForScene(page: Page, scene: Scene, mode: 'headless' | 'panel'): Promise<Box> {
  await page.goto(mode === 'headless' ? '/?record=headless' : '/?record');
  await page.waitForSelector('[data-testid="tool-navigate"]', { timeout: 10_000 });
  await page.getByTestId('filmstrip-item-landscape').click();
  await page.getByRole('combobox').first().selectOption({ label: scene.context });
  await page.locator('canvas.upper-canvas').waitFor({ state: 'attached', timeout: 15_000 });
  await page.getByTestId(`tool-${scene.tool}`).click();
  await page.waitForTimeout(1000);
  const box = await page.locator('canvas.upper-canvas').boundingBox();
  if (!box) throw new Error('canvas not found');
  return box;
}

/**
 * A DevTools session opened on first use, for scenes driving touch or pen.
 * Only Chromium has one (`CDP_INPUT_ONLY`), so a mouse scene must not open it.
 */
function lazyCdp(page: Page): { open: () => Promise<CDPSession>; detach: () => Promise<void> } {
  let session: Promise<CDPSession> | undefined;
  return {
    open: () => (session ??= page.context().newCDPSession(page)),
    detach: async () => {
      if (session) await (await session).detach();
    },
  };
}

/** Records a scene through `window.__pointerRecorder`. */
async function recordScene(page: Page, scene: Scene): Promise<PointerRecording> {
  const box = await openForScene(page, scene, 'headless');
  const cdp = lazyCdp(page);
  await page.evaluate(
    ([name]) =>
      (
        window as unknown as { __pointerRecorder: { start(n: string, s: string): void } }
      ).__pointerRecorder.start(name, 'synthetic'),
    [scene.name] as const,
  );
  await scene.drive(page, cdp.open, box);
  await page.waitForTimeout(500);
  const raw = await page.evaluate(() =>
    (window as unknown as { __pointerRecorder: { stop(): unknown } }).__pointerRecorder.stop(),
  );
  await cdp.detach();
  return parsePointerRecording({ ...(raw as object), notes: scene.notes });
}

// ── Tests ─────────────────────────────────────────────────────────────────

test.describe('Pointer recordings', () => {
  test('without ?record nothing is installed', async ({ page }) => {
    await page.goto('/');
    await page.waitForSelector('[data-testid="tool-navigate"]', { timeout: 10_000 });
    expect(await page.evaluate(() => '__pointerRecorder' in window)).toBe(false);
    await expect(page.getByTestId('pointer-recorder')).toHaveCount(0);
  });

  test('there are fixtures to replay', () => {
    expect(fixtureFiles.length).toBeGreaterThan(0);
  });

  for (const file of fixtureFiles) {
    test(`replays ${file} to the annotations and view it recorded`, async ({
      page,
      browserName,
    }) => {
      const errors = collectErrors(page);
      const rec = loadRecording(`${FIXTURE_DIR}${file}`);
      await page.setViewportSize(rec.environment.viewport);
      const { problems } = await replayAndCompare(page, browserName, rec);
      expect(problems, `replaying ${file}`).toEqual([]);
      expect(errors).toEqual([]);
    });
  }

  test('round trip: a take recorded here replays, in a window of another size, to the same annotations', async ({
    page,
    browserName,
  }) => {
    const errors = collectErrors(page);
    // On Chromium, a touch take with a cancelled contact in it. The touch is
    // CDP-driven (`CDP_INPUT_ONLY`), so elsewhere the take is the mouse
    // rectangle: what this test is about, recording here and replaying
    // through image space in another window, does not need touch.
    const chromium = browserName === 'chromium';
    const rec = await recordScene(page, chromium ? SCENES[2]! : SCENES[0]!);
    if (chromium) {
      expect(rec.events.some((e) => 'pointerId' in e && e.type === 'pointercancel')).toBe(true);
    }
    expect(rec.expected.annotations).toHaveLength(1);
    // Through JSON, as a saved file would go.
    const reloaded = parsePointerRecording(JSON.parse(JSON.stringify(rec)) as unknown);
    await page.setViewportSize({ width: 1100, height: 660 });
    const { problems, map } = await replayAndCompare(page, browserName, reloaded);
    expect(problems).toEqual([]);
    // The cell is elsewhere in the smaller window, so the replay really did
    // land the input through image space rather than at the recorded pixels.
    const anchor = mapClient(map, reloaded.start.view!.anchor.client);
    expect(Math.hypot(anchor.x - map.c0.x, anchor.y - map.c0.y)).toBeGreaterThan(10);
    expect(errors).toEqual([]);
  });

  test('the panel records a take, leaves its own taps out, and saves it as a file', async ({
    page,
  }) => {
    const scene = SCENES[0]!;
    const box = await openForScene(page, scene, 'panel');
    const panel = page.getByTestId('pointer-recorder');
    await expect(panel).toBeVisible();
    // Clear of the image.
    const panelBox = (await panel.boundingBox())!;
    const overlaps =
      panelBox.x < box.x + box.width &&
      panelBox.x + panelBox.width > box.x &&
      panelBox.y < box.y + box.height &&
      panelBox.y + panelBox.height > box.y;
    expect(overlaps, 'the panel covers the image').toBe(false);

    await page.getByTestId('pointer-recorder-name').selectOption('finger-rectangle');
    await page.getByTestId('pointer-recorder-toggle').click();
    await expect(page.getByTestId('pointer-recorder-status')).toContainText('REC finger-rectangle');
    // A mouse scene: it opens no DevTools session, so it runs on any engine.
    const cdp = lazyCdp(page);
    await scene.drive(page, cdp.open, box);
    await cdp.detach();
    await expect(page.getByTestId('pointer-recorder-status')).toContainText(/pointer [1-9]/);
    await page.getByTestId('pointer-recorder-toggle').click();
    await expect(page.getByTestId('pointer-recorder-status')).toContainText(
      'Last: finger-rectangle',
    );

    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByTestId('pointer-recorder-download').click(),
    ]);
    expect(download.suggestedFilename()).toBe('finger-rectangle.json');
    const path = await download.path();
    const rec = parsePointerRecording(JSON.parse(readFileSync(path, 'utf8')) as unknown);
    expect(rec.expected.annotations).toHaveLength(1);
    expect(rec.start.app.activeTool).toBe('rectangle');
    // The Start and Stop taps went to the panel; none of it was recorded.
    expect(
      rec.targets.some((t) => t.kind === 'page' && t.testId?.startsWith('pointer-recorder')),
    ).toBe(false);
    const downs = rec.events.filter((e) => 'pointerId' in e && e.type === 'pointerdown');
    expect(downs).toHaveLength(1);
  });

  test.describe('fixture generation', () => {
    test.skip(
      !process.env['RECORD_POINTER_FIXTURES'],
      'set RECORD_POINTER_FIXTURES=1 to re-record the synthetic fixtures',
    );
    for (const scene of SCENES) {
      test(`records ${scene.name}`, async ({ page }) => {
        const rec = await recordScene(page, scene);
        expect(rec.events.length).toBeGreaterThan(0);
        writeFileSync(`${FIXTURE_DIR}${scene.name}.json`, JSON.stringify(rec) + '\n');
      });
    }
  });
});
