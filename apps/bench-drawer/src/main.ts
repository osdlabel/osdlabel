import OpenSeadragon from 'openseadragon';
import { Circle, Line, Polygon, Rect } from 'fabric';
import type { FabricObject } from 'fabric';
import { getFabricOptions } from '@osdlabel/fabric-annotations';
import { FabricOverlay } from '@osdlabel/fabric-osd';
import { DEFAULT_VIEWER_OPTIONS, openImage } from '@osdlabel/osd-helper';
import { createImageId } from '@osdlabel/viewer-api';
import { fieldLayout, POLYGON_POINTS } from './annotation-field.js';
import { chooseZooms, coldZoomStops, fillStops, poseAt, zoomBetween } from './trajectory.js';
import type { Gesture, Pose, Scene } from './trajectory.js';

/**
 * The page side of the drawer bench: one configuration per page load.
 * `scripts/run.mjs` opens a page, calls `window.__drawerBench.run(config)`
 * once and closes it, so caches and WebGL contexts never carry over.
 */

export interface RunConfig {
  readonly drawer: 'canvas' | 'webgl';
  readonly cells: number;
  readonly overlay: boolean;
  /** Annotations per cell, or null for the standard six; see `addAnnotations`. */
  readonly annotations: number | null;
  /** Points in each of those polygons, or null for the usual 20. */
  readonly polygonPoints: number | null;
  /** Fabric's per-object cache: forced on or off, or as the library sets it. */
  readonly objectCaching: 'library' | 'on' | 'off';
  readonly dzi: string;
  readonly crossOrigin: boolean;
  readonly durationMs: number;
  readonly gestures: readonly Gesture[];
  readonly tileCache: number;
  /** Pan and zoom centre, as fractions of the image's width and height. */
  readonly center: readonly [number, number];
}

/** Per-frame samples of one timed stretch. Every array has one entry per frame. */
interface Samples {
  /** Difference between consecutive rAF timestamps, ms. */
  readonly intervals: number[];
  /** `viewer.drawer.draw()`, ms, summed over the cells. */
  readonly draw: number[];
  /** `FabricOverlay.sync()`, ms, summed over the cells. */
  readonly overlay: number[];
  /** Tiles handed to the drawer, summed over the cells. */
  readonly tiles: number[];
  /** Fabric object caches redrawn, summed over the cells. */
  readonly cacheRedraws: number[];
  /** `draw()` calls: one per cell per frame, less the first frame, which repeats a pose. */
  draws: number;
  /** Tiles that finished loading during the stretch. Near 0 when warm. */
  tilesLoaded: number;
  /** WebGL texture uploads outside and inside `draw()`, ms in total. */
  uploadMs: number;
}

interface Settle {
  /** CSS pixels per image pixel at this stop. */
  readonly imageZoom: number;
  readonly ms: number;
  readonly tilesLoaded: number;
}

interface TimedPhase extends Samples {
  readonly gesture: Gesture | 'zoom-in';
  readonly cold: boolean;
}

/** OSD internals that @types/openseadragon does not declare. */
interface DrawerInternals {
  draw(items: readonly unknown[]): void;
  getType(): string;
  readonly canvas: HTMLCanvasElement;
  _tileReadyHandler?(event: unknown): void;
  readonly _gl?: WebGLRenderingContext | null;
}

interface TiledImageInternals {
  isTainted(): boolean;
}

interface Cell {
  readonly viewer: OpenSeadragon.Viewer;
  readonly image: OpenSeadragon.TiledImage;
  readonly drawer: DrawerInternals;
}

/** Accumulated since the last frame callback; see `record`. */
const pending = {
  draw: 0,
  overlay: 0,
  tiles: 0,
  draws: 0,
  tilesLoaded: 0,
  uploadMs: 0,
  cacheRedraws: 0,
};
/** The first tile that failed to load; it invalidates the run. */
let failure: string | null = null;

const SETTLE_TIMEOUT_MS = 20_000;
const LEAD_IN_FRAMES = 5;
/** Repeats of a cached pass that turned out to load tiles. */
const MAX_WARM_RETRIES = 2;

function resetPending(): void {
  pending.draw = 0;
  pending.overlay = 0;
  pending.tiles = 0;
  pending.draws = 0;
  pending.tilesLoaded = 0;
  pending.uploadMs = 0;
  pending.cacheRedraws = 0;
}

const nextFrame = (): Promise<number> => new Promise((resolve) => requestAnimationFrame(resolve));

async function frames(n: number): Promise<void> {
  for (let i = 0; i < n; i++) await nextFrame();
}

function rendererOf(gl: WebGLRenderingContext): string {
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  return String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
}

/** Time the calls the bench reports. Nothing else is added to a cell's frame. */
function instrument(viewer: OpenSeadragon.Viewer, drawer: DrawerInternals): void {
  const draw = drawer.draw.bind(drawer);
  drawer.draw = (items): void => {
    const start = performance.now();
    draw(items);
    pending.draw += performance.now() - start;
    pending.draws++;
  };
  const upload = drawer._tileReadyHandler?.bind(drawer);
  if (upload) {
    drawer._tileReadyHandler = (event): void => {
      const start = performance.now();
      upload(event);
      pending.uploadMs += performance.now() - start;
    };
  }
  // Both stock drawers raise this from inside draw(), with the tiles they drew.
  const events = viewer as unknown as {
    addHandler(
      name: string,
      handler: (event: { readonly tiles: readonly unknown[] }) => void,
    ): void;
  };
  events.addHandler('tiled-image-drawn', (event) => {
    pending.tiles += event.tiles.length;
  });
  viewer.addHandler('tile-loaded', () => {
    pending.tilesLoaded++;
  });
  viewer.addHandler('tile-load-failed', (event) => {
    failure ??= `tile failed to load: ${event.tile.getUrl()} (${event.message})`;
  });
}

/** Counts each time an object is drawn into its own cache instead of the canvas. */
function countCacheRedraws(objects: readonly FabricObject[]): void {
  for (const obj of objects) {
    obj.on('before:render', ({ ctx }) => {
      if (ctx === obj._cacheContext) pending.cacheRedraws++;
    });
  }
}

/** `count` rectangles, polygons and points, spread over the pans' area. */
function annotationField(
  count: number,
  polygonPoints: number,
  image: OpenSeadragon.TiledImage,
  scene: Scene,
): FabricObject[] {
  const size = image.getContentSize();
  return fieldLayout(count, scene, size.x, polygonPoints).map((shape, i) => {
    const options = getFabricOptions(
      {
        strokeColor: '#ff0000',
        strokeWidth: 2,
        fillColor: '#ff0000',
        fillOpacity: 0.15,
        opacity: 1,
      },
      `bench-${i}`,
    );
    switch (shape.kind) {
      case 'rectangle':
        return new Rect({ ...options, ...shape.at, width: shape.size, height: shape.size * 0.7 });
      case 'polygon':
        return new Polygon([...shape.points], options);
      case 'point':
        return new Circle({ ...options, ...shape.at, radius: 5 });
    }
  });
}

/** Six annotations: three sized for the overview zoom, three for the deep zoom. */
function standardAnnotations(image: OpenSeadragon.TiledImage, scene: Scene): FabricObject[] {
  const size = image.getContentSize();
  const center = { x: scene.centerX * size.x, y: scene.centerY * size.x };
  const objects: FabricObject[] = [];
  for (const zoom of [scene.zooms.pan, scene.zooms.deep]) {
    // A tenth of the cell's width at this zoom, in image pixels.
    const u = size.x / zoom / 10;
    const options = (n: number): ReturnType<typeof getFabricOptions> =>
      getFabricOptions(
        {
          strokeColor: '#ff0000',
          strokeWidth: 2,
          fillColor: '#ff0000',
          fillOpacity: 0.15,
          opacity: 1,
        },
        `bench-${zoom}-${n}`,
      );
    objects.push(
      new Rect({ ...options(0), left: center.x - 2 * u, top: center.y, width: u, height: u }),
      new Circle({ ...options(1), left: center.x + 2 * u, top: center.y, radius: u / 2 }),
      zoom === scene.zooms.pan
        ? new Polygon(
            Array.from({ length: 24 }, (_, i) => {
              const a = (i / 24) * 2 * Math.PI;
              const r = u * (1 + 0.2 * (i % 2));
              return { x: center.x + r * Math.cos(a), y: center.y + r * Math.sin(a) };
            }),
            options(2),
          )
        : new Line([center.x - u, center.y - u, center.x + u, center.y - u], options(2)),
    );
  }
  return objects;
}

function addAnnotations(
  overlay: FabricOverlay,
  image: OpenSeadragon.TiledImage,
  scene: Scene,
  config: RunConfig,
): void {
  const objects =
    config.annotations === null
      ? standardAnnotations(image, scene)
      : annotationField(config.annotations, config.polygonPoints ?? POLYGON_POINTS, image, scene);
  if (config.objectCaching !== 'library') {
    for (const obj of objects) obj.objectCaching = config.objectCaching === 'on';
  }
  countCacheRedraws(objects);
  overlay.canvas.add(...objects);
  overlay.setMode('navigation');
  overlay.sync();
}

function openCell(element: HTMLElement, index: number, config: RunConfig): Promise<Cell> {
  const viewer = OpenSeadragon({
    ...DEFAULT_VIEWER_OPTIONS,
    element,
    drawer: config.drawer,
    maxImageCacheCount: config.tileCache,
    ...(config.crossOrigin ? { crossOriginPolicy: 'Anonymous' as const } : {}),
  });
  return new Promise((resolve, reject) => {
    viewer.addOnceHandler('open-failed', (event) => {
      reject(new Error(`could not open the image: ${event.message}`));
    });
    viewer.addOnceHandler('open', () => {
      const drawer = viewer.drawer as unknown as DrawerInternals;
      if (drawer.getType() !== config.drawer) {
        reject(new Error(`asked for the ${config.drawer} drawer, OSD made ${drawer.getType()}`));
        return;
      }
      instrument(viewer, drawer);
      resolve({ viewer, image: viewer.world.getItemAt(0), drawer });
    });
    // OSD carries the query over to every tile URL, so no two cells share a
    // tile in the browser's caches: a grid of different slides, not one slide
    // N times.
    const separator = config.dzi.includes('?') ? '&' : '?';
    openImage(viewer, {
      id: createImageId(`cell-${index}`),
      tileSource: `${config.dzi}${separator}cell=${index}`,
    });
  });
}

function apply(cells: readonly Cell[], pose: Pose): void {
  for (const { viewer } of cells) {
    viewer.viewport.zoomTo(pose.zoom, undefined, true);
    viewer.viewport.panTo(new OpenSeadragon.Point(pose.x, pose.y), true);
  }
}

/**
 * Wait until every cell reports `getFullyLoaded()`, and return the time from
 * the call until then. OSD sets the flag in its own frame update, so the
 * resolution is one frame, and the first two frames are skipped because the
 * flag still describes the previous pose.
 */
async function settle(cells: readonly Cell[]): Promise<number> {
  const start = performance.now();
  await frames(2);
  while (!cells.every((cell) => cell.image.getFullyLoaded())) {
    if (performance.now() - start > SETTLE_TIMEOUT_MS) {
      throw new Error(`tiles still loading after ${SETTLE_TIMEOUT_MS} ms`);
    }
    await nextFrame();
  }
  return performance.now() - start;
}

/** Drive every cell along `pose` for `durationMs` and record each frame. */
async function record(
  cells: readonly Cell[],
  durationMs: number,
  pose: (t: number) => Pose,
): Promise<Samples> {
  const samples: Samples = {
    intervals: [],
    draw: [],
    overlay: [],
    tiles: [],
    cacheRedraws: [],
    draws: 0,
    tilesLoaded: 0,
    uploadMs: 0,
  };
  apply(cells, pose(0));
  await frames(LEAD_IN_FRAMES);
  let previous = await nextFrame();
  const start = previous;
  resetPending();
  for (;;) {
    apply(cells, pose(Math.min(1, (previous - start) / durationMs)));
    // OSD draws in its own rAF callbacks, so by the next pass through this
    // loop each cell has drawn exactly once.
    const now = await nextFrame();
    samples.intervals.push(now - previous);
    samples.draw.push(pending.draw);
    samples.overlay.push(pending.overlay);
    samples.tiles.push(pending.tiles);
    samples.cacheRedraws.push(pending.cacheRedraws);
    samples.draws += pending.draws;
    samples.tilesLoaded += pending.tilesLoaded;
    samples.uploadMs += pending.uploadMs;
    resetPending();
    previous = now;
    if (now - start >= durationMs) return samples;
  }
}

/** Visit the gesture's path in steps, waiting at each, so the timed pass loads nothing. */
async function fill(cells: readonly Cell[], gesture: Gesture, scene: Scene): Promise<void> {
  for (const t of fillStops(gesture)) {
    apply(cells, poseAt(gesture, scene, t));
    await settle(cells);
  }
}

async function run(config: RunConfig): Promise<object> {
  const grid = document.getElementById('grid');
  if (!grid) throw new Error('no #grid');
  const columns = Math.ceil(Math.sqrt(config.cells));
  grid.style.gridTemplateColumns = `repeat(${columns}, 1fr)`;
  grid.style.gridAutoRows = '1fr';
  const elements = Array.from({ length: config.cells }, () => {
    const element = document.createElement('div');
    grid.appendChild(element);
    return element;
  });
  const cells = await Promise.all(elements.map((element, i) => openCell(element, i, config)));
  const first = cells[0];
  if (!first) throw new Error('no cells');

  const { viewport } = first.viewer;
  const cellSize = viewport.getContainerSize();
  const content = first.image.getContentSize();
  const scene: Scene = {
    centerX: config.center[0],
    centerY: (config.center[1] * content.y) / content.x,
    cellAspect: cellSize.y / cellSize.x,
    zooms: chooseZooms({
      home: viewport.getHomeZoom(),
      native: first.image.imageToViewportZoom(1),
      max: viewport.getMaxZoom(),
    }),
  };
  const imageZoom = (zoom: number): number => first.image.viewportToImageZoom(zoom);

  if (config.overlay) {
    for (const { viewer, image } of cells) {
      const overlay = new FabricOverlay(viewer);
      const sync = overlay.sync.bind(overlay);
      overlay.sync = (): void => {
        const start = performance.now();
        sync();
        pending.overlay += performance.now() - start;
      };
      addAnnotations(overlay, image, scene, config);
    }
  }
  await settle(cells);

  const phases: TimedPhase[] = [];

  // Cold: the first visit to each level, straight from the tile server.
  const settles: Settle[] = [];
  const zoomIn: Samples[] = [];
  let from = scene.zooms.home;
  for (const stop of coldZoomStops(scene.zooms)) {
    zoomIn.push(await record(cells, 300, (t) => zoomBetween(scene, from, stop, t)));
    apply(cells, zoomBetween(scene, from, stop, 1));
    const ms = await settle(cells);
    settles.push({ imageZoom: imageZoom(stop), ms, tilesLoaded: pending.tilesLoaded });
    from = stop;
  }
  phases.push({
    gesture: 'zoom-in',
    cold: true,
    intervals: zoomIn.flatMap((s) => s.intervals),
    draw: zoomIn.flatMap((s) => s.draw),
    overlay: zoomIn.flatMap((s) => s.overlay),
    tiles: zoomIn.flatMap((s) => s.tiles),
    cacheRedraws: zoomIn.flatMap((s) => s.cacheRedraws),
    draws: zoomIn.reduce((a, s) => a + s.draws, 0),
    tilesLoaded: zoomIn.reduce((a, s) => a + s.tilesLoaded, 0),
    uploadMs: zoomIn.reduce((a, s) => a + s.uploadMs, 0),
  });
  if (config.gestures.includes('pan-fast')) {
    const cold = await record(cells, config.durationMs, (t) => poseAt('pan-fast', scene, t));
    phases.push({ gesture: 'pan-fast', cold: true, ...cold });
  }

  // Warm: every tile on the path is already in OSD's cache.
  for (const gesture of config.gestures) {
    await fill(cells, gesture, scene);
    let warm = await record(cells, config.durationMs, (t) => poseAt(gesture, scene, t));
    // A tile that shows only between two stops can still be missing.
    for (let i = 0; i < MAX_WARM_RETRIES && warm.tilesLoaded > 0; i++) {
      await settle(cells);
      warm = await record(cells, config.durationMs, (t) => poseAt(gesture, scene, t));
    }
    phases.push({ gesture, cold: false, ...warm });
  }

  if (failure) throw new Error(failure);
  if (cells.some((cell) => (cell.image as unknown as TiledImageInternals).isTainted())) {
    throw new Error('tiles are cross-origin tainted, so WebGL would fall back to canvas');
  }
  // The same view for both drawers, for the driver's screenshot.
  apply(cells, poseAt('pan-fast', scene, 0));
  await settle(cells);

  const gl = first.drawer._gl;
  return {
    drawerRenderer: gl ? rendererOf(gl) : null,
    contextLost: cells.some((cell) => cell.drawer._gl?.isContextLost() ?? false),
    cellCss: [cellSize.x, cellSize.y],
    drawerCanvas: [first.drawer.canvas.width, first.drawer.canvas.height],
    image: [content.x, content.y],
    imageZooms: {
      home: imageZoom(scene.zooms.home),
      pan: imageZoom(scene.zooms.pan),
      deep: imageZoom(scene.zooms.deep),
      magnified: imageZoom(scene.zooms.magnified),
    },
    maxImageZoom: imageZoom(viewport.getMaxZoom()),
    visibility: document.visibilityState,
    settles,
    phases,
  };
}

/**
 * The WebGL renderer and the frame interval of a page that does almost nothing.
 * It repaints every frame, because without a visual change Chrome keeps to the
 * display's rate even when the frame-rate cap is lifted.
 */
async function probe(): Promise<object> {
  const gl = document.createElement('canvas').getContext('webgl');
  const renderer = gl ? rendererOf(gl) : null;
  gl?.getExtension('WEBGL_lose_context')?.loseContext();
  await frames(10);
  const intervals: number[] = [];
  let previous = await nextFrame();
  const start = previous;
  while (previous - start < 1000) {
    document.body.style.backgroundColor = `rgb(${intervals.length % 255}, 0, 0)`;
    const now = await nextFrame();
    intervals.push(now - previous);
    previous = now;
  }
  document.body.style.backgroundColor = '';
  intervals.sort((a, b) => a - b);
  return {
    renderer,
    idleFrameMs: intervals[Math.floor(intervals.length / 2)] ?? null,
    devicePixelRatio: window.devicePixelRatio,
    windowCss: [window.innerWidth, window.innerHeight],
    screenCss: [window.screen.width, window.screen.height],
    crossOriginIsolated: window.crossOriginIsolated,
    visibility: document.visibilityState,
  };
}

const api = { run, probe };

declare global {
  interface Window {
    __drawerBench?: typeof api;
  }
}

window.__drawerBench = api;
