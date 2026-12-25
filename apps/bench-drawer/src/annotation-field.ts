import type { Scene } from './trajectory.js';

interface XY {
  readonly x: number;
  readonly y: number;
}

/** One annotation of the field, in image pixels. */
export type FieldShape =
  | {
      readonly kind: 'rectangle';
      readonly at: { readonly left: number; readonly top: number };
      readonly size: number;
    }
  | { readonly kind: 'polygon'; readonly points: readonly XY[] }
  | { readonly kind: 'point'; readonly at: { readonly left: number; readonly top: number } };

export const POLYGON_POINTS = 20;
/** The field's size, in cells at the pan zoom: what the fast pan sweeps over. */
const FIELD_WIDTH = 2.5;
const FIELD_HEIGHT = 1.8;

/** A small seeded generator (mulberry32), so every page load gets the same field. */
function random(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
}

/**
 * `count` shapes in equal parts rectangles, polygons and points,
 * spread evenly over the area the fast pan sweeps. Rectangles and polygons are
 * 2% to 6% of the cell's width across at the pan zoom, whatever the count.
 *
 * `polygonPoints` only resamples the polygons' outlines, as tracing them more
 * finely would: the shapes stay where and as large as they were.
 */
export function fieldLayout(
  count: number,
  scene: Scene,
  imageWidth: number,
  polygonPoints = POLYGON_POINTS,
): readonly FieldShape[] {
  const next = random(1);
  const cell = imageWidth / scene.zooms.pan;
  return Array.from({ length: count }, (_, i): FieldShape => {
    const left = scene.centerX * imageWidth + (next() - 0.5) * FIELD_WIDTH * cell;
    const top =
      scene.centerY * imageWidth + (next() - 0.5) * FIELD_HEIGHT * cell * scene.cellAspect;
    const size = (0.02 + 0.04 * next()) * cell;
    if (i % 3 === 0) return { kind: 'rectangle', at: { left, top }, size };
    if (i % 3 === 2) return { kind: 'point', at: { left, top } };
    const radii = Array.from({ length: POLYGON_POINTS }, () => (size / 2) * (0.7 + 0.3 * next()));
    const points = Array.from({ length: polygonPoints }, (_, k) => {
      const angle = (k / polygonPoints) * 2 * Math.PI;
      const along = (k / polygonPoints) * POLYGON_POINTS;
      const from = Math.floor(along);
      const a = radii[from]!;
      const b = radii[(from + 1) % POLYGON_POINTS]!;
      const radius = a + (b - a) * (along - from);
      return { x: left + radius * Math.cos(angle), y: top + radius * Math.sin(angle) };
    });
    return { kind: 'polygon', points };
  });
}
