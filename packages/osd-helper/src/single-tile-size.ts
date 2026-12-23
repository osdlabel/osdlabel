import type OpenSeadragon from 'openseadragon';

/** What the decision needs to know of an OpenSeadragon `TiledImage`. */
export interface TiledImageLike {
  readonly source: {
    readonly minLevel: number;
    readonly maxLevel: number;
    getNumTiles(level: number): { readonly x: number; readonly y: number };
  };
  readonly wrapHorizontal?: boolean;
  readonly wrapVertical?: boolean;
}

/** The drawer method OSD asks before stretching a tile; private, so it may be missing. */
interface OverlapDrawer {
  minimumOverlapRequired?(tiledImage: TiledImageLike): boolean;
}

/** Drawers already overridden, so a second call does not wrap the first. */
const overridden = new WeakSet<OverlapDrawer>();

/**
 * Whether some tile of the image has another beside it, so that a seam could
 * show between them: a level more than one tile wide or tall, or an image that
 * repeats. Read from the tile grid, not the source's type, so a one-tile DZI or
 * IIIF image counts as seamless like a plain image does.
 */
export function canHaveSeams(image: TiledImageLike): boolean {
  if (image.wrapHorizontal || image.wrapVertical) return true;
  const { source } = image;
  for (let level = source.minLevel; level <= source.maxLevel; level++) {
    const tiles = source.getNumTiles(level);
    if (tiles.x > 1 || tiles.y > 1) return true;
  }
  return false;
}

/**
 * Stop the viewer's drawer stretching an image that is a single tile.
 *
 * OSD's canvas drawer draws every tile of a source without tile overlap 1 CSS
 * px too wide and too tall, to hide the seams between tiles. A plain image has
 * no seams, so there it only moves the image off its annotations, by up to
 * that pixel at the far edges. Sources with several tiles keep OSD's
 * behaviour, which hides real seams.
 *
 * It overrides the drawer's `minimumOverlapRequired`, which OSD marks private:
 * 5.0.1 and 6.1.1 have it with the same meaning. A drawer without it is left
 * alone, and `canvas-drawer.spec.ts` fails if the stretch comes back.
 *
 * @internal
 */
export function keepSingleTileSize(viewer: OpenSeadragon.Viewer): void {
  const drawer = viewer.drawer as unknown as OverlapDrawer | null | undefined;
  if (!drawer || typeof drawer.minimumOverlapRequired !== 'function') return;
  if (overridden.has(drawer)) return;
  overridden.add(drawer);
  const osdDecision = drawer.minimumOverlapRequired.bind(drawer);
  // OSD asks for every tile on every frame, and an open source's grid is fixed.
  const seams = new WeakMap<TiledImageLike, boolean>();
  drawer.minimumOverlapRequired = (image) => {
    let seamsPossible = seams.get(image);
    if (seamsPossible === undefined) {
      seamsPossible = canHaveSeams(image);
      seams.set(image, seamsPossible);
    }
    return seamsPossible && osdDecision(image);
  };
}
