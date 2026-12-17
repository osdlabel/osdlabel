// The WebDriver session on Mobile Safari: context switching, the native-point
// calibration, and native gestures given in page (client CSS px) coordinates.
import { join } from 'node:path';
import type { remote } from 'webdriverio';
import { config } from './config.ts';
import { log, sleep } from './log.ts';
import { screenshot } from './sim.ts';
import { framesDuration, framesToSources, type Frame, type Point } from './touch.ts';

export type Driver = Awaited<ReturnType<typeof remote>>;

/** native = client * s + o, per axis. */
export interface Calibration {
  readonly sx: number;
  readonly sy: number;
  readonly ox: number;
  readonly oy: number;
}

/** What has to stay the same for a calibration to stay valid. */
interface ViewportKey {
  readonly innerWidth: number;
  readonly innerHeight: number;
  readonly outerHeight: number;
  readonly vvOffsetTop: number;
  readonly vvScale: number;
}

/** Work to run beside a gesture, `atMs` after it starts (e.g. a system event). */
export interface Concurrent {
  readonly atMs: number;
  readonly run: () => unknown;
}

export class Device {
  readonly driver: Driver;
  readonly udid: string;
  private context: 'web' | 'native' | 'unknown' = 'unknown';
  private webContextId: string | null = null;
  private calibration: Calibration | null = null;
  private calibrationKey: string | null = null;

  constructor(driver: Driver, udid: string) {
    this.driver = driver;
    this.udid = udid;
  }

  async web(): Promise<void> {
    if (this.context === 'web') return;
    if (this.webContextId) {
      try {
        await this.driver.switchContext(this.webContextId);
        this.context = 'web';
        return;
      } catch {
        this.webContextId = null;
      }
    }
    for (let attempt = 0; attempt < 20; attempt++) {
      const contexts = await this.driver.getContexts();
      const ids = contexts.map((c) => (typeof c === 'string' ? c : c.id));
      // Safari lists one WEBVIEW per tab; the last is the newest.
      const web = ids.filter((id) => id.startsWith('WEBVIEW')).at(-1);
      if (web) {
        await this.driver.switchContext(web);
        this.webContextId = web;
        this.context = 'web';
        return;
      }
      await sleep(500);
    }
    throw new Error('Safari exposed no WEBVIEW context');
  }

  async native(): Promise<void> {
    if (this.context === 'native') return;
    await this.driver.switchContext('NATIVE_APP');
    this.context = 'native';
  }

  /** Forget the context (after a navigation, Safari may hand out a new one). */
  resetContext(): void {
    this.context = 'unknown';
    this.webContextId = null;
  }

  /** Runs a function in the page. Arguments and result must be JSON. */
  async run<R, A extends unknown[]>(fn: (...args: A) => R, ...args: A): Promise<Awaited<R>> {
    await this.web();
    // webdriverio's execute() is typed over its own argument tuple; the
    // function and its JSON arguments go to the page unchanged.
    const execute = this.driver.execute.bind(this.driver) as unknown as (
      script: (...a: A) => R,
      ...a: A
    ) => Promise<unknown>;
    return (await execute(fn, ...args)) as Awaited<R>;
  }

  toNative(p: Point): Point {
    const c = this.calibration;
    if (!c) throw new Error('not calibrated');
    return { x: p.x * c.sx + c.ox, y: p.y * c.sy + c.oy };
  }

  /** Native screen point to page coordinates (inverse of toNative). */
  toPage(p: Point): Point {
    const c = this.calibration;
    if (!c) throw new Error('not calibrated');
    return { x: (p.x - c.ox) / c.sx, y: (p.y - c.oy) / c.sy };
  }

  private async viewportKey(): Promise<string> {
    const key = await this.run(
      (): ViewportKey => ({
        innerWidth: window.innerWidth,
        innerHeight: window.innerHeight,
        outerHeight: window.outerHeight,
        vvOffsetTop: Math.round(window.visualViewport?.offsetTop ?? 0),
        vvScale: window.visualViewport?.scale ?? 1,
      }),
    );
    return JSON.stringify(key);
  }

  /**
   * Makes sure the native-to-page mapping is current. Calibrates by tapping two
   * page points (`a`, `b`, which must be harmless to tap) and reading the
   * pointerdown each produced, then solving native = client * s + o. The
   * mapping is kept while Safari's window geometry is unchanged, which is
   * checked cheaply on every call.
   */
  async ensureCalibrated(a: Point, b: Point): Promise<Calibration> {
    const key = await this.viewportKey();
    if (this.calibration && key === this.calibrationKey) return this.calibration;
    // First guess from the window geometry; the taps correct it.
    const geo = JSON.parse(key) as ViewportKey;
    const guess: Calibration = { sx: 1, sy: 1, ox: 0, oy: geo.outerHeight - geo.innerHeight };
    const nativeA = { x: a.x * guess.sx + guess.ox, y: a.y * guess.sy + guess.oy };
    const nativeB = { x: b.x * guess.sx + guess.ox, y: b.y * guess.sy + guess.oy };
    await this.run(() => {
      const w = window as unknown as { __cal?: { x: number; y: number }[]; __calOn?: boolean };
      w.__cal = [];
      if (!w.__calOn) {
        w.__calOn = true;
        window.addEventListener(
          'pointerdown',
          (e) => w.__cal?.push({ x: e.clientX, y: e.clientY }),
          { capture: true },
        );
      }
    });
    await this.nativeSources(
      framesToSources([
        { ms: 0, contacts: [nativeA] },
        { ms: 60, contacts: [null] },
      ]),
    );
    await sleep(350);
    await this.nativeSources(
      framesToSources([
        { ms: 0, contacts: [nativeB] },
        { ms: 60, contacts: [null] },
      ]),
    );
    await sleep(350);
    const seen = await this.run(
      () => (window as unknown as { __cal?: { x: number; y: number }[] }).__cal ?? [],
    );
    if (seen.length < 2) throw new Error(`calibration saw ${seen.length} pointerdowns`);
    const [ca, cb] = seen.slice(-2) as [Point, Point];
    const sx = (nativeB.x - nativeA.x) / (cb.x - ca.x);
    const sy = (nativeB.y - nativeA.y) / (cb.y - ca.y);
    const cal = { sx, sy, ox: nativeA.x - ca.x * sx, oy: nativeA.y - ca.y * sy };
    if (![sx, sy, cal.ox, cal.oy].every(Number.isFinite) || Math.abs(sx - 1) > 0.2) {
      throw new Error(
        `implausible calibration ${JSON.stringify(cal)} from ${JSON.stringify(seen)}`,
      );
    }
    this.calibration = cal;
    this.calibrationKey = key;
    log('calibrated', cal);
    return cal;
  }

  private async nativeSources(sources: readonly object[]): Promise<void> {
    await this.native();
    try {
      await this.driver.performActions(sources as object[]);
    } finally {
      await this.driver.releaseActions().catch(() => undefined);
    }
  }

  /**
   * Performs a gesture given in page coordinates as native touches. `during`
   * runs callbacks while the gesture is in flight (performActions blocks until
   * the gesture ends, so they run from timers).
   */
  async gesture(
    frames: readonly Frame[],
    during: readonly Concurrent[] = [],
    order: 'as-given' | 'reversed' = 'as-given',
  ): Promise<void> {
    const built = framesToSources(frames, (p) => this.toNative(p));
    const sources = order === 'reversed' ? [...built].reverse() : built;
    const started = Date.now();
    const timers = during.map((d) =>
      setTimeout(() => {
        try {
          const r = d.run();
          if (r instanceof Promise)
            r.catch((e: unknown) => log('concurrent task failed', String(e)));
        } catch (e) {
          log('concurrent task failed', String(e));
        }
      }, d.atMs),
    );
    try {
      await this.nativeSources(sources);
    } finally {
      timers.forEach(clearTimeout);
    }
    log(
      `gesture: ${sources.length} contact(s), ${framesDuration(frames)} ms planned, ` +
        `${Date.now() - started} ms wall`,
    );
  }

  /** Simulator framebuffer screenshot into the run's artifacts folder. */
  shot(name: string): string {
    const file = join(config.artifactsDir, `${name}.png`);
    screenshot(this.udid, file);
    return file;
  }
}
