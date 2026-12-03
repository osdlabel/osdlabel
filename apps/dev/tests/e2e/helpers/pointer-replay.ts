import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { expect } from './fixtures.js';
import { openedSize } from './viewer.js';
import {
  parsePointerRecording,
  type PointerRecording,
  type RecordedEvent,
  type RecordedTarget,
  type ViewSnapshot,
} from '../../../src/pointer-recording-schema.js';

/**
 * Replays a pointer recording (`apps/dev/src/pointer-recording-schema.ts`)
 * into a dev-app page.
 *
 * **Dispatch: synthetic DOM events, built in the page.** Each recorded event
 * becomes a `PointerEvent` (`TouchEvent`, `WheelEvent`, Safari gesture event)
 * constructed with every recorded field and dispatched on the element the
 * original was dispatched on. The alternative, CDP's `Input.*` commands,
 * produces trusted input but cannot say what a recording holds: one
 * mouse-or-pen pointer plus touches, with `pointerId`s and `isPrimary` the
 * browser assigns rather than the recorded ones; no `pointercancel` of one
 * pointer (`touchCancel` cancels every touch, and a pen cannot be cancelled);
 * no way to supply the recorded coalesced samples; boundary and capture
 * events the browser derives anew rather than the recorded ones; and no CDP
 * at all on WebKit. Nothing the library or OpenSeadragon does depends on
 * `isTrusted`: OSD's `MouseTracker` reads the pointer events' fields, and the
 * overlay forwards to Fabric with synthetic events of its own.
 *
 * What synthetic dispatch does not reproduce, so a replay cannot catch a bug
 * that depends on it:
 * - `isTrusted` is false. The recorder ignores untrusted events, so a replay
 *   is never itself recorded.
 * - The browser's own consequences of input do not happen: no pointer capture
 *   (`setPointerCapture` throws for a pointer the browser does not know; OSD
 *   catches it and logs a warning), no boundary events, no compatibility mouse
 *   events, no `click`, no focus change, no scrolling, no text selection, and
 *   `touch-action` decides nothing. The recorded stream already holds the
 *   events the browser derived (boundary events, `got`/`lostpointercapture`,
 *   capture-retargeted targets), and those are replayed as recorded.
 * - `getPredictedEvents()` is empty: a recording keeps only how many there
 *   were. `getCoalescedEvents()` returns the recorded samples, rebuilt as
 *   `pointermove`s from the event's own fields plus each sample's time,
 *   position, pressure and tilt.
 * - Where `Touch` / `TouchEvent` cannot be constructed (desktop WebKit, on
 *   macOS and Linux alike, defines both but throws "Illegal constructor") touch
 *   events are skipped and counted, and the take replays from its pointer
 *   events alone. That loses nothing the library sees on an engine with
 *   pointer events: OSD's `MouseTracker` subscribes to touch events only when
 *   `window.PointerEvent` is missing, the overlay forwards pointer events to
 *   Fabric, and Fabric's own touch listeners are on its upper canvas, which
 *   is `pointer-events: none` and so never a recorded target. What it loses
 *   is any page listener for touch events, which the replay would otherwise
 *   exercise; the spec allows the skip only off Chromium, and only for touch
 *   types. `Touch.touchType` (Safari's `stylus` / `direct`)
 *   and touch altitude/azimuth have no constructor field anywhere; they are
 *   kept in the file for reading only.
 * - A take recorded in iPadOS Safari replays in another engine: whatever
 *   OpenSeadragon or Fabric does differently by browser is the replaying
 *   browser's, and Safari's own decisions (palm rejection, when it cancels a
 *   pointer, how it coalesces) are replayed as their results, not remade.
 * - Timing is the recording's, to within the page's timer resolution and the
 *   event loop's load; `speed` compresses it.
 *
 * Coordinates go through image space: the recorded view snapshot gives the
 * image points under three client points, and after restoring the view the
 * overlay says where those image points are now (`ClientMap`). Tolerances are
 * in `toleranceFor` and `compareViews`.
 */

export interface ReplayOptions {
  /** Replay this many times faster than recorded; `Infinity` waits for nothing. Default 1. */
  readonly speed?: number;
}

export interface ReplayReport {
  readonly dispatched: number;
  /** Event types the browser cannot construct, with how many were skipped. */
  readonly skipped: Record<string, number>;
  /** Events whose recorded target was not found, and went to the element at their position. */
  readonly retargeted: number;
  /** The most any event was dispatched after its scheduled time, in ms. */
  readonly maxLateMs: number;
}

/** Reads and validates a recording file. */
export function loadRecording(path: string): PointerRecording {
  return parsePointerRecording(JSON.parse(readFileSync(path, 'utf8')) as unknown);
}

interface Pt {
  x: number;
  y: number;
}

/**
 * The map from the recording's client coordinates to this page's: through
 * image space, using the three correspondences each view snapshot holds.
 * `x' = o + ux * (x - c0.x) / 100 + uy * (y - c0.y) / 100`.
 */
export interface ClientMap {
  readonly c0: Pt;
  readonly o: Pt;
  readonly ux: Pt;
  readonly uy: Pt;
}

export function mapClient(m: ClientMap, p: Pt): Pt {
  const u = (p.x - m.c0.x) / 100;
  const v = (p.y - m.c0.y) / 100;
  return { x: m.o.x + m.ux.x * u + m.uy.x * v, y: m.o.y + m.ux.y * u + m.uy.y * v };
}

const IDENTITY = (c0: Pt): ClientMap => ({
  c0,
  o: c0,
  ux: { x: 100, y: 0 },
  uy: { x: 0, y: 100 },
});

/**
 * Opens the recording's page and puts the app in the state the take started
 * from: annotations, image, context, tool, brush radius and erase mode, cell
 * rotation and flip, and the view (the recorded image point at the cell's
 * centre, at the recorded image pixels per screen pixel). Returns the map
 * from recorded client coordinates to this page's.
 */
export async function restoreRecording(page: Page, rec: PointerRecording): Promise<ClientMap> {
  const params = new URLSearchParams(rec.environment.page.search);
  params.set('record', 'headless');
  await page.goto(`${rec.environment.page.path}?${params.toString()}`);
  await page.waitForSelector('[data-testid="tool-navigate"]', { timeout: 15_000 });
  await page.waitForFunction(() => '__pointerRecorder' in window);
  await page.evaluate(
    ([app, annotations]) => {
      const api = (
        window as unknown as { __pointerRecorder: { restore(a: unknown, b: unknown): void } }
      ).__pointerRecorder;
      api.restore(app, annotations);
    },
    [rec.start.app, rec.start.annotations] as const,
  );
  if (rec.start.imageSize) {
    await expect
      .poll(() => openedSize(page), { timeout: 15_000, message: 'the image did not open' })
      .toEqual(rec.start.imageSize);
  }
  await page.locator('canvas.upper-canvas').waitFor({ state: 'attached', timeout: 15_000 });
  // The rotation and flip animate; let them settle before the view is set.
  await page.waitForTimeout(600);

  const view = rec.start.view;
  if (!view) return IDENTITY({ x: 0, y: 0 });
  await setView(page, view);
  await page.waitForTimeout(300);

  const replayed = await page.evaluate(
    (points) => {
      const el = document.querySelector('.openseadragon-canvas') as
        | (Element & { __osdOverlay?: { imageToScreen(p: Pt): Pt } })
        | null;
      if (!el?.__osdOverlay) throw new Error('test hooks not installed');
      const rect = el.getBoundingClientRect();
      return points.map((p) => {
        const s = el.__osdOverlay!.imageToScreen(p);
        return { x: rect.left + s.x, y: rect.top + s.y };
      });
    },
    [view.anchor.image, view.probeX.image, view.probeY.image],
  );
  const [o, px, py] = replayed as [Pt, Pt, Pt];
  return {
    c0: view.anchor.client,
    o,
    ux: { x: px.x - o.x, y: px.y - o.y },
    uy: { x: py.x - o.x, y: py.y - o.y },
  };
}

/** Puts the recorded anchor image point at the cell's centre, at the recorded scale. */
async function setView(page: Page, view: ViewSnapshot): Promise<void> {
  await page.evaluate(
    ([anchor, imagePerScreen]) => {
      const el = document.querySelector('.openseadragon-canvas') as
        | (Element & {
            __osdViewer?: {
              viewport: {
                imageToViewportCoordinates(x: number, y: number): unknown;
                imageToViewportZoom(imageZoom: number): number;
                zoomTo(zoom: number, ref: unknown, immediately: boolean): void;
                panTo(center: unknown, immediately: boolean): void;
              };
            };
          })
        | null;
      const viewport = el?.__osdViewer?.viewport;
      if (!viewport) throw new Error('test hooks not installed');
      const center = viewport.imageToViewportCoordinates(anchor.x, anchor.y);
      viewport.zoomTo(viewport.imageToViewportZoom(1 / imagePerScreen), center, true);
      viewport.panTo(center, true);
    },
    [view.anchor.image, view.imagePerScreen] as const,
  );
}

/** An event as the page dispatches it: coordinates already mapped. */
type MappedEvent = RecordedEvent;

function mapEvent(m: ClientMap, e: RecordedEvent): MappedEvent {
  if ('touches' in e) {
    const touch = <T extends { x: number; y: number }>(t: T): T => ({ ...t, ...mapClient(m, t) });
    return { ...e, touches: e.touches.map(touch), changed: e.changed.map(touch) };
  }
  const at = mapClient(m, e);
  if ('pointerId' in e && e.coalesced) {
    return {
      ...e,
      ...at,
      coalesced: e.coalesced.map(([dt, x, y, p, tx, ty]) => {
        const c = mapClient(m, { x, y });
        return [dt, c.x, c.y, p, tx, ty] as const;
      }) as typeof e.coalesced,
    };
  }
  return { ...e, ...at };
}

/**
 * Dispatches the recording's events into the page, at their recorded
 * relative times divided by `speed`, with coordinates mapped by `map`.
 */
export async function replayRecording(
  page: Page,
  rec: PointerRecording,
  map: ClientMap,
  options: ReplayOptions = {},
): Promise<ReplayReport> {
  const events = rec.events.map((e) => mapEvent(map, e));
  const speed = options.speed ?? 1;
  return page.evaluate(
    async ([evs, targets, spd]) => {
      type Target = (typeof targets)[number];
      type Ev = (typeof evs)[number];
      const viewerRoot = () =>
        (
          document.querySelector('.openseadragon-canvas') as
            | (Element & { __osdViewer?: { element: Element } })
            | null
        )?.__osdViewer?.element ?? null;

      let retargeted = 0;
      const resolve = (t: Target | undefined, x: number, y: number): EventTarget => {
        if (t?.kind === 'window') return window;
        if (t?.kind === 'document') return document;
        let el: Element | null = null;
        if (t?.kind === 'viewer') {
          el = viewerRoot();
          for (const i of t.path) el = el?.children[i] ?? null;
          // The structure can differ (an element the app adds on demand); only
          // trust the path if it led to the same kind of element.
          const tag = t.desc.split(/[.#]/)[0];
          if (el && el.tagName.toLowerCase() !== tag) el = null;
        } else if (t?.kind === 'page' && t.testId) {
          el = document.querySelector(`[data-testid="${CSS.escape(t.testId)}"]`);
        }
        if (el) return el;
        retargeted++;
        return document.elementFromPoint(x, y) ?? document.body;
      };

      const modInit = (mods: number | undefined) => ({
        altKey: ((mods ?? 0) & 1) !== 0,
        ctrlKey: ((mods ?? 0) & 2) !== 0,
        metaKey: ((mods ?? 0) & 4) !== 0,
        shiftKey: ((mods ?? 0) & 8) !== 0,
      });

      const skipped: Record<string, number> = {};
      const skip = (type: string) => {
        skipped[type] = (skipped[type] ?? 0) + 1;
      };

      // Exposing the interfaces is not enough: desktop WebKit defines `Touch`
      // and `TouchEvent` but throws "Illegal constructor" from both. Only an
      // actual construction tells.
      const touchConstructible = (() => {
        try {
          const t = new Touch({ identifier: 0, target: document.body });
          new TouchEvent('touchstart', { touches: [t] });
          return true;
        } catch {
          return false;
        }
      })();

      const NON_BUBBLING = new Set(['pointerenter', 'pointerleave']);
      const NON_CANCELABLE = new Set([
        'pointerenter',
        'pointerleave',
        'gotpointercapture',
        'lostpointercapture',
        'touchcancel',
      ]);

      const build = (e: Ev): { target: EventTarget; event: Event } | null => {
        if ('pointerId' in e) {
          const target = resolve(targets[e.target], e.x, e.y);
          const init: PointerEventInit & { altitudeAngle?: number; azimuthAngle?: number } = {
            bubbles: !NON_BUBBLING.has(e.type),
            cancelable: !NON_CANCELABLE.has(e.type),
            composed: true,
            view: window,
            pointerId: e.pointerId,
            pointerType: e.pointerType,
            isPrimary: e.isPrimary ?? false,
            button: e.button ?? -1,
            buttons: e.buttons ?? 0,
            clientX: e.x,
            clientY: e.y,
            screenX: e.x,
            screenY: e.y,
            width: e.width ?? 1,
            height: e.height ?? 1,
            pressure: e.pressure ?? 0,
            tangentialPressure: e.tangentialPressure ?? 0,
            tiltX: e.tiltX ?? 0,
            tiltY: e.tiltY ?? 0,
            twist: e.twist ?? 0,
            ...modInit(e.mods),
          };
          if (e.altitudeAngle !== undefined) init.altitudeAngle = e.altitudeAngle;
          if (e.azimuthAngle !== undefined) init.azimuthAngle = e.azimuthAngle;
          if (e.coalesced) {
            init.coalescedEvents = e.coalesced.map(
              ([, x, y, pressure, tiltX, tiltY]) =>
                new PointerEvent('pointermove', {
                  ...init,
                  bubbles: false,
                  cancelable: false,
                  clientX: x,
                  clientY: y,
                  screenX: x,
                  screenY: y,
                  pressure,
                  tiltX,
                  tiltY,
                }),
            );
          }
          return { target, event: new PointerEvent(e.type, init) };
        }
        if ('touches' in e) {
          if (!touchConstructible) {
            skip(e.type);
            return null;
          }
          const toTouch = (t: (typeof e.touches)[number]) =>
            new Touch({
              identifier: t.id,
              target: resolve(targets[t.target], t.x, t.y),
              clientX: t.x,
              clientY: t.y,
              screenX: t.x,
              screenY: t.y,
              pageX: t.x + window.scrollX,
              pageY: t.y + window.scrollY,
              radiusX: t.radiusX ?? 0,
              radiusY: t.radiusY ?? 0,
              rotationAngle: t.rotationAngle ?? 0,
              force: t.force ?? 0,
            });
          const target = resolve(targets[e.target], e.changed[0]?.x ?? 0, e.changed[0]?.y ?? 0);
          const touches = e.touches.map(toTouch);
          const event = new TouchEvent(e.type, {
            bubbles: true,
            cancelable: !NON_CANCELABLE.has(e.type),
            composed: true,
            view: window,
            touches,
            targetTouches: touches.filter((t) => t.target === target),
            changedTouches: e.changed.map(toTouch),
            ...modInit(e.mods),
          });
          return { target, event };
        }
        if (e.type === 'wheel') {
          const target = resolve(targets[e.target], e.x, e.y);
          const event = new WheelEvent('wheel', {
            bubbles: true,
            cancelable: true,
            composed: true,
            view: window,
            clientX: e.x,
            clientY: e.y,
            screenX: e.x,
            screenY: e.y,
            deltaX: e.deltaX,
            deltaY: e.deltaY,
            deltaMode: e.deltaMode,
            ...modInit(e.mods),
          });
          return { target, event };
        }
        // Safari's GestureEvent has no constructor anywhere; an Event with
        // its fields defined is what a listener can read.
        const target = resolve(targets[e.target], e.x, e.y);
        const event = new UIEvent(e.type, { bubbles: true, cancelable: true, view: window });
        for (const [key, value] of Object.entries({
          scale: e.scale,
          rotation: e.rotation,
          clientX: e.x,
          clientY: e.y,
        })) {
          Object.defineProperty(event, key, { value });
        }
        return { target, event };
      };

      const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
      const t0 = performance.now();
      let dispatched = 0;
      let maxLateMs = 0;
      let lastT = -Infinity;
      for (const e of evs) {
        if (Number.isFinite(spd)) {
          const due = t0 + e.t / spd;
          const wait = due - performance.now();
          if (wait > 0) await sleep(wait);
          maxLateMs = Math.max(maxLateMs, performance.now() - due);
        } else if (e.t !== lastT) {
          // Let the page's timers and frames run between distinct moments.
          await sleep(0);
        }
        lastT = e.t;
        const built = build(e);
        if (!built) continue;
        built.target.dispatchEvent(built.event);
        dispatched++;
      }
      return { dispatched, skipped, retargeted, maxLateMs: Math.round(maxLateMs * 10) / 10 };
    },
    [events, rec.targets as RecordedTarget[], speed] as const,
  );
}

/** The document the dev app's Export JSON produces, as the recorder reads it. */
export function exportedAnnotations(page: Page): Promise<unknown[]> {
  return page.evaluate(() => {
    const api = (window as unknown as { __pointerRecorder?: { exportAnnotations(): unknown[] } })
      .__pointerRecorder;
    if (!api) throw new Error('the recorder is not installed');
    return api.exportAnnotations();
  });
}

/** The active cell's view now, through the recorder. */
export function currentView(page: Page): Promise<ViewSnapshot | null> {
  return page.evaluate(() => {
    const api = (window as unknown as { __pointerRecorder?: { view(): unknown } })
      .__pointerRecorder;
    if (!api) throw new Error('the recorder is not installed');
    return api.view() as ViewSnapshot | null;
  });
}

/**
 * Waits for the view to stop moving: OpenSeadragon's springs run on after the
 * last input, as they did after the recorded take's.
 */
export async function settleView(page: Page): Promise<void> {
  let previous = '';
  for (let i = 0; i < 30; i++) {
    const now = JSON.stringify(await currentView(page));
    if (now === previous) return;
    previous = now;
    await page.waitForTimeout(150);
  }
}

/**
 * Compares the view a replay ended in with the recording's: the image point
 * at the cell's centre within `screenPx` CSS pixels at the recorded scale (so
 * the same tolerance in either window size), and the scale within
 * `scaleRatio`. A take that annotates leaves the view where it was; one that
 * pinches or pans must move it as far as the recording did.
 */
export function compareViews(
  expected: ViewSnapshot | null,
  actual: ViewSnapshot | null,
  screenPx = 12,
  scaleRatio = 0.05,
): string[] {
  if (!expected || !actual) return expected === actual ? [] : ['view: missing'];
  const problems: string[] = [];
  const limit = screenPx * expected.imagePerScreen;
  const d = Math.hypot(
    expected.anchor.image.x - actual.anchor.image.x,
    expected.anchor.image.y - actual.anchor.image.y,
  );
  if (d > limit) {
    problems.push(
      `view: centre at image ${JSON.stringify(actual.anchor.image)}, expected ${JSON.stringify(expected.anchor.image)} (off by ${d.toFixed(1)} px, tolerance ${limit.toFixed(1)})`,
    );
  }
  const ratio = actual.imagePerScreen / expected.imagePerScreen;
  if (Math.abs(ratio - 1) > scaleRatio) {
    problems.push(
      `view: ${actual.imagePerScreen} image px per screen px, expected ${expected.imagePerScreen}`,
    );
  }
  if (Math.abs(actual.rotation - expected.rotation) > 0.5 || actual.flipped !== expected.flipped) {
    problems.push(
      `view: rotation/flip ${actual.rotation}/${actual.flipped}, expected ${expected.rotation}/${expected.flipped}`,
    );
  }
  return problems;
}

/**
 * How far a replay's annotations may differ from the recording's: absolute,
 * in image pixels, for every number in a geometry; relative, for a mask's
 * `pixelCount` (the brush coarsens with stroke speed, which replay timing
 * reproduces only roughly).
 */
export interface Tolerance {
  readonly imagePx: number;
  readonly pixelCountRatio: number;
}

/** A tolerance of `screenPx` CSS pixels at the recording's scale, never under one image pixel. */
export function toleranceFor(rec: PointerRecording, screenPx = 2): Tolerance {
  const ips = rec.start.view?.imagePerScreen ?? 1;
  return { imagePx: Math.max(1, screenPx * ips), pixelCountRatio: 0.05 };
}

interface Comparable {
  imageId?: unknown;
  contextId?: unknown;
  toolType?: unknown;
  label?: unknown;
  geometry?: unknown;
  rawAnnotationData?: { format?: unknown };
}

/**
 * Compares a replay's annotations with the recording's expected ones, and
 * lists every difference beyond `tol`. Ids and timestamps are new on every
 * run and are not compared, nor is Fabric's rendering envelope beyond its
 * format; the order is (the order they were created in).
 */
export function compareAnnotations(
  expected: readonly unknown[],
  actual: readonly unknown[],
  tol: Tolerance,
): string[] {
  const problems: string[] = [];
  if (expected.length !== actual.length) {
    problems.push(`expected ${expected.length} annotation(s), got ${actual.length}`);
    return problems;
  }
  const compareValue = (path: string, a: unknown, b: unknown) => {
    if (typeof a === 'number' && typeof b === 'number') {
      const isCount = path.endsWith('.pixelCount');
      const limit = isCount ? Math.max(1, Math.abs(a) * tol.pixelCountRatio) : tol.imagePx;
      // A mask's downsample is a grid choice, not a position: exact.
      const exact = path.endsWith('.downsample');
      if (exact ? a !== b : Math.abs(a - b) > limit) {
        problems.push(`${path}: expected ${a}, got ${b} (tolerance ${exact ? 0 : limit})`);
      }
      return;
    }
    if (Array.isArray(a) && Array.isArray(b)) {
      if (a.length !== b.length) {
        problems.push(`${path}: expected ${a.length} items, got ${b.length}`);
        return;
      }
      a.forEach((item, i) => compareValue(`${path}[${i}]`, item, b[i]));
      return;
    }
    if (a !== null && b !== null && typeof a === 'object' && typeof b === 'object') {
      const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
      for (const k of keys) {
        compareValue(
          `${path}.${k}`,
          (a as Record<string, unknown>)[k],
          (b as Record<string, unknown>)[k],
        );
      }
      return;
    }
    if (a !== b) problems.push(`${path}: expected ${JSON.stringify(a)}, got ${JSON.stringify(b)}`);
  };
  expected.forEach((e, i) => {
    const want = e as Comparable;
    const got = actual[i] as Comparable;
    for (const key of ['imageId', 'contextId', 'toolType', 'label'] as const) {
      compareValue(`[${i}].${key}`, want[key], got[key]);
    }
    compareValue(
      `[${i}].rawAnnotationData.format`,
      want.rawAnnotationData?.format,
      got.rawAnnotationData?.format,
    );
    compareValue(`[${i}].geometry`, want.geometry, got.geometry);
  });
  return problems;
}
