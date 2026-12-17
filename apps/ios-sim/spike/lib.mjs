// Shared helpers for the iOS-simulator spike: an Appium/XCUITest session on
// Mobile Safari, context switching, native touch actions, and page probes.
import { remote } from 'webdriverio';
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const HERE = dirname(fileURLToPath(import.meta.url));
export const OUT = join(HERE, 'out');
mkdirSync(OUT, { recursive: true });

export const UDID = process.env.SIM_UDID ?? '5CA94E80-B949-4C11-A161-1D0B1427FA1F';
export const BASE = process.env.DEV_URL ?? 'http://localhost:5173';

export const t0 = Date.now();
export const log = (...a) => console.log(`[${((Date.now() - t0) / 1000).toFixed(1)}s]`, ...a);

export async function openSafari() {
  return remote({
    hostname: '127.0.0.1',
    port: 4723,
    logLevel: 'warn',
    connectionRetryTimeout: 600_000,
    capabilities: {
      platformName: 'iOS',
      browserName: 'Safari',
      'appium:automationName': 'XCUITest',
      'appium:udid': UDID,
      'appium:platformVersion': process.env.SIM_OS ?? '26.3',
      'appium:newCommandTimeout': 600,
      'appium:wdaLaunchTimeout': 600_000,
      'appium:wdaConnectionTimeout': 600_000,
      'appium:safariInitialUrl': 'about:blank',
      // Keep the Simulator window; we screenshot through it as well.
      'appium:isHeadless': false,
    },
  });
}

/** Simulator framebuffer screenshot, independent of the WebDriver session. */
export function simShot(name) {
  const file = join(OUT, `${name}.png`);
  execFileSync('xcrun', ['simctl', 'io', UDID, 'screenshot', file], { stdio: 'ignore' });
  return file;
}

/** WebDriver screenshot (whatever the current context returns). */
export async function wdShot(driver, name) {
  const file = join(OUT, `${name}.png`);
  writeFileSync(file, Buffer.from(await driver.takeScreenshot(), 'base64'));
  return file;
}

export async function webContext(driver) {
  const ctxs = await driver.getContexts();
  const web = ctxs.find((c) => String(typeof c === 'string' ? c : c.id).startsWith('WEBVIEW'));
  if (!web) throw new Error(`no web context in ${JSON.stringify(ctxs)}`);
  await driver.switchContext(typeof web === 'string' ? web : web.id);
}

export async function nativeContext(driver) {
  await driver.switchContext('NATIVE_APP');
}

/** Installs a capture-phase recorder of pointer/touch/gesture events on window. */
export const RECORDER_SRC = `(() => {
  const log = (window.__rec = []);
  const pick = (e) => {
    const r = { type: e.type, t: Math.round(e.timeStamp) };
    if ('pointerType' in e) {
      Object.assign(r, { pt: e.pointerType, id: e.pointerId, prim: e.isPrimary,
        x: Math.round(e.clientX * 10) / 10, y: Math.round(e.clientY * 10) / 10,
        p: e.pressure, co: e.getCoalescedEvents ? e.getCoalescedEvents().length : -1,
        tgt: e.target && (e.target.className || e.target.tagName) });
    } else if (e.touches) {
      r.n = e.touches.length; r.ch = e.changedTouches.length;
      const c = e.changedTouches[0];
      if (c) { r.x = Math.round(c.clientX * 10) / 10; r.y = Math.round(c.clientY * 10) / 10; r.tid = c.identifier; }
    } else if ('scale' in e) { r.scale = e.scale; r.rot = e.rotation; }
    log.push(r);
  };
  for (const ty of ['pointerdown','pointermove','pointerup','pointercancel',
    'touchstart','touchmove','touchend','touchcancel','gesturestart','gesturechange','gestureend',
    'dblclick','contextmenu'])
    window.addEventListener(ty, pick, { capture: true, passive: true });
  return true;
})()`;

/** One-finger W3C touch path in native points. */
export async function nativeDrag(
  driver,
  from,
  to,
  { steps = 20, durationMs = 500, holdMs = 0, pressMs = 100 } = {},
) {
  const actions = [
    { type: 'pointerMove', duration: 0, x: Math.round(from.x), y: Math.round(from.y) },
    { type: 'pointerDown', button: 0 },
    { type: 'pause', duration: pressMs },
  ];
  for (let i = 1; i <= steps; i++) {
    actions.push({
      type: 'pointerMove',
      duration: Math.round(durationMs / steps),
      x: Math.round(from.x + ((to.x - from.x) * i) / steps),
      y: Math.round(from.y + ((to.y - from.y) * i) / steps),
    });
  }
  if (holdMs) actions.push({ type: 'pause', duration: holdMs });
  actions.push({ type: 'pointerUp', button: 0 });
  await driver.performActions([
    { type: 'pointer', id: 'finger1', parameters: { pointerType: 'touch' }, actions },
  ]);
  await driver.releaseActions().catch(() => {});
}

/** Two-finger pinch about a centre, from d0 to d1 total finger separation (points). */
export async function nativePinch(driver, c, d0, d1, { steps = 10, durationMs = 600 } = {}) {
  const finger = (id, sign) => {
    const acts = [
      {
        type: 'pointerMove',
        duration: 0,
        x: Math.round(c.x + (sign * d0) / 2),
        y: Math.round(c.y),
      },
      { type: 'pointerDown', button: 0 },
      { type: 'pause', duration: 100 },
    ];
    for (let i = 1; i <= steps; i++) {
      const d = d0 + ((d1 - d0) * i) / steps;
      acts.push({
        type: 'pointerMove',
        duration: Math.round(durationMs / steps),
        x: Math.round(c.x + (sign * d) / 2),
        y: Math.round(c.y),
      });
    }
    acts.push({ type: 'pointerUp', button: 0 });
    return { type: 'pointer', id, parameters: { pointerType: 'touch' }, actions: acts };
  };
  await driver.performActions([finger('f1', -1), finger('f2', 1)]);
  await driver.releaseActions().catch(() => {});
}

export async function nativeTap(driver, p, holdMs = 50) {
  await driver.performActions([
    {
      type: 'pointer',
      id: 'finger1',
      parameters: { pointerType: 'touch' },
      actions: [
        { type: 'pointerMove', duration: 0, x: Math.round(p.x), y: Math.round(p.y) },
        { type: 'pointerDown', button: 0 },
        { type: 'pause', duration: holdMs },
        { type: 'pointerUp', button: 0 },
      ],
    },
  ]);
  await driver.releaseActions().catch(() => {});
}

/**
 * Calibrate native-point -> clientX/Y by tapping two native points inside the
 * page and reading the pointerdown each produced. Returns {sx, sy, ox, oy}
 * with client = (native - o) / s, so native = client * s + o.
 */
export async function calibrate(driver, a = { x: 200, y: 500 }, b = { x: 600, y: 900 }) {
  await webContext(driver);
  await driver.execute(`window.__cal = []; if (!window.__calInstalled) { window.__calInstalled = true;
    window.addEventListener('pointerdown', (e) => window.__cal.push({x: e.clientX, y: e.clientY}), {capture: true}); }`);
  await nativeContext(driver);
  await nativeTap(driver, a);
  await driver.pause(400);
  await nativeTap(driver, b);
  await driver.pause(400);
  await webContext(driver);
  const cal = await driver.execute('return window.__cal');
  if (cal.length < 2)
    throw new Error(`calibration saw ${cal.length} pointerdowns: ${JSON.stringify(cal)}`);
  const [ca, cb] = cal.slice(-2);
  const sx = (b.x - a.x) / (cb.x - ca.x);
  const sy = (b.y - a.y) / (cb.y - ca.y);
  return { sx, sy, ox: a.x - ca.x * sx, oy: a.y - ca.y * sy, taps: [ca, cb] };
}

export const toNative = (cal, p) => ({ x: p.x * cal.sx + cal.ox, y: p.y * cal.sy + cal.oy });

/** Client-space centre of the first element matching a selector. */
export async function centreOf(driver, selector) {
  return driver.execute((sel) => {
    const el = document.querySelector(sel);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height };
  }, selector);
}

export async function readAnnotations(driver) {
  return driver.execute(() => {
    const el = document.querySelector('[data-testid="annotations-json"]');
    const byImage = JSON.parse((el && el.textContent) || '{}');
    return Object.values(byImage).flatMap((m) => Object.values(m));
  });
}

export async function osdZoom(driver) {
  return driver.execute(() => {
    const el = document.querySelector('.openseadragon-canvas');
    return el && el.__osdViewer ? el.__osdViewer.viewport.getZoom(true) : null;
  });
}

export async function waitFor(
  fn,
  { timeout = 20_000, interval = 250, message = 'condition' } = {},
) {
  const end = Date.now() + timeout;
  let last;
  while (Date.now() < end) {
    last = await fn();
    if (last) return last;
    await new Promise((r) => setTimeout(r, interval));
  }
  throw new Error(`timed out waiting for ${message} (last=${JSON.stringify(last)})`);
}
