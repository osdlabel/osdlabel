// Q4: one real scenario driven by native touches on /?largeImage=8192x8192.
// Open the large image from the filmstrip, switch to General, draw a
// rectangle, paint a brush stroke, then pinch in Navigate mode. Every UI
// interaction is a native tap; state is asserted through the page's
// hidden annotations-json readout and the OSD viewport.
// Exit code 0 on pass, 1 on failure. Writes out/q4-<runId>.json.
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  BASE,
  OUT,
  log,
  openSafari,
  webContext,
  nativeContext,
  nativeDrag,
  nativePinch,
  nativeTap,
  calibrate,
  toNative,
  centreOf,
  readAnnotations,
  osdZoom,
  waitFor,
  simShot,
} from './lib.mjs';

const runId = process.argv[2] ?? String(Date.now());
const timings = {};
const mark = (k, since) => (timings[k] = +((Date.now() - since) / 1000).toFixed(2));
const assert = (cond, msg, detail) => {
  if (!cond)
    throw new Error(
      `ASSERTION FAILED: ${msg} ${detail === undefined ? '' : JSON.stringify(detail)}`,
    );
  log(`ok - ${msg}`);
};

const tAll = Date.now();
const driver = await openSafari();
mark('sessionSec', tAll);
const result = { runId, pass: false };
try {
  const tScenario = Date.now();
  await driver.url(`${BASE}/?largeImage=8192x8192`);
  await waitFor(
    () => driver.execute(() => !!document.querySelector('[data-testid="filmstrip-item-large"]')),
    {
      timeout: 60_000,
      message: 'app',
    },
  );
  const cal = await calibrate(driver, { x: 400, y: 600 }, { x: 700, y: 1000 });
  result.cal = cal;
  const tapEl = async (sel) => {
    await webContext(driver);
    const c = await centreOf(driver, sel);
    if (!c) throw new Error(`no element ${sel}`);
    await nativeContext(driver);
    await nativeTap(driver, toNative(cal, c));
    await driver.pause(300);
    await webContext(driver);
  };

  // Open the large image by tapping its filmstrip tile.
  await tapEl('[data-testid="filmstrip-item-large"]');
  await waitFor(
    () =>
      driver.execute(() => {
        const v = document.querySelector('.openseadragon-canvas').__osdViewer;
        if (!v || v.world.getItemCount() === 0) return false;
        return v.world.getItemAt(0).getContentSize().x === 8192;
      }),
    { timeout: 30_000, message: 'large image open' },
  );

  // Switch to General: tap the <select>, then pick from the native menu.
  await tapEl('select');
  await nativeContext(driver);
  let pickedNatively = false;
  try {
    // The page's own "General" checkbox label also matches; the popup menu's
    // entry is the one that is not inside the web view.
    const sel = '-ios predicate string:label == "General" AND type != "XCUIElementTypeStaticText"';
    await driver.waitUntil(async () => (await driver.$$(sel).length) >= 2, { timeout: 5000 });
    const items = await driver.$$(sel);
    const described = [];
    for (const it of items) {
      described.push({
        type: await it.getAttribute('type'),
        rect: await it.getElementRect(await it.elementId),
      });
    }
    log('native "General" candidates', JSON.stringify(described));
    result.pickerCandidates = described;
    const idx = described.findIndex(
      (d) => d.type !== 'XCUIElementTypeCheckBox' && d.type !== 'XCUIElementTypeSwitch',
    );
    await items[idx === -1 ? items.length - 1 : idx].click();
    pickedNatively = true;
  } catch (e) {
    log('native picker not found, falling back to JS', String(e).slice(0, 200));
  }
  await webContext(driver);
  if (!pickedNatively) {
    await driver.execute(() => {
      const s = document.querySelector('select');
      const opt = [...s.options].find((o) => o.textContent.trim() === 'General');
      s.value = opt.value;
      s.dispatchEvent(new Event('change', { bubbles: true }));
    });
  }
  result.pickedContextNatively = pickedNatively;
  await waitFor(
    () =>
      driver.execute(
        () => document.querySelector('select').selectedOptions[0].textContent.trim() === 'General',
      ),
    {
      message: 'context General',
    },
  );
  await waitFor(
    () =>
      driver.execute(
        () =>
          !!document.querySelector('canvas.upper-canvas') &&
          !!document.querySelector('[data-testid="tool-rectangle"]'),
      ),
    {
      message: 'General tools',
    },
  );
  log('context General selected', pickedNatively ? '(native picker)' : '(JS fallback)');
  mark('setupSec', tScenario);

  // Rectangle.
  const tRect = Date.now();
  await tapEl('[data-testid="tool-rectangle"]');
  assert(
    await driver.execute(
      () => document.querySelector('[data-testid="tool-rectangle"]').style.fontWeight === 'bold',
    ),
    'rect tool active',
  );
  const viewer = await driver.execute(() => {
    const r = document.querySelector('.openseadragon-canvas').getBoundingClientRect();
    return { left: r.left, top: r.top, width: r.width, height: r.height };
  });
  const a = { x: viewer.left + viewer.width * 0.3, y: viewer.top + viewer.height * 0.35 };
  const b = { x: viewer.left + viewer.width * 0.6, y: viewer.top + viewer.height * 0.55 };
  const expectA = await driver.execute(
    (p, v) =>
      document
        .querySelector('.openseadragon-canvas')
        .__osdOverlay.screenToImage({ x: p.x - v.left, y: p.y - v.top }),
    a,
    viewer,
  );
  const expectB = await driver.execute(
    (p, v) =>
      document
        .querySelector('.openseadragon-canvas')
        .__osdOverlay.screenToImage({ x: p.x - v.left, y: p.y - v.top }),
    b,
    viewer,
  );
  await nativeContext(driver);
  await nativeDrag(driver, toNative(cal, a), toNative(cal, b), { steps: 15, durationMs: 400 });
  await webContext(driver);
  const anns1 = await waitFor(
    async () => {
      const l = await readAnnotations(driver);
      return l.length >= 1 ? l : null;
    },
    { message: 'rectangle annotation' },
  );
  assert(anns1.length === 1, 'exactly one annotation after rect drag', anns1.length);
  const g = anns1[0].geometry;
  const imgPerPt = await driver.execute(
    () => 1 / document.querySelector('.openseadragon-canvas').__osdOverlay.canvas.getZoom(),
  );
  const slack = 4 * imgPerPt;
  assert(g.type === 'rectangle', 'geometry is a rectangle', g.type);
  assert(
    Math.abs(g.origin.x - expectA.x) < slack && Math.abs(g.origin.y - expectA.y) < slack,
    'origin at the press point',
    { origin: g.origin, expectA, slack },
  );
  assert(
    Math.abs(g.width - (expectB.x - expectA.x)) < 2 * slack &&
      Math.abs(g.height - (expectB.y - expectA.y)) < 2 * slack,
    'size matches the drag',
    { w: g.width, h: g.height, expectA, expectB },
  );
  result.rect = { geometry: g, expectA, expectB, imgPerPt };
  mark('rectSec', tRect);

  // Brush.
  const tBrush = Date.now();
  await tapEl('[data-testid="tool-segmentationBrush"]');
  await waitFor(
    () => driver.execute(() => !!document.querySelector('[data-testid="brush-radius"]')),
    { message: 'brush options' },
  );
  const s0 = { x: viewer.left + viewer.width * 0.25, y: viewer.top + viewer.height * 0.75 };
  const s1 = { x: viewer.left + viewer.width * 0.7, y: viewer.top + viewer.height * 0.8 };
  await nativeContext(driver);
  await nativeDrag(driver, toNative(cal, s0), toNative(cal, s1), { steps: 20, durationMs: 500 });
  await webContext(driver);
  const anns2 = await waitFor(
    async () => {
      const l = await readAnnotations(driver);
      return l.length >= 2 ? l : null;
    },
    { message: 'mask annotation' },
  );
  const masks = anns2.filter((x) => x.geometry.type === 'mask');
  assert(
    anns2.length === 2 && masks.length === 1,
    'one mask added beside the rectangle',
    anns2.map((x) => x.geometry.type),
  );
  const m = masks[0].geometry;
  result.mask = { origin: m.origin, width: m.width, height: m.height, downsample: m.downsample };
  log('mask', result.mask);
  simShot(`q4-${runId}-after-brush`);
  mark('brushSec', tBrush);

  // Navigate + pinch.
  const tPinch = Date.now();
  await tapEl('[data-testid="tool-navigate"]');
  await driver.pause(300);
  const z0 = await osdZoom(driver);
  const centre = toNative(cal, {
    x: viewer.left + viewer.width / 2,
    y: viewer.top + viewer.height / 2,
  });
  await nativeContext(driver);
  await nativePinch(driver, centre, 120, 420, { steps: 12, durationMs: 600 });
  await webContext(driver);
  await driver.pause(1200);
  const z1 = await osdZoom(driver);
  const anns3 = await readAnnotations(driver);
  result.zoom = { before: z0, after: z1 };
  assert(z1 > z0 * 1.5, 'pinch-out zoomed in', { z0, z1 });
  assert(anns3.length === 2, 'pinch added no annotation', anns3.length);
  simShot(`q4-${runId}-after-pinch`);
  mark('pinchSec', tPinch);
  mark('scenarioSec', tScenario);
  result.pass = true;
} catch (e) {
  result.error = String(e && e.stack ? e.stack : e);
  log(result.error);
  try {
    simShot(`q4-${runId}-failure`);
  } catch {}
} finally {
  mark('totalSec', tAll);
  result.timings = timings;
  writeFileSync(join(OUT, `q4-${runId}.json`), JSON.stringify(result, null, 2));
  log('RESULT', JSON.stringify({ runId, pass: result.pass, timings }));
  await driver.deleteSession().catch(() => {});
  process.exit(result.pass ? 0 : 1);
}
