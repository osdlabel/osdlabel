---
'@osdlabel/osd-helper': minor
---

Every viewer now draws its image with OpenSeadragon's canvas drawer instead of its WebGL drawer. There is nothing to change in your code.

- **Large grids no longer lose cells.** The WebGL drawer keeps a WebGL context open for each viewer, and a browser allows only so many on a page (16 in Chrome), so in a 4x4 grid a further context blanked a cell for good. osdlabel's viewers now use none, which also leaves them all to the rest of your page.
- **Faster on integrated graphics.** On a whole-slide image the WebGL drawer took about 40% longer per frame than canvas on Intel integrated graphics. On a discrete NVIDIA GPU it was 5-12% faster, so panning may be slightly slower there.
- **Plain images and other sources whose tiles do not overlap** (most IIIF servers) are drawn with each tile one CSS pixel larger, which is how the canvas drawer hides seams. The far edge of a tile can be up to one screen pixel from an annotation placed on it. The annotation data is unaffected, and so is a DZI with overlapping tiles.

The setting is `drawer: 'canvas'` in `DEFAULT_VIEWER_OPTIONS` (`@osdlabel/osd-helper`). If you create your own viewer from those options, a `drawer` you put after them still wins. Setting `OpenSeadragon.DEFAULT_SETTINGS.drawer` no longer has an effect on osdlabel's viewers.
