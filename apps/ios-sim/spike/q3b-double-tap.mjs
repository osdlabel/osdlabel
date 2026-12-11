// Q3 follow-up: a native double tap delivered only its first tap to the page.
// Finding: WebDriverAgent ends a W3C pointer chain at its first pointerUp (a
// chain with a 3 s pause before a second tap returned in < 1 s with one tap
// delivered), and `mobile: doubleTap` also delivered one tap. Workaround tried
// here: two pointer sources, the second pausing before its single tap.
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { BASE, OUT, log, openSafari, webContext, nativeContext, RECORDER_SRC } from './lib.mjs';

const driver = await openSafari();
await driver.url(`${BASE}/`);
await driver.waitUntil(
  () =>
    driver.execute(() => {
      const el = document.querySelector('.openseadragon-canvas');
      return !!(el && el.__osdViewer && el.__osdViewer.world.getItemCount() > 0);
    }),
  { timeout: 60_000, interval: 500 },
);
await driver.pause(800);

const tap = (id, p, delay) => ({
  type: 'pointer',
  id,
  parameters: { pointerType: 'touch' },
  actions: [
    { type: 'pause', duration: delay },
    { type: 'pointerMove', duration: 0, x: p.x, y: p.y },
    { type: 'pointerDown', button: 0 },
    { type: 'pause', duration: 50 },
    { type: 'pointerUp', button: 0 },
  ],
});
const variants = {
  'one chain, 2 taps, gap 3000': [
    {
      type: 'pointer',
      id: 'finger1',
      parameters: { pointerType: 'touch' },
      actions: [
        { type: 'pointerMove', duration: 0, x: 480, y: 740 },
        { type: 'pointerDown', button: 0 },
        { type: 'pause', duration: 50 },
        { type: 'pointerUp', button: 0 },
        { type: 'pause', duration: 3000 },
        { type: 'pointerDown', button: 0 },
        { type: 'pause', duration: 50 },
        { type: 'pointerUp', button: 0 },
      ],
    },
  ],
  'two sources, second delayed 150': [
    tap('f1', { x: 480, y: 740 }, 0),
    tap('f2', { x: 480, y: 740 }, 150),
  ],
  'two sources, second delayed 250': [
    tap('f1', { x: 480, y: 740 }, 0),
    tap('f2', { x: 482, y: 741 }, 250),
  ],
};
const out = [];
for (const [name, actions] of Object.entries(variants)) {
  await webContext(driver);
  await driver.execute(RECORDER_SRC);
  await nativeContext(driver);
  const t = Date.now();
  await driver.performActions(actions);
  const wall = Date.now() - t;
  await driver.releaseActions().catch(() => {});
  await driver.pause(800);
  await webContext(driver);
  const rec = await driver.execute('return window.__rec');
  const seq = rec
    .filter((e) => /^pointer(down|up)$|^dblclick$/.test(e.type))
    .map((e) => `${e.type}#${e.id ?? ''}@${e.t}`);
  log(`${name} (wall ${wall} ms): ${seq.join(' ')}`);
  out.push({ name, wall, rec });
}
writeFileSync(join(OUT, 'q3b.json'), JSON.stringify(out, null, 2));
await driver.deleteSession();
