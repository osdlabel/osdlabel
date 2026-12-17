// Q6: can the simulator be driven with pointerType "pen"? Tries W3C actions
// with pen and mouse pointer types through XCUITest and records what the page
// sees. Also (Q2 follow-up) bisects the largest square 2D canvas Safari in the
// simulator will actually back with pixels.
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { BASE, OUT, log, openSafari, webContext, nativeContext, RECORDER_SRC } from './lib.mjs';

const driver = await openSafari();
await driver.url(`${BASE}/`);
await driver.waitUntil(
  () => driver.execute(() => !!document.querySelector('.openseadragon-canvas')),
  { timeout: 60_000 },
);
const out = { pointerTypes: {} };

for (const pointerType of ['pen', 'mouse', 'touch']) {
  await webContext(driver);
  await driver.execute(RECORDER_SRC);
  await nativeContext(driver);
  let error = null;
  try {
    await driver.performActions([
      {
        type: 'pointer',
        id: 'p1',
        parameters: { pointerType },
        actions: [
          { type: 'pointerMove', duration: 0, x: 480, y: 740 },
          { type: 'pointerDown', button: 0 },
          { type: 'pointerMove', duration: 200, x: 560, y: 780 },
          { type: 'pointerUp', button: 0 },
        ],
      },
    ]);
  } catch (e) {
    error = String(e.message ?? e).split('\n')[0];
  }
  await driver.releaseActions().catch(() => {});
  await driver.pause(500);
  await webContext(driver);
  const rec = await driver.execute('return window.__rec');
  const types = [...new Set(rec.filter((e) => e.pt).map((e) => e.pt))];
  log(
    `pointerType ${pointerType}: error=${error} page pointerTypes=${JSON.stringify(types)} events=${rec.length}`,
  );
  out.pointerTypes[pointerType] = { error, pagePointerTypes: types, events: rec.length };
}

// Largest square canvas that reads back a pixel.
out.canvasEdge = await driver.execute(() => {
  const works = (s) => {
    const c = document.createElement('canvas');
    c.width = s;
    c.height = s;
    const ctx = c.getContext('2d');
    if (!ctx) return false;
    ctx.fillStyle = '#f00';
    ctx.fillRect(s - 1, s - 1, 1, 1);
    const ok = ctx.getImageData(s - 1, s - 1, 1, 1).data[3] === 255;
    c.width = 0;
    c.height = 0;
    return ok;
  };
  let lo = 8192,
    hi = 16384;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (works(mid)) lo = mid;
    else hi = mid;
  }
  return { largestSquare: lo, area: lo * lo, firstFailing: hi, failingArea: hi * hi };
});
log('canvas edge', out.canvasEdge);
writeFileSync(join(OUT, 'q6.json'), JSON.stringify(out, null, 2));
await driver.deleteSession();
