import OpenSeadragon from 'openseadragon';
import { describe, it, expect, vi } from 'vitest';
import { canHaveSeams, keepSingleTileSize } from '../../src/single-tile-size.js';
import type { TiledImageLike } from '../../src/single-tile-size.js';

/** An image whose level `i` has `grid[i]` tiles across and down. */
const image = (
  grid: readonly (readonly [number, number])[],
  wrap: Pick<TiledImageLike, 'wrapHorizontal' | 'wrapVertical'> = {},
): TiledImageLike => ({
  source: {
    minLevel: 0,
    maxLevel: grid.length - 1,
    getNumTiles: (level) => ({ x: grid[level]![0], y: grid[level]![1] }),
  },
  ...wrap,
});

/** A real OSD tile source of one size and tile size. */
const osdImage = (width: number, height: number, tileSize: number): TiledImageLike => ({
  // `@types/openseadragon` leaves out `minLevel` and `maxLevel`.
  source: new OpenSeadragon.TileSource({
    width,
    height,
    tileSize,
    tileOverlap: 0,
  }) as unknown as TiledImageLike['source'],
});

describe('canHaveSeams', () => {
  it.each<[string, TiledImageLike, boolean]>([
    ['one tile at every level', image([[1, 1], [1, 1], [1, 1]]), false], // prettier-ignore
    ['two tiles across at full size only', image([[1, 1], [2, 1]]), true], // prettier-ignore
    ['two tiles down at full size only', image([[1, 1], [1, 2]]), true], // prettier-ignore
    ['one tile, repeated across', image([[1, 1]], { wrapHorizontal: true }), true],
    ['one tile, repeated down', image([[1, 1]], { wrapVertical: true }), true],
    ['a tiled source that fits in one tile', osdImage(200, 100, 256), false],
    ['a tiled source one pixel wider than a tile', osdImage(257, 100, 256), true],
  ])('%s: %s', (_name, tiledImage, expected) => {
    expect(canHaveSeams(tiledImage)).toBe(expected);
  });
});

describe('keepSingleTileSize', () => {
  const setup = (osdAnswer: boolean) => {
    const osd = vi.fn(() => osdAnswer);
    const drawer: { minimumOverlapRequired: (image: TiledImageLike) => boolean } = {
      minimumOverlapRequired: osd,
    };
    keepSingleTileSize({ drawer } as unknown as OpenSeadragon.Viewer);
    return { ask: (tiledImage: TiledImageLike) => drawer.minimumOverlapRequired(tiledImage), osd };
  };

  it('refuses the stretch for a single tile', () => {
    expect(setup(true).ask(image([[1, 1]]))).toBe(false);
  });

  it.each([true, false])('leaves several tiles to the drawer, which says %s', (answer) => {
    const { ask, osd } = setup(answer);
    const tiled = image([[1, 1], [2, 2]]); // prettier-ignore
    expect(ask(tiled)).toBe(answer);
    expect(osd).toHaveBeenCalledWith(tiled);
  });

  it('reads the tile grid once per image, though asked for every tile drawn', () => {
    const { ask } = setup(true);
    const single = image([[1, 1]]);
    const getNumTiles = vi.spyOn(single.source, 'getNumTiles');
    ask(single);
    ask(single);
    expect(getNumTiles).toHaveBeenCalledTimes(1);
    // A second image in the same viewer gets its own answer.
    expect(ask(image([[2, 1]]))).toBe(true);
  });

  it('overrides a drawer once, however often it is called', () => {
    const osd = vi.fn(() => true);
    const drawer = { minimumOverlapRequired: osd as (image: TiledImageLike) => boolean };
    const viewer = { drawer } as unknown as OpenSeadragon.Viewer;
    keepSingleTileSize(viewer);
    const once = drawer.minimumOverlapRequired;
    keepSingleTileSize(viewer);
    expect(drawer.minimumOverlapRequired).toBe(once);
  });

  it.each([
    ['a drawer without the method', {}],
    ['no drawer', null],
  ])('leaves %s alone', (_name, drawer) => {
    const viewer = { drawer } as unknown as OpenSeadragon.Viewer;
    expect(() => keepSingleTileSize(viewer)).not.toThrow();
    expect(viewer.drawer).toEqual(drawer);
  });

  it('overrides a method the canvas drawer has, and that asks for the stretch', () => {
    const { minimumOverlapRequired } = OpenSeadragon.CanvasDrawer.prototype as unknown as {
      minimumOverlapRequired: (image: TiledImageLike) => boolean;
    };
    expect(minimumOverlapRequired(image([[1, 1]]))).toBe(true);
  });
});
