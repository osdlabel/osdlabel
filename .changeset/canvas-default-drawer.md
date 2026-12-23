---
'@osdlabel/osd-helper': minor
'@osdlabel/solid': minor
'@osdlabel/react': minor
---

Every viewer now draws its image with OpenSeadragon's canvas drawer instead of its WebGL drawer. There is nothing to change in your code.

- **Large grids no longer lose cells.** The WebGL drawer keeps a WebGL context open for each viewer, and a browser allows only so many on a page (16 in Chrome), so in a 4x4 grid a further context blanked a cell for good. osdlabel's viewers now use none, which also leaves them all to the rest of your page.
- **Faster on integrated graphics.** On a whole-slide image the WebGL drawer took about 40% longer per frame than canvas on Intel integrated graphics. On a discrete NVIDIA GPU it was 5-12% faster, so panning may be slightly slower there.
- **Annotations line up with plain images as before.** OpenSeadragon's canvas drawer stretches a tile by one CSS pixel to hide seams, which would move the far edges of a plain image off its annotations. osdlabel turns that off for an image that is a single tile at every level.
- **Rotation and flips look as before.** OpenSeadragon's canvas drawer can leave up to half of a tiled image blank when the view is rotated again after the cell was resized, for example by a window resize or a grid change. osdlabel corrects that.
- **Tiled sources whose tiles do not overlap** (most IIIF servers) keep the stretch, because their seams are real. The far edge of each tile is drawn up to one screen pixel from an annotation placed on it, at any zoom. The error starts again at zero with each tile, stored annotations are unaffected, and so are DZIs with overlapping tiles.
- **If you support iPads, check a tiled image on one:** zoom in past full size, rotate and pan. OpenSeadragon then draws through a second, larger canvas. It leaves that out on iOS because it can crash the browser there, but it does not recognize an iPad whose Safari identifies itself as a Mac, which is the normal setting. This has not been tried on a device.

The setting is `drawer: 'canvas'` in `DEFAULT_VIEWER_OPTIONS` (`@osdlabel/osd-helper`). If you create your own viewer from those options, a `drawer` you put after them still wins; call the new `prepareViewer(viewer)` once after creating it, and again after `viewer.requestDrawer()`, to get both corrections above. Setting `OpenSeadragon.DEFAULT_SETTINGS.drawer` no longer has an effect on osdlabel's viewers.
