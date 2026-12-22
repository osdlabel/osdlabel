# `@osdlabel/bench-drawer`: canvas or WebGL?

Compares OpenSeadragon's canvas drawer with its stock WebGL drawer while panning
and zooming a real whole-slide image, in headed Google Chrome. It is meant to
decide whether WebGL is worth offering for ordinary 8-bit images.

It is private, separate from [`apps/bench`](../bench), and never runs in CI.
Only its unit tests do. Numbers from a machine without a hardware GPU mean
nothing, so the bench refuses to run on one.

## Running it

Once, from the repository root:

```bash
pnpm install
pnpm exec turbo build --filter='@osdlabel/bench-drawer^...'
pnpm --filter @osdlabel/bench-drawer fetch-data
```

`fetch-data` downloads the CMU-1 slide (46000x32914) from the
[OpenSlide test data](https://openslide.cs.cmu.edu/download/openslide-testdata/)
and cuts it into a Deep Zoom pyramid under `data/`, which git ignores. It prints
the licence from the test data's own index and stops if that is not CC0. If it
prints `LICENCE NOT CONFIRMED`, check the page above yourself. To use a slide you
already have, run `fetch-data --from <file>`: any tiled TIFF or SVS works unless
it is JPEG 2000. To use an existing pyramid, pass `--dzi <path or url>` below.

Check that each GPU can be selected. This takes a few seconds and prints the
renderer Chrome reports:

```bash
pnpm --filter @osdlabel/bench-drawer bench --probe --gpu nvidia
pnpm --filter @osdlabel/bench-drawer bench --probe --gpu intel
```

Then the runs, one at a time:

```bash
# NVIDIA, capped by the display: does either drawer drop frames?
pnpm --filter @osdlabel/bench-drawer bench --gpu nvidia

# NVIDIA, uncapped: which drawer has more headroom?
pnpm --filter @osdlabel/bench-drawer bench --gpu nvidia --uncapped

# Intel
pnpm --filter @osdlabel/bench-drawer bench --gpu intel
pnpm --filter @osdlabel/bench-drawer bench --gpu intel --uncapped

# As many pixels as a 4K panel
pnpm --filter @osdlabel/bench-drawer bench --gpu intel --uncapped --dpr 2 --window 1920x1080
```

A run is 36 page loads: canvas and WebGL, 1, 4 and 9 cells, overlay on and off, 3
repetitions. Expect 15 to 20 minutes; the console shows the time left. `--cells 1,4`, `--overlay on` and `--gestures` make it
shorter; `--help` lists every option.

Plug the laptop in, close other programs, and keep the screen unlocked and the
bench window visible. A locked or blanked screen stops Chrome from painting; on
KDE, `kde-inhibit --power --screenSaver pnpm …` prevents that.

## Results

Each run writes to `results/<time>/`, which git ignores:

- `summary.md`: the tables, also printed at the end.
- `results.json`: the same numbers per repetition, with the browser version, its
  flags, the GPU, and the image zooms used.
- `raw.json`: every frame's interval, `draw()` time, overlay time and tile count.
- One screenshot per configuration. The canvas and WebGL ones should look alike.

**Decide on the frame times of an uncapped run.** Capped, two drawers that both
keep up look the same. `draw()` alone misleads, for the reason given below.

## What is measured

Every page load runs one configuration in a fresh browser context: OSD viewers
with osdlabel's `DEFAULT_VIEWER_OPTIONS`, opened with `openImage`. With the
overlay on, each viewer also has a `FabricOverlay` holding six annotations. The
two drawers of a pair run back to back, and which goes first alternates.

All cells move together, so a 9-cell run is the worst case. In osdlabel only the
cell being used moves.

| Gesture         | Movement                                                         |
| --------------- | ---------------------------------------------------------------- |
| `pan-fast`      | A loop 1.5 cells wide, halfway between fitted and deep           |
| `pan-slow`      | The first eighth of that loop in the same time                   |
| `zoom`          | From the fitted image to deep and back                           |
| `pan-deep`      | The fast loop at 1:1, or at the deepest zoom osdlabel allows     |
| `pan-magnified` | The fast loop at 2:1, where the canvas drawer smooths tile edges |

Positions are a function of elapsed time, so both drawers cover the same path in
the same time, however many frames they manage.

| Number          | What it is                                                                                                                                             |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Frame time      | The difference between consecutive `requestAnimationFrame` timestamps. `>16.7` and `>33` allow 1 ms of jitter.                                         |
| `draw()`        | Wraps `viewer.drawer.draw()`, summed over the cells of a frame. Main-thread time only.                                                                 |
| Overlay sync    | Wraps `FabricOverlay.sync()`, summed over the cells.                                                                                                   |
| Tiles per frame | The tiles in OSD's `tiled-image-drawn` event, summed over the cells.                                                                                   |
| Upload total    | Wraps the WebGL drawer's texture upload (`_tileReadyHandler`). The canvas drawer's uploads happen inside Chrome and cannot be seen, so it is always 0. |
| End of zoom     | From the last step of a zoom until every cell's `getFullyLoaded()` is true, to the nearest frame. First visit to each level, tiles served locally.     |

`draw()` does not include the GPU's work, for either drawer. A GPU-backed 2D
canvas only records its commands there and rasterizes later. The WebGL drawer
submits its commands, then copies its result onto a 2D canvas.

Before each timed gesture the page visits the whole path and waits for its tiles,
and repeats the timed pass up to twice if a tile still loaded during it. The
"Tiles loaded" column should therefore be 0. The cold tables time the first visit instead.

## Differences from osdlabel's defaults

- `maxImageCacheCount` is 2000, not OSD's 200, which a large window at device
  pixel ratio 2 exceeds within one gesture. `--tile-cache 200` restores it, and
  the tiles then reload during the pan.
- `pan-magnified` goes past `maxZoomLevel: 40`, so on a slide this wide users
  cannot reach it, and in small cells they cannot reach 1:1 either. It stands for
  smaller images, where they can.
- Each cell adds its own query to the tile URLs, so the browser cannot share tiles
  between cells. That makes a grid behave like different slides.

## GPU selection and flags

| Option         | What it does                                                                                                                                             |
| -------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `--gpu auto`   | Nothing. Chrome picks.                                                                                                                                   |
| `--gpu nvidia` | Sets `__NV_PRIME_RENDER_OFFLOAD=1` and `__GLX_VENDOR_LIBRARY_NAME=nvidia`.                                                                               |
| `--gpu intel`  | Sets `__GLX_VENDOR_LIBRARY_NAME=mesa` and points `__EGL_VENDOR_LIBRARY_FILENAMES` at Mesa, and passes `--render-node-override` with Intel's render node. |
| `--uncapped`   | Passes `--disable-frame-rate-limit` and `--disable-gpu-vsync`.                                                                                           |

Whatever was asked for, the bench checks what it got. It stops if the renderer
Chrome reports (`UNMASKED_RENDERER_WEBGL`) is not the GPU asked for, if there is
no hardware GPU, or if `--uncapped` left the frame rate capped. If a preset does
not work, start Chrome's environment yourself with `--gpu auto` and
`--chrome-arg=<flag>`, or change the primary GPU in the system settings.

`--dpr 2` gives the page and both drawers a device pixel ratio of 2 through
Chrome's emulation. The canvases have the real 4K pixel count, but the display
does not, so the last step to the screen may cost less than on a real 4K panel.

## Smoke test without a GPU

```bash
xvfb-run -a pnpm --filter @osdlabel/bench-drawer bench --allow-software \
  --dzi apps/dev/sample-data/tiled.dzi --cells 1 --reps 1 --duration 300
```
