# Pointer recordings

Every `*.json` file here is replayed by `pointer-recordings.spec.ts`, against
both dev apps. A replay must produce the annotations the take produced when it
was recorded and end in the same view (centre and zoom), so a recording of
real iPad input turns how the library handled that input into a regression
test. The format is `apps/dev/src/pointer-recording-schema.ts`, and the
replayer (`../../helpers/pointer-replay.ts`) says what a replay can and cannot
reproduce, and the tolerances.

`synthetic-*` files were made in headless Chromium by the spec itself
(`RECORD_POINTER_FIXTURES=1`). Takes from a real iPad are named after the take
below, without the prefix.

## Recording on an iPad

1. On the Mac, serve the Solid dev app on the network:
   `pnpm build && pnpm --filter @osdlabel/dev dev --host`.
2. On the iPad (same Wi-Fi), open **`http://<mac-ip>:5173/?record`** in Safari.
   `<mac-ip>` is the address Vite prints under "Network". The React app
   (`--filter @osdlabel/dev-react`, port 5174) records the same way.
3. The recorder panel sits over the bottom of the filmstrip, on the left. Set
   the app up for the take first (image, context, tool, zoom): nothing before
   **Start** is recorded, and the replay restores that state. Keep the grid
   at 1 x 1.
4. Pick the take's name in the panel's list, tap **Start**, do the take, then
   tap **Stop**. The panel shows event counts while recording; check that `pen`
   counts up when the Pencil is meant to be in it. Taps on the panel itself are
   never recorded.
5. Tap **Share…** and choose _Save to Files_ or AirDrop it to the Mac
   (**Download** and **Copy** are fallbacks). The file is named
   `<take>.json`.
6. Put the file in this directory, then run the spec on both apps
   (`PORT=5180 pnpm test:e2e`, or one suite as `CLAUDE.md` describes). A take
   that does not replay to its own outcome is either a replay limitation (see
   the replayer's header) or a timing-dependent behaviour; say which in the
   commit, rather than loosening the tolerances.

Each take should be short (a few seconds) and end with the hand off the screen
before **Stop**. Unless a take says otherwise, use the Landscape image and the
General context.

| File                             | Set up before Start                                      | The take                                                                                                  |
| -------------------------------- | -------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| `pencil-slow-stroke.json`        | Segmentation brush                                       | One slow Pencil stroke across the image, varying pressure.                                                |
| `pencil-fast-scribble.json`      | Segmentation brush                                       | A fast back-and-forth Pencil scribble, about one second.                                                  |
| `pencil-with-palm-resting.json`  | Segmentation brush                                       | Rest the side of your hand on the image as you naturally would, then draw a Pencil stroke; lift both.     |
| `palm-first-then-pencil.json`    | Segmentation brush                                       | Palm down first and hold it for a second, then the Pencil stroke while the palm stays down.               |
| `pencil-while-finger-down.json`  | Segmentation brush                                       | Hold one finger still on the image, draw a Pencil stroke elsewhere, lift the Pencil, then the finger.     |
| `finger-rectangle.json`          | Rectangle tool                                           | Drag out one rectangle with a finger.                                                                     |
| `pinch-navigate.json`            | Navigate (no tool)                                       | A two-finger pinch zoom in, then out, with a little pan. Produces no annotations; it must not create any. |
| `pinch-during-brush-stroke.json` | Segmentation brush                                       | Start a one-finger stroke, put a second finger down mid-stroke and pinch, then lift both.                 |
| `pencil-hover-then-stroke.json`  | Segmentation brush; a Pencil and iPad that support hover | Hover the Pencil just above the screen for a second, moving it, then touch down and draw a stroke.        |
| `long-press-vertex-edit.json`    | Polyline tool; draw a polyline of 4 points and select it | Long-press one of its vertices with the Pencil until vertex editing engages, drag the vertex, lift.       |

Note in the commit which iPad, iPadOS and Pencil recorded the takes; the file
itself keeps the user agent, device pixel ratio and viewport, but not the
hardware.
