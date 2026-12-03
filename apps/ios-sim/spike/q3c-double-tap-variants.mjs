// Q3 follow-up to q3b: a second tap placed after a pointerUp in one W3C
// chain. With a pointerMove between up and down, WDA emits overlapping
// touches (a second pointerdown before the first pointerup) rather than two
// clean taps; see README.
import { BASE, log, openSafari, webContext, nativeContext, RECORDER_SRC } from './lib.mjs';
const driver = await openSafari();
await driver.url(`${BASE}/`);
await driver.waitUntil(
  () => driver.execute(() => !!document.querySelector('.openseadragon-canvas')),
  { timeout: 60_000 },
);
await driver.pause(800);
const variants = {
  'up, pause 120, move 0, down': [
    {
      type: 'pointer',
      id: 'f1',
      parameters: { pointerType: 'touch' },
      actions: [
        { type: 'pointerMove', duration: 0, x: 480, y: 740 },
        { type: 'pointerDown', button: 0 },
        { type: 'pause', duration: 50 },
        { type: 'pointerUp', button: 0 },
        { type: 'pause', duration: 120 },
        { type: 'pointerMove', duration: 0, x: 482, y: 742 },
        { type: 'pointerDown', button: 0 },
        { type: 'pause', duration: 50 },
        { type: 'pointerUp', button: 0 },
      ],
    },
  ],
  'two taps, second via move with duration 10': [
    {
      type: 'pointer',
      id: 'f1',
      parameters: { pointerType: 'touch' },
      actions: [
        { type: 'pointerMove', duration: 0, x: 480, y: 740 },
        { type: 'pointerDown', button: 0 },
        { type: 'pause', duration: 50 },
        { type: 'pointerUp', button: 0 },
        { type: 'pointerMove', duration: 120, x: 482, y: 742 },
        { type: 'pointerDown', button: 0 },
        { type: 'pause', duration: 50 },
        { type: 'pointerUp', button: 0 },
      ],
    },
  ],
};
for (const [name, actions] of Object.entries(variants)) {
  await webContext(driver);
  await driver.execute(RECORDER_SRC);
  await nativeContext(driver);
  const t = Date.now();
  await driver.performActions(actions);
  const wall = Date.now() - t;
  await driver.pause(800);
  await webContext(driver);
  const rec = await driver.execute('return window.__rec');
  log(
    name,
    `wall ${wall}`,
    rec
      .filter((e) => /^pointer(down|up)$/.test(e.type))
      .map((e) => `${e.type}#${e.id % 1000}(${e.x},${e.y})@${e.t}`)
      .join(' '),
  );
}
await driver.deleteSession();
