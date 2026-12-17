// Q1: drive Mobile Safari in the simulator (session, JS, screenshot).
// Q2: probe the canvas area limit and a few environment facts.
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { BASE, OUT, log, openSafari, wdShot, simShot } from './lib.mjs';

const tStart = Date.now();
log('creating session');
const driver = await openSafari();
const tSession = Date.now();
log(`session up in ${((tSession - tStart) / 1000).toFixed(1)}s`, driver.capabilities);

await driver.url(`${BASE}/`);
await driver.waitUntil(
  () => driver.execute(() => !!document.querySelector('[data-testid="tool-navigate"]')),
  { timeout: 60_000, interval: 500 },
);
const tPage = Date.now();
log(`app loaded in ${((tPage - tSession) / 1000).toFixed(1)}s`);

const env = await driver.execute(() => ({
  ua: navigator.userAgent,
  dpr: window.devicePixelRatio,
  maxTouchPoints: navigator.maxTouchPoints,
  ongesturestart: 'ongesturestart' in window,
  ontouchstart: 'ontouchstart' in window,
  pointerFine: matchMedia('(pointer: fine)').matches,
  pointerCoarse: matchMedia('(pointer: coarse)').matches,
  inner: [innerWidth, innerHeight],
  screen: [screen.width, screen.height],
  framework: document.documentElement.dataset.framework,
}));
log('env', env);

const sizes = [4096, 4097, 5000, 8192, 16384];
const canvases = await driver.execute((sizes) => {
  return sizes.map((s) => {
    const c = document.createElement('canvas');
    c.width = s;
    c.height = s;
    const ctx = c.getContext('2d');
    const r = {
      size: `${s}x${s}`,
      area: s * s,
      overLimit: s * s > 16777216,
      ctxNull: ctx === null,
    };
    if (!ctx) return r;
    try {
      ctx.fillStyle = 'rgb(200,100,50)';
      ctx.fillRect(0, 0, s, s);
      const d = ctx.getImageData(s - 2, s - 2, 1, 1).data;
      r.pixel = [d[0], d[1], d[2], d[3]];
      r.nonZero = d[3] !== 0;
    } catch (e) {
      r.error = String(e);
    }
    try {
      r.dataUrlLen = c.toDataURL().length;
    } catch (e) {
      r.dataUrlErr = String(e);
    }
    c.width = 0;
    c.height = 0;
    return r;
  });
}, sizes);
for (const c of canvases) log('canvas', JSON.stringify(c));

// Also try a non-square over-limit canvas, and how much fits across.
const extra = await driver.execute(() => {
  const probe = (w, h) => {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d');
    if (!ctx) return { w, h, ctxNull: true };
    ctx.fillStyle = '#f00';
    ctx.fillRect(0, 0, w, h);
    const a = ctx.getImageData(w - 1, h - 1, 1, 1).data[3];
    c.width = 0;
    return { w, h, ctxNull: false, alpha: a };
  };
  return [probe(16384, 1024), probe(4096, 4096), probe(4096, 4097), probe(32767, 512)];
});
for (const c of extra) log('canvas-extra', JSON.stringify(c));

const shot1 = await wdShot(driver, 'q1-webdriver-screenshot');
const shot2 = simShot('q1-simctl-screenshot');
log('screenshots', shot1, shot2);

writeFileSync(
  join(OUT, 'q1-q2.json'),
  JSON.stringify(
    {
      timings: { sessionSec: (tSession - tStart) / 1000, pageSec: (tPage - tSession) / 1000 },
      capabilities: driver.capabilities,
      env,
      canvases,
      extra,
    },
    null,
    2,
  ),
);
await driver.deleteSession();
log('done');
