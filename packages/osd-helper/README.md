# @osdlabel/osd-helper

OpenSeaDragon utility functions for
[osdlabel](https://github.com/osdlabel/osdlabel), a web-based image annotation
library for gigapixel/DZI images.

Depends on `@osdlabel/annotation` and `@osdlabel/viewer-api`, with `openseadragon`
as a peer dependency.

## Installation

```bash
npm install @osdlabel/osd-helper openseadragon
```

## What's inside

- `openImage(viewer, source)` — opens an `ImageSource` in an OpenSeaDragon viewer,
  automatically detecting plain image URLs (by extension) versus DZI / tiled
  sources.
- `DEFAULT_VIEWER_OPTIONS` — the OpenSeaDragon options osdlabel's viewer cells use:
  the canvas drawer, zoom limits relative to the fitted image, and no zoom on a
  plain click.
- `prepareViewer(viewer)` — corrects what OpenSeaDragon's canvas drawer gets wrong
  under annotations: plain images drawn up to a pixel too large, and tiled images
  that lose their sides when rotated after a resize. Call it once on a viewer you
  create yourself, and again after `viewer.requestDrawer()`.
- `isSameTileSource(a, b)` — compares two tile sources by value.

## Usage

```ts
import OpenSeadragon from 'openseadragon';
import { DEFAULT_VIEWER_OPTIONS, openImage, prepareViewer } from '@osdlabel/osd-helper';
import { createImageId } from '@osdlabel/viewer-api';

const viewer = OpenSeadragon({ ...DEFAULT_VIEWER_OPTIONS, element });
prepareViewer(viewer);

// Simple image URLs (.jpg, .png, .webp, ...) open with { type: 'image' };
// everything else is passed through to viewer.open() as a tile source.
openImage(viewer, {
  id: createImageId('slide-1'),
  tileSource: 'https://example.com/slides/slide-1.dzi',
  label: 'Slide 1',
});
```

## License

BSD-3-Clause. Part of the [osdlabel](https://github.com/osdlabel/osdlabel) monorepo.
