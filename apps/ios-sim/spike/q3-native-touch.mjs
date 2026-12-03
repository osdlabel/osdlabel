// Q3: do native (XCUITest) touches reach Safari as real pointer/touch/gesture
// events? Records every event in capture phase, performs a drag, a pinch, a
// long-press and a double tap in NATIVE_APP, then dumps the recordings.
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  BASE,
  OUT,
  log,
  openSafari,
  webContext,
  nativeContext,
  RECORDER_SRC,
  nativeDrag,
  nativePinch,
  calibrate,
  toNative,
  simShot,
} from './lib.mjs';

const tStart = Date.now();
const driver = await openSafari();
log(`session up in ${((Date.now() - tStart) / 1000).toFixed(1)}s`);
await driver.url(`${BASE}/`);
await driver.waitUntil(
  () =>
    driver.execute(() => {
      const el = document.querySelector('.openseadragon-canvas');
      return !!(el && el.__osdViewer && el.__osdViewer.world.getItemCount() > 0);
    }),
  { timeout: 60_000, interval: 500 },
);
await driver.pause(1000);

// How the page sits in the screen, from the page's own point of view.
const pageGeom = await driver.execute(() => ({
  inner: [innerWidth, innerHeight],
  outer: [outerWidth, outerHeight],
  screen: [screen.width, screen.height],
  screenY: window.screenY,
  vv: window.visualViewport && {
    scale: visualViewport.scale,
    offsetTop: visualViewport.offsetTop,
    w: visualViewport.width,
    h: visualViewport.height,
  },
  viewer: (() => {
    const r = document.querySelector('.openseadragon-canvas').getBoundingClientRect();
    return { left: r.left, top: r.top, width: r.width, height: r.height };
  })(),
}));
log('page geometry', pageGeom);

// Native view of the web view's frame.
await nativeContext(driver);
const winRect = await driver.getWindowRect();
let webViewRect = null;
try {
  const wv = await driver.$('-ios class chain:**/XCUIElementTypeWebView');
  webViewRect = await driver.getElementRect(await wv.elementId);
} catch (e) {
  webViewRect = { error: String(e) };
}
log('native window rect', winRect, 'webview rect', webViewRect);

const cal = await calibrate(driver, { x: 300, y: 600 }, { x: 700, y: 1000 });
log('calibration (native = client*s + o)', cal);

const runGesture = async (name, fn) => {
  await webContext(driver);
  await driver.execute(RECORDER_SRC);
  await nativeContext(driver);
  const t = Date.now();
  await fn();
  const wall = Date.now() - t;
  await driver.pause(600);
  await webContext(driver);
  const rec = await driver.execute('return window.__rec');
  log(`${name}: ${rec.length} events, action wall time ${wall} ms`);
  return { name, wallMs: wall, events: rec };
};

const v = pageGeom.viewer;
const centreClient = { x: v.left + v.width / 2, y: v.top + v.height / 2 };
const c = toNative(cal, centreClient);

const results = [];
results.push(
  await runGesture('drag-500ms', () =>
    nativeDrag(
      driver,
      { x: c.x - 150, y: c.y - 100 },
      { x: c.x + 150, y: c.y + 100 },
      { steps: 25, durationMs: 500 },
    ),
  ),
);
results.push(
  await runGesture('pinch-out', () =>
    nativePinch(driver, c, 100, 400, { steps: 12, durationMs: 600 }),
  ),
);
results.push(
  await runGesture('long-press-800ms', () =>
    driver.performActions([
      {
        type: 'pointer',
        id: 'finger1',
        parameters: { pointerType: 'touch' },
        actions: [
          { type: 'pointerMove', duration: 0, x: Math.round(c.x), y: Math.round(c.y + 150) },
          { type: 'pointerDown', button: 0 },
          { type: 'pause', duration: 800 },
          { type: 'pointerUp', button: 0 },
        ],
      },
    ]),
  ),
);
results.push(
  await runGesture('double-tap', () =>
    driver.performActions([
      {
        type: 'pointer',
        id: 'finger1',
        parameters: { pointerType: 'touch' },
        actions: [
          { type: 'pointerMove', duration: 0, x: Math.round(c.x - 100), y: Math.round(c.y) },
          { type: 'pointerDown', button: 0 },
          { type: 'pause', duration: 50 },
          { type: 'pointerUp', button: 0 },
          { type: 'pause', duration: 100 },
          { type: 'pointerDown', button: 0 },
          { type: 'pause', duration: 50 },
          { type: 'pointerUp', button: 0 },
        ],
      },
    ]),
  ),
);
// XCUITest's own gesture commands, for comparison with W3C actions.
results.push(
  await runGesture('mobile:doubleTap', () =>
    driver.execute('mobile: doubleTap', { x: Math.round(c.x), y: Math.round(c.y) }),
  ),
);
results.push(
  await runGesture('mobile:touchAndHold', () =>
    driver.execute('mobile: touchAndHold', {
      x: Math.round(c.x),
      y: Math.round(c.y),
      duration: 0.8,
    }),
  ),
);
results.push(
  await runGesture('mobile:dragFromToForDuration', () =>
    driver.execute('mobile: dragFromToForDuration', {
      fromX: Math.round(c.x - 150),
      fromY: Math.round(c.y),
      toX: Math.round(c.x + 150),
      toY: Math.round(c.y),
      duration: 0.5,
    }),
  ),
);
simShot('q3-after-gestures');

writeFileSync(
  join(OUT, 'q3.json'),
  JSON.stringify({ pageGeom, winRect, webViewRect, cal, results }, null, 2),
);

// Compact summary per gesture.
for (const r of results) {
  const counts = {};
  for (const e of r.events) counts[e.type] = (counts[e.type] ?? 0) + 1;
  const pm = r.events.filter((e) => e.type === 'pointermove');
  const gaps = pm.slice(1).map((e, i) => e.t - pm[i].t);
  const span = r.events.length ? r.events.at(-1).t - r.events[0].t : 0;
  const ids = [
    ...new Set(
      r.events.filter((e) => e.id !== undefined).map((e) => `${e.pt}#${e.id}${e.prim ? '*' : ''}`),
    ),
  ];
  log(
    r.name,
    JSON.stringify({
      counts,
      spanMs: span,
      pointers: ids,
      pmGapMs: gaps.length
        ? {
            min: Math.min(...gaps),
            max: Math.max(...gaps),
            mean: +(gaps.reduce((a, b) => a + b, 0) / gaps.length).toFixed(1),
          }
        : null,
      coalesced: pm.map((e) => e.co).join(','),
    }),
  );
}
await driver.deleteSession();
