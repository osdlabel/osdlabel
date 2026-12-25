import {
  createAnnotationContextId,
  createAnnotationFromGeometry,
  createAnnotationId,
  createImageId,
  createMaskAnnotation,
  type AnnotationContext,
  type AnnotationId,
  type AnnotationStyle,
  type FabricOverlay,
  type FabricRawAnnotationData,
  type ImageId,
  type ImageSource,
  type OsdAnnotation,
  type ToolType,
  type VectorGeometry,
} from 'osdlabel';

/**
 * The framework-neutral half of the `viewer-cell.html` harness, shared by the
 * SolidJS page here and the React page in `apps/dev-react`, so both mount the
 * same cell over the same fixtures and one spec (`viewer-cell-rebuild.spec.ts`)
 * runs against each (#152). Imports only from `osdlabel`.
 */

/** What `window.__viewerCell` exposes to specs, identically in both apps. */
export interface ViewerCellHarness {
  /**
   * Replaces the image's annotations with `count` rectangles, plus `broken`
   * and `malformed` annotations that cannot be rendered. Each call is its own
   * committed state change, so two calls in one task start two rebuilds.
   */
  readonly load: (count: number, broken?: number, malformed?: number) => void;
  /**
   * Replaces the image's annotations with every shape type the library draws,
   * each in every {@link SHAPE_STYLES} style; returns how many there are.
   */
  readonly loadShapes: () => number;
  /** Ids `onAnnotationRenderError` has received (empty with `?errors=default`). */
  readonly renderErrors: readonly string[];
  /** The mounted cell's overlay, once OSD has opened the image. */
  overlay: FabricOverlay | undefined;
  /** Unmounts the cell, which destroys its viewer and overlay. */
  readonly unmount: () => void;
}

export const HARNESS_IMAGE_ID = createImageId('landscape');
export const HARNESS_CONTEXT_ID = createAnnotationContextId('rebuild-context');

export const HARNESS_IMAGE: ImageSource = {
  id: HARNESS_IMAGE_ID,
  tileSource: './sample-data/landscape.png',
  label: 'Landscape',
};

export const HARNESS_CONTEXTS: readonly AnnotationContext[] = [
  { id: HARNESS_CONTEXT_ID, label: 'Rebuild', tools: [{ type: 'rectangle' }] },
];

/**
 * Whether the page mounts the provider with an `onAnnotationRenderError` that
 * records into `renderErrors`. `?errors=default` leaves it out, so a spec can
 * check the default `console.warn` instead.
 */
export const reportsRenderErrorsToHarness = (): boolean =>
  new URLSearchParams(window.location.search).get('errors') !== 'default';

const rectangle = (id: AnnotationId, i: number): OsdAnnotation =>
  createAnnotationFromGeometry(
    { type: 'rectangle', origin: { x: 40 + i * 60, y: 40 }, width: 40, height: 40, rotation: 0 },
    { id, imageId: HARNESS_IMAGE_ID, contextId: HARNESS_CONTEXT_ID, toolType: 'rectangle' },
  );

/**
 * `count` rectangles on the image, then two kinds of annotation that cannot
 * be rendered: `broken` ones whose stored Fabric data names a class Fabric
 * does not have, and `malformed` polygons whose `points` are missing, which
 * Fabric's own loader drops silently unless told otherwise. Ids are stable
 * (`rect-<i>`, `broken-<i>`, `malformed-<i>`), so a reload replaces them.
 */
/**
 * The Fabric envelope `createAnnotationFromGeometry` always produces. The
 * raw-data type is a union with mask payloads, so it has to be narrowed before
 * the harness can corrupt a Fabric-specific field.
 */
function fabricRaw(annotation: OsdAnnotation): FabricRawAnnotationData {
  if (annotation.rawAnnotationData.format !== 'fabric') {
    throw new Error(`harness expected a Fabric envelope on ${annotation.id}`);
  }
  return annotation.rawAnnotationData;
}

export function harnessAnnotations(
  count: number,
  broken: number,
  malformed: number,
): Record<ImageId, Record<AnnotationId, OsdAnnotation>> {
  const forImage: Record<AnnotationId, OsdAnnotation> = {};
  for (let i = 0; i < count; i++) {
    const id = createAnnotationId(`rect-${i}`);
    forImage[id] = rectangle(id, i);
  }
  for (let i = 0; i < broken; i++) {
    const id = createAnnotationId(`broken-${i}`);
    const valid = rectangle(id, count + i);
    const raw = fabricRaw(valid);
    forImage[id] = {
      ...valid,
      rawAnnotationData: { ...raw, data: { ...raw.data, type: 'NotAFabricClass' } },
    };
  }
  for (let i = 0; i < malformed; i++) {
    const id = createAnnotationId(`malformed-${i}`);
    const valid = createAnnotationFromGeometry(
      {
        type: 'polygon',
        points: [
          { x: 300, y: 300 + i * 60 },
          { x: 340, y: 300 + i * 60 },
          { x: 320, y: 340 + i * 60 },
        ],
      },
      { id, imageId: HARNESS_IMAGE_ID, contextId: HARNESS_CONTEXT_ID, toolType: 'polyline' },
    );
    const raw = fabricRaw(valid);
    forImage[id] = {
      ...valid,
      rawAnnotationData: { ...raw, data: { ...raw.data, points: null } },
    };
  }
  return { [HARNESS_IMAGE_ID]: forImage };
}

/** How the shapes of {@link harnessShapes} are painted. */
const SHAPE_STYLES: Readonly<Record<string, Partial<AnnotationStyle>>> = {
  plain: {},
  thick: { strokeWidth: 14 },
  dashed: { strokeWidth: 8, strokeDashArray: [12, 7] },
  translucent: { strokeWidth: 10, opacity: 0.5, fillOpacity: 0.4 },
};

/** One of each shape, inside a box 80 image pixels across with its corner at `at`. */
function shapeGeometries(at: {
  readonly x: number;
  readonly y: number;
}): readonly (readonly [string, ToolType, VectorGeometry])[] {
  const p = (x: number, y: number) => ({ x: at.x + x, y: at.y + y });
  const zigzag = [p(5, 70), p(20, 8), p(35, 72), p(50, 8), p(65, 70), p(75, 12)];
  const star = Array.from({ length: 10 }, (_, i) => {
    const radius = i % 2 === 0 ? 38 : 12;
    const angle = (i / 10) * 2 * Math.PI + 0.2;
    return p(40 + radius * Math.cos(angle), 40 + radius * Math.sin(angle));
  });
  const curve = Array.from({ length: 24 }, (_, i) => p(4 + 3 * i, 40 + 30 * Math.sin(i / 3)));
  const rectangle = { type: 'rectangle', origin: p(10, 20), width: 60, height: 40 } as const;
  return [
    ['rectangle', 'rectangle', { ...rectangle, rotation: 0 }],
    ['rotated', 'rectangle', { ...rectangle, rotation: 33 }],
    ['circle', 'circle', { type: 'circle', center: p(40, 40), radius: 32 }],
    ['line', 'line', { type: 'line', start: p(5, 60), end: p(75, 20) }],
    ['point', 'point', { type: 'point', position: p(40, 40) }],
    ['zigzag', 'polyline', { type: 'polyline', points: zigzag }],
    ['star', 'polyline', { type: 'polygon', points: star }],
    // A tip of about 9 degrees either way up, inside the mitre limit only as a
    // bevel, and one of about 30, where the mitre is at its longest.
    ['needle', 'polyline', { type: 'polygon', points: [p(5, 34), p(75, 40), p(5, 46)] }],
    ['spike', 'polyline', { type: 'polygon', points: [p(5, 22), p(72, 40), p(5, 58)] }],
    ['freehand', 'freeHandPath', { type: 'polyline', points: curve }],
  ];
}

/**
 * Every shape type in every style on a grid over the image, a rectangle saved
 * stretched and skewed, and a mask at full and at a quarter resolution.
 */
export function harnessShapes(): Record<ImageId, Record<AnnotationId, OsdAnnotation>> {
  const forImage: Record<AnnotationId, OsdAnnotation> = {};
  const scope = { imageId: HARNESS_IMAGE_ID, contextId: HARNESS_CONTEXT_ID };
  const base: AnnotationStyle = {
    strokeColor: '#d02020',
    strokeWidth: 2,
    fillColor: '#2060d0',
    fillOpacity: 0.3,
    opacity: 1,
  };
  Object.entries(SHAPE_STYLES).forEach(([styleName, style], row) => {
    for (let column = 0; column < shapeGeometries({ x: 0, y: 0 }).length; column++) {
      const at = { x: 40 + column * 120, y: 40 + row * 150 };
      const [name, toolType, geometry] = shapeGeometries(at)[column]!;
      const id = createAnnotationId(`${name}-${styleName}`);
      forImage[id] = createAnnotationFromGeometry(geometry, {
        ...scope,
        id,
        toolType,
        style: { ...base, ...style },
      });
    }
  });

  const skewedId = createAnnotationId('skewed-thick');
  const straight = createAnnotationFromGeometry(
    { type: 'rectangle', origin: { x: 100, y: 680 }, width: 30, height: 20, rotation: 0 },
    { ...scope, id: skewedId, toolType: 'rectangle', style: { ...base, strokeWidth: 14 } },
  );
  const raw = fabricRaw(straight);
  forImage[skewedId] = {
    ...straight,
    rawAnnotationData: { ...raw, data: { ...raw.data, scaleX: 2, angle: 20, skewX: 40 } },
  };

  [1, 4].forEach((downsample, i) => {
    const id = createAnnotationId(`mask-${downsample}`);
    const side = 80 / downsample;
    // A disc that touches all four sides of its box.
    const data = Uint8Array.from({ length: side * side }, (_, cell) => {
      const x = (cell % side) + 0.5 - side / 2;
      const y = Math.floor(cell / side) + 0.5 - side / 2;
      return Math.hypot(x, y) <= side / 2 ? 1 : 0;
    });
    forImage[id] = createMaskAnnotation(
      {
        cells: { x: (300 + i * 160) / downsample, y: 660 / downsample, width: side, height: side },
        imageWidth: 1280,
        imageHeight: 800,
        downsample,
        data,
      },
      { ...scope, id },
    );
  });
  return { [HARNESS_IMAGE_ID]: forImage };
}

/** Publishes the harness for specs. */
export function exposeHarness(harness: ViewerCellHarness): void {
  (window as unknown as { __viewerCell: ViewerCellHarness }).__viewerCell = harness;
}
