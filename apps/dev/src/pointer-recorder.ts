import { deserialize } from 'osdlabel';
import type {
  AnnotationContextId,
  AnnotationId,
  ContextState,
  ImageId,
  OsdAnnotation,
  ToolType,
  UIState,
} from 'osdlabel';
import { POINTER_RECORDING_FORMAT, POINTER_RECORDING_VERSION } from './pointer-recording-schema.js';
import type {
  PointerRecording,
  RecordedAppState,
  RecordedEvent,
  RecordedPointerEvent,
  RecordedTarget,
  RecordedTouch,
  ViewSnapshot,
} from './pointer-recording-schema.js';

/**
 * An opt-in recorder of raw pointer input, shared by both dev apps, for
 * capturing real Apple Pencil and finger input on an iPad once and replaying
 * it in the E2E suite (`tests/e2e/pointer-recordings.spec.ts`). The file
 * format is `pointer-recording-schema.ts`; how to record takes is
 * `tests/e2e/fixtures/pointer-recordings/README.md`.
 *
 * `?record` installs it, with a small panel over the bottom of the filmstrip
 * (Start / Stop, a take name, Share / Download / Copy) that needs no keyboard
 * and no devtools. `?record=headless` installs it without the panel, for the
 * replayer and for tests that record programmatically. Without the parameter
 * nothing is installed: no listener, no element, no `window` hook.
 *
 * What it sees: every trusted pointer, touch, Safari gesture and wheel event
 * dispatched anywhere in the page, from a passive capture-phase listener on
 * `window`, the first point any event passes through. That is a superset of
 * what the viewer's OpenSeadragon `MouseTracker` sees, and each event's target
 * says whether it reached the tracker's element. Untrusted events are left
 * out: they are the overlay's own forwarding of input to Fabric (and a
 * replay's events), not input. Nothing is ever prevented or stopped.
 *
 * Its own panel's input is left out: any event targeting the panel, and every
 * event of a pointer or touch that went down on it, until it lifts.
 *
 * `window.__pointerRecorder` (both modes) is what the E2E replayer drives:
 * `start(name)`, `stop()` (returns the recording), `restore(app, annotations)`
 * (puts the app in a recorded start state), `exportAnnotations()`, `view()`.
 */

/** What an app hands the recorder: its state, and the actions a replay restores it with. */
export interface PointerRecorderHost {
  /** The latest UI and context state (for React, the store's, not the last render's). */
  state(): { readonly uiState: UIState; readonly contextState: ContextState };
  /** The document the app's Export JSON produces: `serialize(annotationState)`. */
  exportAnnotations(): unknown[];
  readonly actions: {
    loadAnnotations(byImage: Record<ImageId, Record<AnnotationId, OsdAnnotation>>): void;
    assignImageToCell(cellIndex: number, imageId: ImageId): void;
    setActiveContext(id: AnnotationContextId | null): void;
    setActiveTool(tool: ToolType | 'select' | null): void;
    setBrushRadius(radius: number): void;
    setBrushErasing(erasing: boolean): void;
    setSelectedAnnotation(id: AnnotationId | null): void;
    resetActiveImageView(): void;
    rotateActiveImageCW(): void;
    flipActiveImageH(): void;
    flipActiveImageV(): void;
  };
}

/** The `window.__pointerRecorder` API. */
export interface PointerRecorderApi {
  readonly recording: boolean;
  start(name?: string, source?: PointerRecording['source']): void;
  stop(): PointerRecording;
  last(): PointerRecording | null;
  restore(app: RecordedAppState, annotations: unknown[]): void;
  /** The document Export JSON would produce now: what a replay is compared on. */
  exportAnnotations(): unknown[];
  /** The active cell's view now, as a take's `expected.view` records it. */
  view(): ViewSnapshot | null;
}

/** The take names the recording guide asks for, offered in the panel so nobody types. */
export const SUGGESTED_TAKES = [
  'pencil-slow-stroke',
  'pencil-fast-scribble',
  'pencil-with-palm-resting',
  'palm-first-then-pencil',
  'pencil-while-finger-down',
  'finger-rectangle',
  'pinch-navigate',
  'pinch-during-brush-stroke',
  'pencil-hover-then-stroke',
  'long-press-vertex-edit',
] as const;

/** The query value of `record`: absent, with the panel, or without it. */
export function recorderMode(search: string): 'off' | 'panel' | 'headless' {
  const value = new URLSearchParams(search).get('record');
  if (value === null) return 'off';
  return value === 'headless' ? 'headless' : 'panel';
}

const POINTER_EVENTS = [
  'pointerdown',
  'pointermove',
  'pointerup',
  'pointercancel',
  'pointerover',
  'pointerout',
  'pointerenter',
  'pointerleave',
  'gotpointercapture',
  'lostpointercapture',
] as const;
const TOUCH_EVENTS = ['touchstart', 'touchmove', 'touchend', 'touchcancel'] as const;
const GESTURE_EVENTS = ['gesturestart', 'gesturechange', 'gestureend'] as const;

/** Safari's `GestureEvent`, which no DOM typing declares. */
interface GestureEventLike extends UIEvent {
  readonly scale: number;
  readonly rotation: number;
  readonly clientX?: number;
  readonly clientY?: number;
}

/** iOS adds these to `Touch`; Chromium has some of them. */
interface TouchExtras {
  readonly touchType?: string;
  readonly altitudeAngle?: number;
  readonly azimuthAngle?: number;
}

/** iOS and recent Chromium add these to `PointerEvent`. */
interface PointerExtras {
  readonly altitudeAngle?: number;
  readonly azimuthAngle?: number;
}

interface ViewerHooks {
  readonly element: HTMLElement;
  readonly viewport: {
    getZoom(current?: boolean): number;
    getCenter(current?: boolean): { x: number; y: number };
    getRotation(current?: boolean): number;
    getFlip(): boolean;
    getContainerSize(): { x: number; y: number };
  };
  readonly world: {
    getItemCount(): number;
    getItemAt(i: number): { getContentSize(): { x: number; y: number } };
  };
}
interface OverlayHooks {
  screenToImage(p: { x: number; y: number }): { x: number; y: number };
}
type CanvasWithHooks = HTMLElement & { __osdViewer?: ViewerHooks; __osdOverlay?: OverlayHooks };

const round = (n: number, places = 2): number => {
  const f = 10 ** places;
  return Math.round(n * f) / f;
};

function modsOf(e: { altKey: boolean; ctrlKey: boolean; metaKey: boolean; shiftKey: boolean }) {
  const mods =
    (e.altKey ? 1 : 0) | (e.ctrlKey ? 2 : 0) | (e.metaKey ? 4 : 0) | (e.shiftKey ? 8 : 0);
  return mods === 0 ? {} : { mods };
}

/** The active cell's viewer canvas. The recorder assumes a 1 x 1 grid, as the replayer does. */
function viewerCanvas(): CanvasWithHooks | null {
  return document.querySelector<CanvasWithHooks>('.openseadragon-canvas');
}

function describeElement(el: Element): string {
  const cls =
    typeof el.className === 'string' && el.className.trim() !== ''
      ? '.' + el.className.trim().split(/\s+/).join('.')
      : '';
  return `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ''}${cls}`;
}

function viewSnapshot(): ViewSnapshot | null {
  const canvas = viewerCanvas();
  const viewer = canvas?.__osdViewer;
  const overlay = canvas?.__osdOverlay;
  if (!canvas || !viewer || !overlay) return null;
  const rect = canvas.getBoundingClientRect();
  const centre = { x: rect.width / 2, y: rect.height / 2 };
  const anchorImage = overlay.screenToImage(centre);
  const probeXImage = overlay.screenToImage({ x: centre.x + 100, y: centre.y });
  const probeYImage = overlay.screenToImage({ x: centre.x, y: centre.y + 100 });
  const vp = viewer.viewport;
  const center = vp.getCenter(true);
  const size = vp.getContainerSize();
  const pt = (p: { x: number; y: number }, places = 4) => ({
    x: round(p.x, places),
    y: round(p.y, places),
  });
  const client = { x: rect.left + centre.x, y: rect.top + centre.y };
  return {
    zoom: vp.getZoom(true),
    center: pt(center, 8),
    rotation: vp.getRotation(true),
    flipped: vp.getFlip(),
    containerSize: pt(size),
    imagePerScreen: Math.hypot(probeXImage.x - anchorImage.x, probeXImage.y - anchorImage.y) / 100,
    anchor: { client: pt(client), image: pt(anchorImage) },
    probeX: { client: pt({ x: client.x + 100, y: client.y }), image: pt(probeXImage) },
    probeY: { client: pt({ x: client.x, y: client.y + 100 }), image: pt(probeYImage) },
  };
}

function appState(host: PointerRecorderHost): RecordedAppState {
  const { uiState, contextState } = host.state();
  const cell = uiState.activeCellIndex;
  const transform = uiState.cellTransforms[cell];
  const contextId = contextState.activeContextId;
  const context = contextState.contexts.find((c) => c.id === contextId);
  return {
    activeCellIndex: cell,
    gridColumns: uiState.gridColumns,
    gridRows: uiState.gridRows,
    activeImageId: uiState.gridAssignments[cell] ?? null,
    activeContextId: contextId ?? null,
    activeContextLabel: context?.label ?? null,
    activeTool: uiState.activeTool,
    brushRadius: uiState.brushRadius,
    brushErasing: uiState.brushErasing,
    selectedAnnotationId: uiState.selectedAnnotationId,
    cellTransform: {
      rotation: transform?.rotation ?? 0,
      flippedH: transform?.flippedH ?? false,
      flippedV: transform?.flippedV ?? false,
    },
  };
}

function imageSize(): { width: number; height: number } | null {
  const world = viewerCanvas()?.__osdViewer?.world;
  if (!world || world.getItemCount() === 0) return null;
  const size = world.getItemAt(0).getContentSize();
  return { width: size.x, height: size.y };
}

/** The page's query without `record`, which the replayer adds back as it needs. */
function searchWithoutRecord(): string {
  const params = new URLSearchParams(window.location.search);
  params.delete('record');
  const rest = params.toString();
  return rest === '' ? '' : `?${rest}`;
}

/** One take in progress. */
class Take {
  readonly events: RecordedEvent[] = [];
  readonly targets: RecordedTarget[] = [];
  readonly counts = { pointer: 0, touch: 0, gesture: 0, wheel: 0, pen: 0, cancel: 0 };
  private readonly _targetIndex = new Map<EventTarget, number>();
  private readonly _t0 = performance.now();
  readonly startedAt = new Date().toISOString();

  constructor(
    readonly name: string,
    readonly source: PointerRecording['source'],
    readonly start: PointerRecording['start'],
  ) {}

  /**
   * ms since the take started, for an event's `timeStamp`, which should be on
   * the clock `performance.now` reads. Not every event is: Playwright's mouse
   * input in macOS WebKit carries a `timeStamp` some 8 x 10^11 ms off it,
   * while the capture events the browser derives from that input are on it.
   * Taken as is, a take's times jump by that much, and its replay waits for
   * them. An event is handled within moments of its `timeStamp`, so one more
   * than a minute from now is on another clock, and the time it is handled
   * stands in for it.
   */
  time(timeStamp: number): number {
    const now = performance.now();
    const t = Math.abs(timeStamp - now) > 60_000 ? now : timeStamp;
    return round(t - this._t0, 1);
  }

  target(t: EventTarget | null): number {
    const key = t ?? window;
    const known = this._targetIndex.get(key);
    if (known !== undefined) return known;
    const index = this.targets.length;
    this.targets.push(describeTarget(key));
    this._targetIndex.set(key, index);
    return index;
  }
}

function describeTarget(t: EventTarget): RecordedTarget {
  if (t === window) return { kind: 'window' };
  if (t === document) return { kind: 'document' };
  if (!(t instanceof Element)) return { kind: 'page', desc: String(t) };
  const root = viewerCanvas()?.__osdViewer?.element;
  if (root && root.contains(t)) {
    const path: number[] = [];
    let el: Element = t;
    while (el !== root) {
      const parent: Element | null = el.parentElement;
      if (!parent) break;
      path.unshift(Array.prototype.indexOf.call(parent.children, el));
      el = parent;
    }
    return { kind: 'viewer', path, desc: describeElement(t) };
  }
  const testId = t.closest('[data-testid]')?.getAttribute('data-testid');
  return { kind: 'page', desc: describeElement(t), ...(testId ? { testId } : {}) };
}

function recordPointer(take: Take, e: PointerEvent): void {
  const extras = e as PointerEvent & PointerExtras;
  const ev: { -readonly [K in keyof RecordedPointerEvent]: RecordedPointerEvent[K] } = {
    t: take.time(e.timeStamp),
    type: e.type as RecordedPointerEvent['type'],
    target: take.target(e.target),
    pointerId: e.pointerId,
    pointerType: e.pointerType,
    x: round(e.clientX),
    y: round(e.clientY),
  };
  if (e.isPrimary) ev.isPrimary = true;
  if (e.button !== -1) ev.button = e.button;
  if (e.buttons !== 0) ev.buttons = e.buttons;
  if (e.width !== 1) ev.width = round(e.width);
  if (e.height !== 1) ev.height = round(e.height);
  if (e.pressure !== 0) ev.pressure = round(e.pressure, 4);
  if (e.tangentialPressure !== 0) ev.tangentialPressure = round(e.tangentialPressure, 4);
  if (e.tiltX !== 0) ev.tiltX = e.tiltX;
  if (e.tiltY !== 0) ev.tiltY = e.tiltY;
  if (e.twist !== 0) ev.twist = e.twist;
  if (typeof extras.altitudeAngle === 'number' && extras.altitudeAngle !== Math.PI / 2) {
    ev.altitudeAngle = round(extras.altitudeAngle, 4);
  }
  if (typeof extras.azimuthAngle === 'number' && extras.azimuthAngle !== 0) {
    ev.azimuthAngle = round(extras.azimuthAngle, 4);
  }
  const mods = modsOf(e);
  if (mods.mods !== undefined) ev.mods = mods.mods;
  if (e.type === 'pointermove' && typeof e.getCoalescedEvents === 'function') {
    const coalesced = e.getCoalescedEvents();
    if (coalesced.length > 1) {
      ev.coalesced = coalesced.map((c) => [
        round(c.timeStamp - e.timeStamp, 1),
        round(c.clientX),
        round(c.clientY),
        round(c.pressure, 4),
        c.tiltX,
        c.tiltY,
      ]);
    }
    const predicted = typeof e.getPredictedEvents === 'function' ? e.getPredictedEvents() : [];
    if (predicted.length > 0) ev.predicted = predicted.length;
  }
  take.events.push(ev);
  take.counts.pointer++;
  if (e.pointerType === 'pen') take.counts.pen++;
  if (e.type === 'pointercancel') take.counts.cancel++;
}

function recordTouchList(take: Take, list: TouchList): RecordedTouch[] {
  return Array.from(list, (touch) => {
    const extras = touch as Touch & TouchExtras;
    const t: { -readonly [K in keyof RecordedTouch]: RecordedTouch[K] } = {
      id: touch.identifier,
      target: take.target(touch.target),
      x: round(touch.clientX),
      y: round(touch.clientY),
    };
    if (touch.radiusX) t.radiusX = round(touch.radiusX);
    if (touch.radiusY) t.radiusY = round(touch.radiusY);
    if (touch.rotationAngle) t.rotationAngle = round(touch.rotationAngle);
    if (touch.force) t.force = round(touch.force, 4);
    if (extras.touchType) t.touchType = extras.touchType;
    if (typeof extras.altitudeAngle === 'number') t.altitudeAngle = round(extras.altitudeAngle, 4);
    if (typeof extras.azimuthAngle === 'number') t.azimuthAngle = round(extras.azimuthAngle, 4);
    return t;
  });
}

/**
 * Installs the recorder when the page's query asks for it (`?record`), and
 * does nothing otherwise. Call once, with the app's host, as soon as the app's
 * state exists.
 */
export function installPointerRecorder(host: PointerRecorderHost): void {
  const mode = recorderMode(window.location.search);
  if (mode === 'off') return;

  let take: Take | null = null;
  let last: PointerRecording | null = null;
  let panel: RecorderPanel | null = null;
  /** Pointers and touches that went down on the panel, ignored until they lift. */
  const panelPointers = new Set<number>();
  const panelTouches = new Set<number>();

  const onPanel = (t: EventTarget | null) =>
    panel !== null && t instanceof Node && panel.contains(t);

  const onPointer = (event: Event) => {
    const e = event as PointerEvent;
    if (!e.isTrusted || take === null) return;
    if (e.type === 'pointerdown' && onPanel(e.target)) panelPointers.add(e.pointerId);
    if (panelPointers.has(e.pointerId) || onPanel(e.target)) {
      if (e.type === 'pointerup' || e.type === 'pointercancel') panelPointers.delete(e.pointerId);
      return;
    }
    recordPointer(take, e);
    panel?.scheduleUpdate();
  };

  const onTouch = (event: Event) => {
    const e = event as TouchEvent;
    if (!e.isTrusted || take === null) return;
    const changed = Array.from(e.changedTouches);
    if (e.type === 'touchstart') {
      for (const t of changed) if (onPanel(t.target)) panelTouches.add(t.identifier);
    }
    const ours = changed.every((t) => panelTouches.has(t.identifier));
    if (e.type === 'touchend' || e.type === 'touchcancel') {
      for (const t of changed) panelTouches.delete(t.identifier);
    }
    if (ours && changed.length > 0) return;
    take.events.push({
      t: take.time(e.timeStamp),
      type: e.type as (typeof TOUCH_EVENTS)[number],
      target: take.target(e.target),
      ...modsOf(e),
      touches: recordTouchList(take, e.touches),
      changed: recordTouchList(take, e.changedTouches),
    });
    take.counts.touch++;
    panel?.scheduleUpdate();
  };

  const onGesture = (event: Event) => {
    const e = event as GestureEventLike;
    if (!e.isTrusted || take === null || onPanel(e.target)) return;
    take.events.push({
      t: take.time(e.timeStamp),
      type: e.type as (typeof GESTURE_EVENTS)[number],
      target: take.target(e.target),
      x: round(e.clientX ?? 0),
      y: round(e.clientY ?? 0),
      scale: round(e.scale, 4),
      rotation: round(e.rotation, 2),
    });
    take.counts.gesture++;
    panel?.scheduleUpdate();
  };

  const onWheel = (event: Event) => {
    const e = event as WheelEvent;
    if (!e.isTrusted || take === null || onPanel(e.target)) return;
    take.events.push({
      t: take.time(e.timeStamp),
      type: 'wheel',
      target: take.target(e.target),
      ...modsOf(e),
      x: round(e.clientX),
      y: round(e.clientY),
      deltaX: round(e.deltaX),
      deltaY: round(e.deltaY),
      deltaMode: e.deltaMode,
    });
    take.counts.wheel++;
    panel?.scheduleUpdate();
  };

  // Passive and in the capture phase on `window`: first to see every event,
  // and unable to change what happens to it.
  const options: AddEventListenerOptions = { capture: true, passive: true };
  for (const type of POINTER_EVENTS) window.addEventListener(type, onPointer, options);
  for (const type of TOUCH_EVENTS) window.addEventListener(type, onTouch, options);
  for (const type of GESTURE_EVENTS) window.addEventListener(type, onGesture, options);
  window.addEventListener('wheel', onWheel, options);

  const api: PointerRecorderApi = {
    get recording() {
      return take !== null;
    },
    start(name = 'take', source = 'device') {
      const canvas = viewerCanvas();
      const rect = canvas?.getBoundingClientRect();
      take = new Take(name, source, {
        app: appState(host),
        imageSize: imageSize(),
        cellRect: {
          left: round(rect?.left ?? 0),
          top: round(rect?.top ?? 0),
          width: round(rect?.width ?? 0),
          height: round(rect?.height ?? 0),
        },
        view: viewSnapshot(),
        annotations: host.exportAnnotations(),
      });
      panel?.update();
    },
    stop() {
      if (take === null) throw new Error('not recording');
      const done = take;
      take = null;
      last = {
        format: POINTER_RECORDING_FORMAT,
        version: POINTER_RECORDING_VERSION,
        name: done.name,
        recordedAt: done.startedAt,
        source: done.source,
        environment: {
          userAgent: navigator.userAgent,
          framework: document.documentElement.dataset['framework'] ?? 'unknown',
          devicePixelRatio: window.devicePixelRatio,
          maxTouchPoints: navigator.maxTouchPoints,
          viewport: { width: window.innerWidth, height: window.innerHeight },
          page: { path: window.location.pathname, search: searchWithoutRecord() },
        },
        start: done.start,
        targets: done.targets,
        events: done.events,
        expected: {
          t: done.time(performance.now()),
          annotations: host.exportAnnotations(),
          view: viewSnapshot(),
        },
      };
      panel?.update();
      return last;
    },
    last: () => last,
    exportAnnotations: () => host.exportAnnotations(),
    view: () => viewSnapshot(),
    restore(app, annotations) {
      const { actions } = host;
      const { byImage, skipped } = deserialize(annotations);
      if (skipped.length > 0) {
        throw new Error(`${skipped.length} recorded annotation(s) could not be loaded`);
      }
      actions.loadAnnotations(byImage);
      if (app.activeImageId !== null) {
        actions.assignImageToCell(app.activeCellIndex, app.activeImageId as ImageId);
      }
      actions.setActiveContext(app.activeContextId as AnnotationContextId | null);
      actions.resetActiveImageView();
      for (let r = 0; r < Math.round(app.cellTransform.rotation / 90) % 4; r++) {
        actions.rotateActiveImageCW();
      }
      if (app.cellTransform.flippedH) actions.flipActiveImageH();
      if (app.cellTransform.flippedV) actions.flipActiveImageV();
      actions.setActiveTool(app.activeTool as ToolType | 'select' | null);
      actions.setBrushRadius(app.brushRadius);
      actions.setBrushErasing(app.brushErasing);
      actions.setSelectedAnnotation(app.selectedAnnotationId as AnnotationId | null);
    },
  };
  (window as unknown as { __pointerRecorder?: PointerRecorderApi }).__pointerRecorder = api;

  if (mode === 'panel') panel = new RecorderPanel(api, () => take?.counts ?? null);
}

/**
 * The on-screen control: over the bottom of the filmstrip, clear of the
 * image, with touch-sized buttons. Everything is plain DOM, so it is the same
 * in both apps.
 */
class RecorderPanel {
  private readonly _root = document.createElement('div');
  private readonly _status = document.createElement('div');
  private readonly _name = document.createElement('select');
  private readonly _custom = document.createElement('input');
  private readonly _toggle = document.createElement('button');
  private readonly _share = document.createElement('button');
  private readonly _download = document.createElement('button');
  private readonly _copy = document.createElement('button');
  private _pending = false;

  constructor(
    private readonly _api: PointerRecorderApi,
    private readonly _counts: () => Take['counts'] | null,
  ) {
    const root = this._root;
    root.dataset['testid'] = 'pointer-recorder';
    root.setAttribute('role', 'region');
    root.setAttribute('aria-label', 'Pointer recorder');
    Object.assign(root.style, {
      position: 'fixed',
      zIndex: '2000',
      display: 'flex',
      flexDirection: 'column',
      gap: '4px',
      padding: '4px',
      boxSizing: 'border-box',
      background: 'rgba(20, 20, 32, 0.95)',
      border: '1px solid #c62828',
      borderRadius: '6px',
      color: '#fff',
      font: '12px system-ui, sans-serif',
      touchAction: 'manipulation',
      userSelect: 'none',
      webkitUserSelect: 'none',
    });

    this._status.dataset['testid'] = 'pointer-recorder-status';
    this._status.style.whiteSpace = 'pre-line';

    this._name.dataset['testid'] = 'pointer-recorder-name';
    for (const name of [...SUGGESTED_TAKES, 'custom']) {
      const option = document.createElement('option');
      option.value = name;
      option.textContent = name;
      this._name.append(option);
    }
    this._custom.dataset['testid'] = 'pointer-recorder-custom-name';
    this._custom.placeholder = 'custom name';
    this._custom.style.display = 'none';
    this._name.addEventListener('change', () => {
      this._custom.style.display = this._name.value === 'custom' ? '' : 'none';
    });
    for (const input of [this._name, this._custom]) {
      Object.assign(input.style, { minHeight: '32px', fontSize: '14px', width: '100%' });
    }

    const button = (el: HTMLButtonElement, testId: string, label: string, onClick: () => void) => {
      el.type = 'button';
      el.dataset['testid'] = testId;
      el.textContent = label;
      Object.assign(el.style, {
        minHeight: '40px',
        fontSize: '14px',
        border: '1px solid #555',
        borderRadius: '4px',
        background: '#2a2a3e',
        color: '#fff',
      });
      el.addEventListener('click', onClick);
    };
    button(this._toggle, 'pointer-recorder-toggle', 'Start', () => this._onToggle());
    button(this._share, 'pointer-recorder-share', 'Share…', () => void this._onShare());
    button(this._download, 'pointer-recorder-download', 'Download', () => this._onDownload());
    button(this._copy, 'pointer-recorder-copy', 'Copy', () => void this._onCopy());

    root.append(this._status, this._name, this._custom, this._toggle);
    if (typeof navigator.share === 'function') root.append(this._share);
    root.append(this._download, this._copy);
    document.body.append(root);
    this._place();
    window.addEventListener('resize', () => this._place());
    // The filmstrip may render after this runs; place again once it has.
    requestAnimationFrame(() => this._place());
    setTimeout(() => this._place(), 500);
    this.update();
  }

  contains(node: Node): boolean {
    return this._root.contains(node);
  }

  /** Over the filmstrip's bottom when there is one, else the bottom-left corner. */
  private _place(): void {
    const strip = document
      .querySelector('[data-testid^="filmstrip-item"]')
      ?.parentElement?.getBoundingClientRect();
    const style = this._root.style;
    if (strip && strip.width > 0) {
      style.left = `${strip.left}px`;
      style.width = `${Math.max(strip.width, 110)}px`;
      style.bottom = `${Math.max(0, window.innerHeight - strip.bottom)}px`;
    } else {
      style.left = '0px';
      style.width = '120px';
      style.bottom = '32px';
    }
  }

  /** Coalesce count refreshes to one per frame, so recording costs the page little. */
  scheduleUpdate(): void {
    if (this._pending) return;
    this._pending = true;
    requestAnimationFrame(() => {
      this._pending = false;
      this.update();
    });
  }

  update(): void {
    const counts = this._counts();
    const last = this._api.last();
    const recording = this._api.recording;
    // Written only when it changes: setting `textContent` replaces the text
    // node, and in WebKit a press on a text node removed before the release
    // fires no `click`. Counts refresh every frame while recording, so
    // rewriting the label each time made Stop miss about one press in ten.
    const label = recording ? '■ Stop' : '● Start';
    if (this._toggle.textContent !== label) this._toggle.textContent = label;
    this._toggle.style.background = recording ? '#c62828' : '#2a2a3e';
    this._name.disabled = recording;
    this._custom.disabled = recording;
    for (const el of [this._share, this._download, this._copy]) {
      el.disabled = recording || last === null;
      el.style.opacity = el.disabled ? '0.5' : '1';
    }
    let text: string;
    if (counts) {
      text =
        `REC ${this._takeName()}\n` +
        `pointer ${counts.pointer} (pen ${counts.pen})\n` +
        `touch ${counts.touch} · gest ${counts.gesture}\n` +
        `cancel ${counts.cancel} · wheel ${counts.wheel}`;
    } else if (last) {
      const size = Math.round(JSON.stringify(last).length / 1024);
      text = `Last: ${last.name}\n${last.events.length} events, ${size} KB\n${last.expected.annotations.length} annotations`;
    } else {
      text = 'Recorder idle';
    }
    if (this._status.textContent !== text) this._status.textContent = text;
  }

  private _takeName(): string {
    const raw = this._name.value === 'custom' ? this._custom.value : this._name.value;
    const clean = raw.trim().replace(/[^a-zA-Z0-9._-]+/g, '-');
    return clean === '' ? 'take' : clean;
  }

  private _onToggle(): void {
    if (this._api.recording) this._api.stop();
    else this._api.start(this._takeName());
    this.update();
  }

  private _file(): { name: string; json: string } | null {
    const last = this._api.last();
    if (!last) return null;
    return { name: `${last.name}.json`, json: JSON.stringify(last) };
  }

  private _flash(el: HTMLButtonElement, text: string): void {
    const label = el.textContent;
    el.textContent = text;
    setTimeout(() => (el.textContent = label), 1500);
  }

  /** iOS: the share sheet's Save to Files or AirDrop is the dependable way off the device. */
  private async _onShare(): Promise<void> {
    const file = this._file();
    if (!file) return;
    const blob = new File([file.json], file.name, { type: 'application/json' });
    try {
      if (navigator.canShare && !navigator.canShare({ files: [blob] })) {
        this._flash(this._share, 'Cannot share');
        return;
      }
      await navigator.share({ files: [blob], title: file.name });
    } catch (error) {
      // The person closing the sheet is an AbortError, not a failure.
      if (!(error instanceof DOMException && error.name === 'AbortError')) {
        this._flash(this._share, 'Share failed');
      }
    }
  }

  /** A plain `<a download>` with a blob URL; Safari asks where to put it. */
  private _onDownload(): void {
    const file = this._file();
    if (!file) return;
    const url = URL.createObjectURL(new Blob([file.json], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = file.name;
    a.rel = 'noopener';
    a.style.display = 'none';
    document.body.append(a);
    a.click();
    a.remove();
    // Safari reads the blob after the click returns; revoking at once can lose it.
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }

  private async _onCopy(): Promise<void> {
    const file = this._file();
    if (!file) return;
    try {
      await navigator.clipboard.writeText(file.json);
      this._flash(this._copy, 'Copied');
    } catch {
      this._flash(this._copy, 'Copy failed');
    }
  }
}
