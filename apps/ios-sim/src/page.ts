// Helpers over the dev apps' existing test hooks: `window.__osdTest`, the
// hidden `annotations-json` readout, the toolbar's test ids, and the
// `__osdViewer` / `__osdOverlay` handles `testMode` puts on the OSD canvas.
//
// Two kinds of action live here, and the split matters:
//
// - UI under test is driven by NATIVE touches (`tap`, `gesture`): toolbar
//   buttons, the filmstrip, every stroke, drag, pinch and long-press.
// - Pure setup goes through the page's own code from JS: choosing the
//   annotation context (`selectContext`, see there for why), importing a JSON
//   fixture (`importJson`), and reading state back (`annotations`,
//   `serialize`, `zoom`, ...). Reading never changes the app.
import type { AppTarget } from './config.ts';
import { gestureDelivery, type GestureDelivery } from './delivery.ts';
import { type Device } from './device.ts';
import { log, sleep } from './log.ts';
import { dragFrames, tapFrames, type Frame, type Point } from './touch.ts';

export interface Rect {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

export interface MaskGeometry {
  readonly type: 'mask';
  readonly origin: Point;
  readonly width: number;
  readonly height: number;
  readonly pixelCount?: number;
  readonly downsample?: number;
}
export interface RectangleGeometry {
  readonly type: 'rectangle';
  readonly origin: Point;
  readonly width: number;
  readonly height: number;
  readonly rotation?: number;
}
export interface PolylineGeometry {
  readonly type: 'polyline';
  readonly points: readonly Point[];
  readonly closed?: boolean;
}
export interface OtherGeometry {
  readonly type: 'circle' | 'line' | 'point' | 'path';
}
export type Geometry = MaskGeometry | RectangleGeometry | PolylineGeometry | OtherGeometry;

export interface StoredAnnotation {
  readonly id: string;
  readonly imageId: string;
  readonly contextId?: string;
  readonly toolType: string;
  readonly label?: string;
  readonly geometry: Geometry;
  readonly rawAnnotationData?: {
    readonly format?: string;
    readonly data?: Record<string, unknown>;
  };
}

export interface ToolButton {
  readonly present: boolean;
  readonly disabled: boolean;
  readonly active: boolean;
  readonly text: string;
}

export interface RecordedEvent {
  readonly type: string;
  readonly t: number;
  readonly pt?: string;
  /** False for events the page dispatched itself (the overlay forwards synthetic ones to Fabric). */
  readonly trusted: boolean;
  readonly id?: number;
  readonly x?: number;
  readonly y?: number;
  /** The target's class name, or its tag name when it has none. */
  readonly tgt?: string;
}

/** All in CSS px. */
export interface AnchorProbeResult {
  /** The anchor's displacement from before the gesture to the settled end. */
  readonly anchorMoved: number;
  /** The fingers' midpoint, as the page saw it, from landing to the last move before a lift. */
  readonly fingersMoved: number;
  /** The anchor's largest departure from the fingers' midpoint while both were down. */
  readonly offFingers: number;
  /** The settled anchor's distance from the fingers' last midpoint. */
  readonly offFingersFinal: number;
  readonly samples: number;
  /** How many `canvas-pinch` events OSD raised. */
  readonly osdPinches: number;
  /**
   * The anchor's largest departure from OSD's own pinch centre, taken right
   * after OSD applied each step, from OSD's current bounds (no overlay).
   */
  readonly osdOffCentre: number;
  /** How far OSD's pinch centre moved, first event to last. */
  readonly osdCentreMoved: number;
  /** Safari's visual-viewport scale at its largest (1: the page itself never zoomed). */
  readonly visualViewportScaleMax: number;
}

export interface OverlayPressState {
  readonly pendingPress: boolean;
  readonly panPointer: boolean;
  readonly heldPointers: number;
}

export interface PageAlert {
  readonly message: string;
  readonly t: number;
}

/** Context labels in the dev apps (ctx-1 .. ctx-5). */
export type ContextLabel =
  | 'Fracture'
  | 'Pneumothorax'
  | 'General'
  | 'Single mask'
  | 'Brush (coarsen)';

export function isMask(a: StoredAnnotation): a is StoredAnnotation & { geometry: MaskGeometry } {
  return a.geometry.type === 'mask';
}
export function isRect(
  a: StoredAnnotation,
): a is StoredAnnotation & { geometry: RectangleGeometry } {
  return a.geometry.type === 'rectangle';
}
export function isPolyline(
  a: StoredAnnotation,
): a is StoredAnnotation & { geometry: PolylineGeometry } {
  return a.geometry.type === 'polyline';
}

/**
 * Installed in the page after every load. It records pointer / touch /
 * gesture events (saved with a failing test's artifacts) and replaces
 * `window.alert`, which the dev apps call from `onCapacityExceeded` and on an
 * import failure: a real alert is a native dialog that blocks every later
 * WebDriver call until dismissed. The message is recorded instead, with the
 * page time it was raised at.
 */
function instrumentPage(): boolean {
  type W = Window & {
    __iosRec?: unknown[];
    __iosAlerts?: { message: string; t: number }[];
    __iosInstrumented?: boolean;
  };
  const w = window as W;
  if (w.__iosInstrumented) return false;
  w.__iosInstrumented = true;
  const rec: unknown[] = (w.__iosRec = []);
  const alerts: { message: string; t: number }[] = (w.__iosAlerts = []);
  w.alert = (message?: unknown) => {
    alerts.push({ message: String(message), t: Math.round(performance.now()) });
  };
  const pick = (e: Event): void => {
    if (rec.length > 20000) rec.splice(0, 5000);
    const r: Record<string, unknown> = {
      type: e.type,
      t: Math.round(e.timeStamp),
      trusted: e.isTrusted,
    };
    if (e instanceof PointerEvent) {
      r.pt = e.pointerType;
      r.id = e.pointerId;
      r.x = Math.round(e.clientX * 10) / 10;
      r.y = Math.round(e.clientY * 10) / 10;
      const target = e.target;
      r.tgt = target instanceof Element ? target.className || target.tagName : String(target);
    } else if (typeof TouchEvent !== 'undefined' && e instanceof TouchEvent) {
      r.n = e.touches.length;
      const c = e.changedTouches[0];
      if (c) {
        r.x = Math.round(c.clientX * 10) / 10;
        r.y = Math.round(c.clientY * 10) / 10;
        r.tid = c.identifier;
      }
    }
    rec.push(r);
  };
  for (const type of [
    'pointerdown',
    'pointermove',
    'pointerup',
    'pointercancel',
    'touchstart',
    'touchend',
    'touchcancel',
    'gesturestart',
    'gestureend',
    'click',
    'contextmenu',
  ]) {
    window.addEventListener(type, pick, { capture: true, passive: true });
  }
  return true;
}

export class AppPage {
  readonly device: Device;
  readonly app: AppTarget;

  constructor(device: Device, app: AppTarget) {
    this.device = device;
    this.app = app;
  }

  /**
   * Loads the app fresh (a full navigation: queries such as brushMaxPixels
   * are read at load), waits for the first image, instruments the page and
   * makes sure the native-to-page mapping is current.
   */
  async open(query = ''): Promise<void> {
    const url = `${this.app.baseUrl}/${query}`;
    await this.device.web();
    await this.device.driver.url(url);
    this.device.resetContext();
    await this.waitFor(
      () =>
        this.device.run(() => {
          const html = document.documentElement.getAttribute('data-framework');
          const el = document.querySelector('.openseadragon-canvas') as
            | (Element & { __osdViewer?: { world: { getItemCount(): number } } })
            | null;
          return {
            framework: html,
            ready:
              !!el?.__osdViewer &&
              el.__osdViewer.world.getItemCount() > 0 &&
              !!document.querySelector('[data-testid="tool-navigate"]') &&
              !!document.querySelector('[data-testid="annotations-json"]'),
          };
        }),
      (s) => s.ready,
      { timeoutMs: 60_000, what: `${this.app.name} app at ${url}` },
    );
    const framework = await this.device.run(() =>
      document.documentElement.getAttribute('data-framework'),
    );
    if (framework !== this.app.name) {
      throw new Error(`${url} declares data-framework=${String(framework)}, not ${this.app.name}`);
    }
    await this.device.run(instrumentPage);
    // Let the first layout settle (fonts, filmstrip thumbnails) before measuring.
    await sleep(500);
    await this.calibrate();
  }

  /** Re-checks (and when needed redoes) the native-to-page calibration. */
  async calibrate(): Promise<void> {
    // Two points in the viewer: in Navigate mode a single tap there does nothing.
    const v = await this.viewerRect();
    await this.device.ensureCalibrated(
      { x: v.left + v.width * 0.35, y: v.top + v.height * 0.55 },
      { x: v.left + v.width * 0.7, y: v.top + v.height * 0.85 },
    );
  }

  // ---------------------------------------------------------------- waiting

  async waitFor<T>(
    read: () => Promise<T>,
    done: (value: T) => boolean,
    opts: { readonly timeoutMs?: number; readonly intervalMs?: number; readonly what: string },
  ): Promise<T> {
    const end = Date.now() + (opts.timeoutMs ?? 15_000);
    let last: T = await read();
    while (!done(last)) {
      if (Date.now() > end) {
        throw new Error(`timed out waiting for ${opts.what} (last: ${JSON.stringify(last)})`);
      }
      await sleep(opts.intervalMs ?? 250);
      last = await read();
    }
    return last;
  }

  // ------------------------------------------------------------- geometry

  async rectOf(selector: string): Promise<Rect | null> {
    return this.device.run((sel: string) => {
      const el = document.querySelector(sel);
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { left: r.left, top: r.top, width: r.width, height: r.height };
    }, selector);
  }

  async viewerRect(): Promise<Rect> {
    const r = await this.rectOf('.openseadragon-canvas');
    if (!r) throw new Error('no viewer on the page');
    return r;
  }

  /** Image-space point to page (client) coordinates, flip-aware. */
  async imageToClient(p: Point): Promise<Point> {
    return this.device.run((pt: Point) => {
      const el = document.querySelector('.openseadragon-canvas') as
        | (Element & { __osdOverlay?: { imageToScreen(p: Point): Point } })
        | null;
      if (!el?.__osdOverlay) throw new Error('test hooks not installed');
      const r = el.getBoundingClientRect();
      const s = el.__osdOverlay.imageToScreen(pt);
      return { x: r.left + s.x, y: r.top + s.y };
    }, p);
  }

  async clientToImage(p: Point): Promise<Point> {
    return this.device.run((pt: Point) => {
      const el = document.querySelector('.openseadragon-canvas') as
        | (Element & { __osdOverlay?: { screenToImage(p: Point): Point } })
        | null;
      if (!el?.__osdOverlay) throw new Error('test hooks not installed');
      const r = el.getBoundingClientRect();
      return el.__osdOverlay.screenToImage({ x: pt.x - r.left, y: pt.y - r.top });
    }, p);
  }

  /** Image pixels per CSS px at the current zoom (rotation-safe). */
  async imagePxPerCssPx(): Promise<number> {
    const a = await this.clientToImage({ x: 0, y: 0 });
    const b = await this.clientToImage({ x: 100, y: 0 });
    return Math.hypot(b.x - a.x, b.y - a.y) / 100;
  }

  /** A point given as fractions of the viewer's box, in page coordinates. */
  async inViewer(fx: number, fy: number): Promise<Point> {
    const v = await this.viewerRect();
    return { x: v.left + v.width * fx, y: v.top + v.height * fy };
  }

  /** The image's on-page box, clipped to the viewer. */
  async imageRect(): Promise<Rect> {
    const size = await this.imageSize();
    const a = await this.imageToClient({ x: 0, y: 0 });
    const b = await this.imageToClient(size);
    const v = await this.viewerRect();
    const left = Math.max(Math.min(a.x, b.x), v.left);
    const top = Math.max(Math.min(a.y, b.y), v.top);
    const right = Math.min(Math.max(a.x, b.x), v.left + v.width);
    const bottom = Math.min(Math.max(a.y, b.y), v.top + v.height);
    return { left, top, width: right - left, height: bottom - top };
  }

  /** A point given as fractions of the image's visible on-page box. */
  async inImage(fx: number, fy: number): Promise<Point> {
    const r = await this.imageRect();
    return { x: r.left + r.width * fx, y: r.top + r.height * fy };
  }

  /** OSD's current (not target) zoom. */
  async zoom(): Promise<number> {
    return this.device.run(() => {
      const el = document.querySelector('.openseadragon-canvas') as
        | (Element & { __osdViewer?: { viewport: { getZoom(current: boolean): number } } })
        | null;
      if (!el?.__osdViewer) throw new Error('test hooks not installed');
      return el.__osdViewer.viewport.getZoom(true);
    });
  }

  /** Waits until OSD's zoom has stopped animating; returns it. */
  async settledZoom(): Promise<number> {
    let prev = await this.zoom();
    for (let i = 0; i < 20; i++) {
      await sleep(250);
      const z = await this.zoom();
      if (Math.abs(z - prev) < prev * 1e-4) return z;
      prev = z;
    }
    return prev;
  }

  async imageSize(): Promise<Point> {
    return this.device.run(() => {
      const el = document.querySelector('.openseadragon-canvas') as
        | (Element & {
            __osdViewer?: {
              world: { getItemAt(i: number): { getContentSize(): Point } | undefined };
            };
          })
        | null;
      const item = el?.__osdViewer?.world.getItemAt(0);
      if (!item) throw new Error('no image open');
      const s = item.getContentSize();
      return { x: s.x, y: s.y };
    });
  }

  // ---------------------------------------------------------------- state

  async annotations(): Promise<StoredAnnotation[]> {
    return this.device.run(() => {
      const el = document.querySelector('[data-testid="annotations-json"]');
      const byImage = JSON.parse(el?.textContent || '{}') as Record<
        string,
        Record<string, unknown>
      >;
      return Object.values(byImage).flatMap((forImage) => Object.values(forImage));
    }) as Promise<StoredAnnotation[]>;
  }

  /** What Export JSON shows: `serialize(annotationState)`, through `__osdTest`. */
  async exportJson(): Promise<StoredAnnotation[]> {
    const doc = await this.device.run(() => {
      const t = (window as unknown as { __osdTest?: { serialize(): unknown } }).__osdTest;
      if (!t) throw new Error('__osdTest missing');
      return JSON.parse(JSON.stringify(t.serialize())) as unknown;
    });
    if (Array.isArray(doc)) return doc as StoredAnnotation[];
    if (doc && typeof doc === 'object' && 'annotations' in doc) {
      const list = (doc as { annotations: unknown }).annotations;
      if (Array.isArray(list)) return list as StoredAnnotation[];
    }
    throw new Error(`unexpected serialize() shape: ${JSON.stringify(doc).slice(0, 200)}`);
  }

  async masks(): Promise<(StoredAnnotation & { geometry: MaskGeometry })[]> {
    return (await this.annotations()).filter(isMask);
  }

  async rects(): Promise<(StoredAnnotation & { geometry: RectangleGeometry })[]> {
    return (await this.annotations()).filter(isRect);
  }

  async alerts(): Promise<PageAlert[]> {
    return this.device.run(
      () => (window as unknown as { __iosAlerts?: PageAlert[] }).__iosAlerts ?? [],
    );
  }

  async recordedEvents(): Promise<RecordedEvent[]> {
    return this.device.run(
      () => (window as unknown as { __iosRec?: RecordedEvent[] }).__iosRec ?? [],
    );
  }

  /** The page's clock (performance.now()), to mark where a gesture starts. */
  async pageTime(): Promise<number> {
    return this.device.run(() => performance.now());
  }

  /**
   * Waits up to `timeoutMs` for a gesture that started at page time `since`
   * to arrive whole (see delivery.ts), and reports what the page received.
   */
  async waitForDelivery(
    since: number,
    expectedPresses: number,
    timeoutMs = 5000,
  ): Promise<GestureDelivery> {
    const end = Date.now() + timeoutMs;
    for (;;) {
      const d = gestureDelivery(await this.recordedEvents(), since, expectedPresses);
      if (d.complete || Date.now() > end) return d;
      await sleep(250);
    }
  }

  async clearRecordedEvents(): Promise<void> {
    await this.device.run(() => {
      const w = window as unknown as { __iosRec?: unknown[] };
      if (w.__iosRec) w.__iosRec.length = 0;
    });
  }

  async tool(testId: string): Promise<ToolButton> {
    return this.device.run((id: string) => {
      const el = document.querySelector(`[data-testid="${id}"]`);
      if (!(el instanceof HTMLButtonElement)) {
        return { present: false, disabled: true, active: false, text: '' };
      }
      return {
        present: true,
        disabled: el.disabled,
        active:
          el.style.fontWeight === 'bold' ||
          el.getAttribute('aria-pressed') === 'true' ||
          getComputedStyle(el).fontWeight === '700',
        text: (el.textContent ?? '').trim(),
      };
    }, testId);
  }

  /** The New mask button: whether the next stroke starts a mask, and whether it may. */
  async newMask(): Promise<{ present: boolean; pressed: boolean; disabled: boolean }> {
    return this.device.run(() => {
      const el = document.querySelector('[data-testid="brush-new-mask"]');
      if (!(el instanceof HTMLButtonElement))
        return { present: false, pressed: false, disabled: true };
      return {
        present: true,
        pressed: el.getAttribute('aria-pressed') === 'true',
        disabled: el.disabled,
      };
    });
  }

  async coarsenNotice(): Promise<string | null> {
    return this.device.run(
      () => document.querySelector('[data-testid="brush-coarsen-notice"]')?.textContent ?? null,
    );
  }

  /** The id of the Fabric object selected on the active cell's canvas, if any. */
  async activeObjectId(): Promise<string | null> {
    return this.device.run(() => {
      const el = document.querySelector('.openseadragon-canvas') as
        | (Element & {
            __osdOverlay?: { canvas: { getActiveObject(): { id?: string } | null | undefined } };
          })
        | null;
      return el?.__osdOverlay?.canvas.getActiveObject()?.id ?? null;
    });
  }

  /** The overlay's press bookkeeping (I18's Web Inspector check). */
  async overlayPressState(): Promise<OverlayPressState> {
    return this.device.run(() => {
      const el = document.querySelector('.openseadragon-canvas') as
        | (Element & {
            __osdOverlay?: {
              _pendingPress?: unknown;
              _panPointer?: unknown;
              _heldPointers?: { size: number };
            };
          })
        | null;
      const o = el?.__osdOverlay;
      if (!o) throw new Error('test hooks not installed');
      return {
        pendingPress: o._pendingPress !== null && o._pendingPress !== undefined,
        panPointer: o._panPointer !== null && o._panPointer !== undefined,
        heldPointers: o._heldPointers?.size ?? -1,
      };
    });
  }

  /**
   * Alpha of the Fabric layer (where annotations draw) at a page point. 0 is
   * transparent: nothing annotated there.
   */
  async annotationAlphaAt(p: Point): Promise<number> {
    return this.device.run((pt: Point) => {
      // The annotation layer of the viewer the point is in (a page can hold
      // more than one Fabric canvas), the largest alpha in a 3 x 3 device-px
      // patch so a point on a stroke's anti-aliased edge still reads.
      const canvas = [...document.querySelectorAll<HTMLCanvasElement>('canvas.lower-canvas')].find(
        (c) => {
          const b = c.getBoundingClientRect();
          return (
            b.width > 0 &&
            pt.x >= b.left &&
            pt.x < b.left + b.width &&
            pt.y >= b.top &&
            pt.y < b.top + b.height
          );
        },
      );
      if (!canvas) throw new Error('no annotation canvas under the point');
      const r = canvas.getBoundingClientRect();
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('no 2d context');
      const sx = Math.round((pt.x - r.left) * (canvas.width / r.width));
      const sy = Math.round((pt.y - r.top) * (canvas.height / r.height));
      const d = ctx.getImageData(sx - 1, sy - 1, 3, 3).data;
      let max = 0;
      for (let i = 3; i < d.length; i += 4) max = Math.max(max, d[i] ?? 0);
      return max;
    }, p);
  }

  /**
   * Share of a grid of sample points over a page rectangle where the Fabric
   * layer has paint (alpha > 0): 1 means fully tinted, 0 blank.
   */
  async paintedShare(area: Rect, samples = 12): Promise<number> {
    return this.device.run(
      (a: Rect, n: number) => {
        const canvas = document.querySelector<HTMLCanvasElement>('canvas.lower-canvas');
        if (!canvas) throw new Error('no lower canvas');
        const r = canvas.getBoundingClientRect();
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('no 2d context');
        let hit = 0;
        let total = 0;
        for (let i = 0; i < n; i++) {
          for (let j = 0; j < n; j++) {
            const x = a.left + (a.width * (i + 0.5)) / n;
            const y = a.top + (a.height * (j + 0.5)) / n;
            const sx = Math.round((x - r.left) * (canvas.width / r.width));
            const sy = Math.round((y - r.top) * (canvas.height / r.height));
            if (sx < 0 || sy < 0 || sx >= canvas.width || sy >= canvas.height) continue;
            total++;
            if ((ctx.getImageData(sx, sy, 1, 1).data[3] ?? 0) > 0) hit++;
          }
        }
        return total === 0 ? 0 : hit / total;
      },
      area,
      samples,
    );
  }

  /** Controls of the selected Fabric object (`p0`…, `ins0`… in vertex edit), in page px. */
  async activeControls(): Promise<Record<string, Point>> {
    return this.device.run(() => {
      const host = document.querySelector('.openseadragon-canvas') as
        | (Element & {
            __osdOverlay?: {
              canvas: {
                getActiveObject(): { oCoords?: Record<string, { x: number; y: number }> } | null;
              };
            };
          })
        | null;
      const upper = document.querySelector('canvas.upper-canvas');
      if (!host?.__osdOverlay || !upper) throw new Error('test hooks not installed');
      const origin = upper.getBoundingClientRect();
      const coords = host.__osdOverlay.canvas.getActiveObject()?.oCoords ?? {};
      return Object.fromEntries(
        Object.entries(coords).map(([k, c]) => [k, { x: origin.left + c.x, y: origin.top + c.y }]),
      );
    });
  }

  /** The dev apps' DOM badges ("★ <label>"), with their page boxes. */
  async badges(): Promise<{ text: string; rect: Rect }[]> {
    return this.device.run(() =>
      [...document.querySelectorAll('[data-osdlabel-test="dom-badge"]')].map((el) => {
        const r = el.getBoundingClientRect();
        return {
          text: (el.textContent ?? '').trim(),
          rect: { left: r.left, top: r.top, width: r.width, height: r.height },
        };
      }),
    );
  }

  /** Text decorations (measurement labels such as "A: 120.00 px²"), with their page boxes. */
  async labels(prefix: string): Promise<{ text: string; rect: Rect }[]> {
    return this.device.run((p: string) => {
      const out: { text: string; rect: Rect }[] = [];
      for (const el of document.querySelectorAll(
        '.openseadragon-canvas div, .openseadragon-container div',
      )) {
        if (el.children.length > 0) continue;
        const text = (el.textContent ?? '').trim();
        if (!text.startsWith(p)) continue;
        const r = el.getBoundingClientRect();
        out.push({ text, rect: { left: r.left, top: r.top, width: r.width, height: r.height } });
      }
      // The same element can match both selectors.
      return out.filter(
        (v, i) => out.findIndex((w) => w.text === v.text && w.rect.left === v.rect.left) === i,
      );
    }, prefix);
  }

  /**
   * Starts sampling, on every animation frame, the alpha of the Fabric layers
   * (lower and upper canvas, where committed masks and live previews draw) at
   * page points. It runs in the page, so it sees what happens DURING a native
   * gesture, when no WebDriver call can run.
   */
  async startPaintProbe(points: readonly Point[]): Promise<void> {
    await this.device.run(
      (pts: Point[]) => {
        type Probe = {
          running: boolean;
          frames: number;
          zero: number[];
          maxGapMs: number;
          last: number;
        };
        const w = window as unknown as { __iosProbe?: Probe };
        const probe: Probe = {
          running: true,
          frames: 0,
          zero: pts.map(() => 0),
          maxGapMs: 0,
          last: performance.now(),
        };
        w.__iosProbe = probe;
        const tick = (now: number): void => {
          if (!probe.running) return;
          probe.maxGapMs = Math.max(probe.maxGapMs, now - probe.last);
          probe.last = now;
          probe.frames++;
          const canvases = [
            ...document.querySelectorAll<HTMLCanvasElement>(
              'canvas.lower-canvas, canvas.upper-canvas',
            ),
          ];
          pts.forEach((pt, i) => {
            let alpha = 0;
            for (const c of canvases) {
              const r = c.getBoundingClientRect();
              const sx = Math.round((pt.x - r.left) * (c.width / r.width));
              const sy = Math.round((pt.y - r.top) * (c.height / r.height));
              if (sx < 0 || sy < 0 || sx >= c.width || sy >= c.height) continue;
              alpha = Math.max(alpha, c.getContext('2d')?.getImageData(sx, sy, 1, 1).data[3] ?? 0);
            }
            if (alpha === 0) probe.zero[i] = (probe.zero[i] ?? 0) + 1;
          });
          requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      },
      [...points],
    );
  }

  /** Stops the probe: frames sampled, frames each point was blank, longest frame gap. */
  async stopPaintProbe(): Promise<{ frames: number; zero: number[]; maxGapMs: number }> {
    return this.device.run(() => {
      const w = window as unknown as {
        __iosProbe?: { running: boolean; frames: number; zero: number[]; maxGapMs: number };
      };
      const p = w.__iosProbe;
      if (!p) throw new Error('no paint probe running');
      p.running = false;
      return { frames: p.frames, zero: p.zero, maxGapMs: Math.round(p.maxGapMs) };
    });
  }

  /**
   * Tracks where an image point sits on screen every animation frame, so a
   * pinch's drift can be split into what happened while both fingers were
   * down and what happened at or after the first lift.
   */
  async startAnchorProbe(imagePt: Point): Promise<void> {
    await this.device.run((pt: Point) => {
      type Sample = { t: number; x: number; y: number; mid: { x: number; y: number } | null };
      type Pinch = { cx: number; cy: number; ax: number; ay: number };
      type OsdEvent = { center?: Point };
      const el = document.querySelector('.openseadragon-canvas') as
        | (Element & {
            __osdOverlay?: { imageToScreen(p: Point): Point };
            __osdViewer?: {
              addHandler(name: string, h: (e: OsdEvent) => void): void;
              removeHandler(name: string, h: (e: OsdEvent) => void): void;
              viewport: {
                imageToViewportCoordinates(x: number, y: number): unknown;
                pixelFromPoint(p: unknown, current: boolean): Point;
              };
            };
          })
        | null;
      const overlay = el?.__osdOverlay;
      const viewer = el?.__osdViewer;
      if (!el || !overlay || !viewer) throw new Error('test hooks not installed');
      const w = window as unknown as {
        __iosAnchor?: {
          running: boolean;
          samples: Sample[];
          firstUp: number | null;
          pinches: Pinch[];
          vvScaleMax: number;
        };
      };
      const probe = {
        running: true,
        samples: [] as Sample[],
        firstUp: null as number | null,
        pinches: [] as Pinch[],
        vvScaleMax: window.visualViewport?.scale ?? 1,
      };
      w.__iosAnchor = probe;
      // OSD's own pinch centre, and the anchor from OSD's current bounds,
      // right after OSD has applied each pinch step (this handler is added
      // after the viewer's own).
      const onPinch = (e: OsdEvent): void => {
        if (!e.center) return;
        const a = viewer.viewport.pixelFromPoint(
          viewer.viewport.imageToViewportCoordinates(pt.x, pt.y),
          true,
        );
        probe.pinches.push({ cx: e.center.x, cy: e.center.y, ax: a.x, ay: a.y });
      };
      viewer.addHandler('canvas-pinch', onPinch);
      // Where the page last saw each finger, in the canvas's coordinates.
      const fingers = new Map<number, { x: number; y: number }>();
      const box = el.getBoundingClientRect();
      const onPointer = (e: PointerEvent): void => {
        if (!e.isTrusted || probe.firstUp !== null) return;
        fingers.set(e.pointerId, { x: e.clientX - box.left, y: e.clientY - box.top });
      };
      const onUp = (e: PointerEvent): void => {
        if (e.isTrusted && probe.firstUp === null) probe.firstUp = e.timeStamp;
      };
      window.addEventListener('pointerdown', onPointer, true);
      window.addEventListener('pointermove', onPointer, true);
      window.addEventListener('pointerup', onUp, true);
      window.addEventListener('pointercancel', onUp, true);
      const tick = (): void => {
        probe.vvScaleMax = Math.max(probe.vvScaleMax, window.visualViewport?.scale ?? 1);
        if (!probe.running) {
          viewer.removeHandler('canvas-pinch', onPinch);
          window.removeEventListener('pointerdown', onPointer, true);
          window.removeEventListener('pointermove', onPointer, true);
          window.removeEventListener('pointerup', onUp, true);
          window.removeEventListener('pointercancel', onUp, true);
          return;
        }
        const s = overlay.imageToScreen(pt);
        const f = [...fingers.values()];
        const mid =
          f.length === 2 ? { x: (f[0]!.x + f[1]!.x) / 2, y: (f[0]!.y + f[1]!.y) / 2 } : null;
        probe.samples.push({ t: performance.now(), x: s.x, y: s.y, mid });
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    }, imagePt);
  }

  /**
   * Stops the anchor probe and summarises it (see `AnchorProbeResult`).
   */
  async stopAnchorProbe(): Promise<AnchorProbeResult> {
    return this.device.run(() => {
      type P = { x: number; y: number };
      const w = window as unknown as {
        __iosAnchor?: {
          running: boolean;
          samples: { t: number; x: number; y: number; mid: P | null }[];
          firstUp: number | null;
          pinches: { cx: number; cy: number; ax: number; ay: number }[];
          vvScaleMax: number;
        };
      };
      const p = w.__iosAnchor;
      if (!p) throw new Error('no anchor probe running');
      p.running = false;
      const r1 = (n: number): number => Math.round(n * 10) / 10;
      const k0 = p.pinches[0];
      const offCentre = (k: { cx: number; cy: number; ax: number; ay: number }): number =>
        k0 ? Math.hypot(k.ax - k.cx - (k0.ax - k0.cx), k.ay - k.cy - (k0.ay - k0.cy)) : 0;
      const osd = {
        osdPinches: p.pinches.length,
        osdOffCentre: r1(Math.max(0, ...p.pinches.map(offCentre))),
        osdCentreMoved: r1(
          k0 ? Math.hypot(p.pinches.at(-1)!.cx - k0.cx, p.pinches.at(-1)!.cy - k0.cy) : 0,
        ),
        visualViewportScaleMax: r1(p.vvScaleMax),
      };
      const first = p.samples[0];
      const last = p.samples[p.samples.length - 1];
      const withMid = p.samples.filter(
        (s): s is { t: number; x: number; y: number; mid: P } =>
          s.mid !== null && (p.firstUp === null || s.t < p.firstUp),
      );
      const m0 = withMid[0];
      const mEnd = withMid[withMid.length - 1];
      if (!first || !last || !m0 || !mEnd) {
        return {
          anchorMoved: 0,
          fingersMoved: 0,
          offFingers: 0,
          offFingersFinal: 0,
          samples: 0,
          ...osd,
        };
      }
      // How far the anchor sits from where the fingers' midpoint would carry
      // it, taking the offset it started with as zero.
      const off = (s: P, mid: P): number =>
        Math.hypot(s.x - m0.x - (mid.x - m0.mid.x), s.y - m0.y - (mid.y - m0.mid.y));
      return {
        anchorMoved: r1(Math.hypot(last.x - first.x, last.y - first.y)),
        fingersMoved: r1(Math.hypot(mEnd.mid.x - m0.mid.x, mEnd.mid.y - m0.mid.y)),
        offFingers: r1(Math.max(...withMid.map((s) => off(s, s.mid)))),
        offFingersFinal: r1(off(last, mEnd.mid)),
        samples: p.samples.length,
        ...osd,
      };
    });
  }

  // ---------------------------------------------------------------- setup

  /**
   * Chooses the annotation context. SETUP, through JS: the context picker is
   * a plain `<select>`, and on iPadOS a tap on it opens a native popup menu
   * that covers the toolbar and was the spike's main source of flakiness.
   * The dev apps offer no other route (no context shortcut without a hardware
   * keyboard, no buttons), so this sets the select's value and fires the
   * `change` event the app listens to, which runs the app's own handler
   * exactly as picking from the popup does (it also switches to Navigate).
   */
  async selectContext(label: ContextLabel): Promise<void> {
    const ok = await this.device.run((wanted: string) => {
      const select = document.querySelector('select');
      if (!select) return false;
      const option = [...select.options].find((o) => (o.textContent ?? '').trim() === wanted);
      if (!option) return false;
      // React tracks the value through the native setter; Solid reads it in onChange.
      const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')?.set;
      setter?.call(select, option.value);
      select.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    }, label);
    if (!ok) throw new Error(`no context "${label}"`);
    await this.waitFor(
      () =>
        this.device.run(
          () => document.querySelector('select')?.selectedOptions[0]?.textContent?.trim() ?? '',
        ),
      (v) => v === label,
      { what: `context ${label}` },
    );
    await this.waitFor(
      () => this.tool('tool-navigate'),
      (t) => t.active,
      {
        what: 'Navigate active after a context change',
      },
    );
    await this.settleLayout();
  }

  /**
   * Imports a document through the app's Import JSON panel. SETUP, through
   * JS: the panel is opened and confirmed with `click()` on its own buttons,
   * and the text goes in through the textarea's `input` event, so the app's
   * own import path (deserialize + loadAnnotations, alerts) runs.
   */
  async importJson(json: string): Promise<void> {
    const opened = await this.device.run(() => {
      const button = [...document.querySelectorAll('button')].find(
        (b) => (b.textContent ?? '').trim() === 'Import JSON',
      );
      button?.click();
      return !!button;
    });
    if (!opened) throw new Error('no Import JSON button');
    await this.waitFor(
      () => this.device.run(() => !!document.querySelector('textarea[placeholder^="Paste"]')),
      (v) => v,
      { what: 'import panel' },
    );
    await this.device.run((text: string) => {
      const area = document.querySelector<HTMLTextAreaElement>('textarea[placeholder^="Paste"]');
      if (!area) throw new Error('no import textarea');
      const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set;
      setter?.call(area, text);
      area.dispatchEvent(new Event('input', { bubbles: true }));
    }, json);
    await sleep(100);
    await this.device.run(() => {
      const confirm = [...document.querySelectorAll('button')].find(
        (b) => (b.textContent ?? '').trim() === 'Confirm',
      );
      if (!confirm) throw new Error('no Confirm button');
      confirm.click();
    });
    await this.waitFor(
      () => this.device.run(() => !document.querySelector('textarea[placeholder^="Paste"]')),
      (closed) => closed,
      { what: 'import panel to close (an alert keeps it open)' },
    );
    await sleep(500);
  }

  // ------------------------------------------------------- native actions

  /** Native tap on the centre of the element with this test id. */
  async tapTestId(testId: string, opts: { readonly settleMs?: number } = {}): Promise<void> {
    await this.tapSelector(`[data-testid="${testId}"]`, opts);
  }

  async tapSelector(selector: string, opts: { readonly settleMs?: number } = {}): Promise<void> {
    // Bring it on screen first (the filmstrip scrolls), then measure: the
    // page can shift by a few points between calls.
    await this.device.run((sel: string) => {
      document.querySelector(sel)?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }, selector);
    await this.calibrate();
    const r = await this.rectOf(selector);
    if (!r || r.width === 0) throw new Error(`nothing to tap at ${selector}`);
    await this.tapAt({ x: r.left + r.width / 2, y: r.top + r.height / 2 });
    await sleep(opts.settleMs ?? 300);
  }

  async tapAt(p: Point, holdMs = 60): Promise<void> {
    await this.device.gesture(tapFrames(p, holdMs));
  }

  /** Activates a tool by tapping its toolbar button, and checks it took. */
  async chooseTool(
    testId:
      | 'tool-navigate'
      | 'tool-select'
      | 'tool-rectangle'
      | 'tool-circle'
      | 'tool-line'
      | 'tool-point'
      | 'tool-polyline'
      | 'tool-freeHandPath'
      | 'tool-segmentationBrush',
  ): Promise<void> {
    for (let attempt = 1; attempt <= 2; attempt++) {
      await this.tapTestId(testId);
      const state = await this.tool(testId);
      if (state.active) {
        // The brush row comes and goes with the tool, which moves the viewer
        // and makes OSD re-fit the image a frame or more later.
        await this.settleLayout();
        return;
      }
      if (state.disabled) throw new Error(`${testId} is disabled`);
      // A tap the page did not see as a click (it landed during a layout
      // shift): measure again and retry once. Logged, so it shows in a report.
      log(`${testId} not active after tap ${attempt}; retrying`);
    }
    throw new Error(`${testId} did not become active`);
  }

  /**
   * Waits until the viewer's box and the image's placement in it stop
   * changing (two reads 150 ms apart agree to half a pixel), so a point
   * computed next is where the next touch lands. A toolbar row appearing or
   * going (the brush controls) resizes the viewer, and OSD re-fits the image
   * on a later animation frame: a point computed in between lands up to
   * 25 px off, which turned taps on thin strokes into taps on empty image.
   */
  async settleLayout(timeoutMs = 3000): Promise<void> {
    const read = (): Promise<number[]> =>
      this.device.run(() => {
        const el = document.querySelector('.openseadragon-canvas') as
          | (Element & {
              __osdOverlay?: {
                imageToScreen(p: { x: number; y: number }): { x: number; y: number };
              };
            })
          | null;
        if (!el?.__osdOverlay) return [];
        const r = el.getBoundingClientRect();
        const a = el.__osdOverlay.imageToScreen({ x: 0, y: 0 });
        const b = el.__osdOverlay.imageToScreen({ x: 1000, y: 1000 });
        return [r.left, r.top, r.width, r.height, a.x, a.y, b.x, b.y];
      });
    const start = Date.now();
    let prev = await read();
    for (;;) {
      await sleep(150);
      const next = await read();
      if (next.length > 0 && next.every((v, i) => Math.abs(v - (prev[i] ?? NaN)) < 0.5)) return;
      if (Date.now() - start > timeoutMs) {
        log(`layout still moving after ${timeoutMs} ms`);
        return;
      }
      prev = next;
    }
  }

  /** One-finger drag along page points. */
  async drag(
    points: readonly Point[],
    opts: { readonly stepMs?: number; readonly pressMs?: number; readonly holdMs?: number } = {},
  ): Promise<void> {
    await this.calibrate();
    await this.device.gesture(dragFrames(points, opts));
  }

  async gesture(frames: readonly Frame[]): Promise<void> {
    await this.calibrate();
    await this.device.gesture(frames);
  }

  /**
   * Drags the brush-size slider's thumb natively. `fraction` 1 is the far
   * right (512px). Returns the radius the toolbar then shows.
   */
  async dragBrushSlider(fraction: number): Promise<number> {
    const r = await this.rectOf('[data-testid="brush-radius"]');
    if (!r) throw new Error('no brush slider (is the brush active?)');
    const current = await this.brushRadius();
    const t = (current - 1) / 511;
    const from = { x: r.left + 8 + (r.width - 16) * t, y: r.top + r.height / 2 };
    const to = {
      x: fraction >= 1 ? r.left + r.width + 30 : r.left + 8 + (r.width - 16) * fraction,
      y: from.y,
    };
    await this.drag([from, { x: (from.x + to.x) / 2, y: from.y }, to], { pressMs: 150 });
    await sleep(300);
    return this.brushRadius();
  }

  async brushRadius(): Promise<number> {
    const text = await this.device.run(
      () => document.querySelector('[data-testid="brush-radius-value"]')?.textContent ?? '',
    );
    const n = Number.parseInt(text, 10);
    if (!Number.isFinite(n)) throw new Error(`no brush radius shown (${text})`);
    return n;
  }

  /**
   * Frames for a second finger that swipes down from the top-right screen
   * edge, starting `startMs` into a gesture: iPadOS begins to open Control
   * Center, which cancels every touch on the page (pointercancel and
   * touchcancel), as the guide's "pull down Control Center" does by hand.
   * The swipe is short, so the panel only peeks; `dismissSystemUi` closes it.
   */
  async controlCenterPull(distance = 120): Promise<(t: number) => Point | null> {
    const screen = await this.device.run(() => ({
      w: window.screen.width,
      h: window.screen.height,
    }));
    const toPage = (p: Point): Point => this.device.toPage(p);
    // t in [0, 1] across the pull: lands at the edge, moves `distance` pt down.
    return (t: number) =>
      t < 0 || t > 1 ? null : toPage({ x: screen.w - 40, y: 3 + distance * t });
  }

  /**
   * After a Control Center pull the panel stays half open and swallows the
   * next tap. Tap an empty spot of the filmstrip column below its tiles (a
   * no-op for the page when nothing is open) and wait for the panel to go.
   */
  async dismissSystemUi(): Promise<void> {
    await sleep(800);
    const strip = await this.rectOf('[data-testid="filmstrip"]');
    const v = await this.viewerRect();
    const p = strip
      ? { x: strip.left + strip.width / 2, y: v.top + v.height - 20 }
      : { x: v.left + 10, y: v.top + v.height - 10 };
    await this.device.gesture(tapFrames(p));
    await sleep(1000);
  }

  /** Long press with no movement, by one finger. */
  async longPress(p: Point, ms: number): Promise<void> {
    await this.gesture([
      { ms: 0, contacts: [p] },
      { ms, contacts: [p] },
      { ms: 0, contacts: [null] },
    ]);
  }
}
