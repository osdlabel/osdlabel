# `@osdlabel/bench-drawer`: canvas or WebGL?

Compares OpenSeadragon's canvas drawer with its stock WebGL drawer while panning
and zooming a real whole-slide image, in headed Google Chrome. It is meant to
decide whether WebGL is worth offering for ordinary 8-bit images.

It is private, separate from [`apps/bench`](../bench), and never runs in CI.
Only its unit tests do. Numbers from a machine without a hardware GPU mean
nothing, so the bench refuses to run on one, or with a software 2D canvas.

## Running it

Once, from the repository root:

```bash
pnpm install
pnpm exec turbo build --filter='@osdlabel/bench-drawer^...'
pnpm --filter @osdlabel/bench-drawer fetch-data
```

`fetch-data` downloads `normal_108.tif` (45056x35840, 312 MiB) from
[CAMELYON16](https://camelyon-dataset.s3.amazonaws.com/CAMELYON16/license.txt)
and cuts it into a Deep Zoom pyramid under `data/`, which git ignores. It stops
if the dataset's licence file no longer says CC0, or if the md5 does not match,
whether it just downloaded the file or found it in `data/`; a file it found is then
left alone. After a successful conversion the original is deleted unless you pass
`--keep`. A conversion you interrupt leaves a `data/<name>.part-…` folder to delete.
"Another image", below, covers other slides.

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

A run is 48 page loads: canvas and WebGL, 1, 4 and 9 cells, overlay on and off, 4
repetitions. The first runs, with 3 repetitions, took 13 to 27 minutes, longest at
`--dpr 2` on Intel, so expect about a third more; the console shows the time left.
`--cells 1,4`, `--overlay on` and `--gestures` make it shorter; `--help` lists every
option. Keep `--reps` even: an odd number prints a warning, because one drawer then
goes first more often.

Ctrl-C, or a browser crash, ends the run. What was recorded is still written, with
`INTERRUPTED` at the top of `summary.md`, and the command fails.

Plug the laptop in, close other programs, and keep the screen unlocked and the
bench window visible. A locked or blanked screen stops Chrome from painting; on
KDE, `kde-inhibit --power --screenSaver pnpm …` prevents that.

## Results

Each run writes to `results/<time>/`, which git ignores, or to `--out <dir>`,
relative to where you type the command:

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
overlay on, each viewer also has a `FabricOverlay` holding six annotations, or
as many as `--annotations` says. The
two drawers of a pair run back to back. Within each configuration, which goes first
alternates from one repetition to the next.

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
| Cache redraws   | How many annotations Fabric redrew into their own cache canvas, per frame, summed over the cells. 0 with object caching off.                           |
| Tiles per frame | The tiles in OSD's `tiled-image-drawn` event, summed over the cells.                                                                                   |
| Upload total    | Wraps the WebGL drawer's texture upload (`_tileReadyHandler`). The canvas drawer's uploads happen inside Chrome and cannot be seen, so it is always 0. |
| End of zoom     | From the last step of a zoom until every cell's `getFullyLoaded()` is true, to the nearest frame. First visit to each level, tiles served locally.     |

`draw()` does not include the GPU's work, for either drawer. A GPU-backed 2D
canvas only records its commands there and rasterizes later. The WebGL drawer
submits its commands, then copies its result onto a 2D canvas.

Before each timed gesture the page visits the whole path and waits for its tiles,
and repeats the timed pass up to twice if a tile still loaded during it. The
"Tiles loaded" column should therefore be 0. The cold tables time the first visit instead.

**The cold tables and "End of zoom" are not the same workload for both drawers.**
OSD starts at most one tile load per frame and viewer, so in the same time a slower
drawer starts fewer loads. It then draws and uploads fewer tiles during a cold pass,
which can flatter its frame times, and has more left to load when a zoom ends. Read
them as what a user would see, not as a like-for-like cost. The cached tables are
the like-for-like comparison.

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

| Option         | What it does                                                                                                                                                                       |
| -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `--gpu auto`   | Nothing. Chrome picks.                                                                                                                                                             |
| `--gpu nvidia` | Sets `__NV_PRIME_RENDER_OFFLOAD=1` and `__GLX_VENDOR_LIBRARY_NAME=nvidia`, and with a second GPU present passes `--render-node-override` with NVIDIA's render node.                |
| `--gpu intel`  | Sets `__GLX_VENDOR_LIBRARY_NAME=mesa` and points `__EGL_VENDOR_LIBRARY_FILENAMES` at Mesa, and with a second GPU present passes `--render-node-override` with Intel's render node. |
| `--uncapped`   | Passes `--disable-frame-rate-limit` and `--disable-gpu-vsync`.                                                                                                                     |

A laptop's BIOS may offer hybrid and discrete-only graphics. `--gpu intel` needs
hybrid: in discrete-only mode the system has no Intel GPU. `--gpu nvidia` works in
both, but the two are not the same test: with hybrid graphics, frames drawn on
the NVIDIA GPU still reach the laptop's own screen through the Intel one. Compare
NVIDIA runs only with runs in the same mode, and note the mode with the results.

Whatever was asked for, the bench checks what it got. It stops if the renderer
Chrome reports (`UNMASKED_RENDERER_WEBGL`) is not the GPU asked for, if WebGL or
the 2D canvas is not hardware accelerated, or if `--uncapped` left the frame rate
capped, meaning that an idle frame takes 2 ms or more. The
measured idle frame is in `summary.md` and `results.json`. If a preset does
not work, start Chrome's environment yourself with `--gpu auto` and
`--chrome-arg=<flag>`, or change the primary GPU in the system settings.

`--dpr 2` gives the page and both drawers a device pixel ratio of 2 through
Chrome's emulation. The canvases have the real 4K pixel count, but the display
does not, so the last step to the screen may cost less than on a real 4K panel.

## Adding a scenario

A run covers every combination of cell count, overlay and drawer, and plays every
gesture in each. There is no `--scenario` flag: the options below choose what runs.

**A cell count** needs no code: `--cells 2,16`. The grid is as square as it can
be. Chrome keeps 16 WebGL contexts per page, so from 17 cells the WebGL runs
fail, usually with "tiles still loading".

**More annotations** need no code: `--annotations 10,100,500,2000` replaces the
standard six with that many rectangles, 20-point polygons and points, a third
each, spread over the area `pan-fast` sweeps. `--annotations 0` leaves the overlay
empty, which is the cost of the overlay's canvas alone. `--object-caching on,off`
forces Fabric's per-object cache on or off and adds a table comparing the two;
the default, `library`, is what osdlabel itself sets. `--drawers canvas` leaves the
WebGL half out. `--polygon-points 20,500,2000` also sweeps the number of points
in each polygon, keeping its place and size: uncached, a detailed outline costs
more to draw, so this finds where caching starts to win. A repeated value in either
list is refused. Runs with these options gain the "sync p95" and "Cache redraws"
columns; other runs keep the usual tables.

```bash
pnpm --filter @osdlabel/bench-drawer bench --uncapped --drawers canvas \
  --cells 1 --annotations 0,10,100,500,2000 --object-caching on,off
```

```bash
pnpm --filter @osdlabel/bench-drawer bench --uncapped --drawers canvas --overlay on \
  --cells 1 --annotations 300 --polygon-points 20,500,2000 --object-caching on,off
```

**Another image** needs no code either:

- `fetch-data --from <file>` converts a slide you have. Any tiled TIFF or SVS
  works unless it is JPEG 2000. Then pass `--dzi data/<name>/<name>.dzi`, with the
  path relative to where you type the command.
- `fetch-data --slide Generic-TIFF/CMU-1.tiff` takes a file from the
  [OpenSlide test data](https://openslide.cs.cmu.edu/download/openslide-testdata/).
  If it prints `LICENCE NOT CONFIRMED`, check that page yourself.
- `--dzi <path or url>` opens any existing Deep Zoom image.
- `--center <x>,<y>` moves the gestures. Check that they pass over detail: blank
  background makes small, cheap tiles.

To change the default, edit `DEFAULT_SLIDE` in `scripts/lib/slide.mjs`. Results
from different images are not comparable.

**A gesture** takes four edits:

1. `src/trajectory.ts`: add its name to `GESTURES` and its path to `poseAt`, as a
   function of progress from 0 to 1. The type check fails until `poseAt` covers it.
2. `src/trajectory.ts`: check that `fillStops` visits every tile the path shows.
   The default suits a pan loop. Too few stops show up as "Tiles loaded" above 0.
3. `scripts/run.mjs`: add the name to its own `GESTURES`. A test fails if the two
   lists differ.
4. This file: add it to the table under "What is measured".

Then try it alone: `bench --gestures <name> --cells 1 --reps 1`.

## Smoke test without a GPU

`--allow-software` skips the hardware checks for WebGL and the 2D canvas, and
`summary.md` then starts with a warning that names what ran in software.

```bash
xvfb-run -a pnpm --filter @osdlabel/bench-drawer bench --allow-software \
  --dzi apps/dev/sample-data/tiled.dzi --cells 1 --reps 1 --duration 300
```
