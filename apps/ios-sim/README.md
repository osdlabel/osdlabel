# iOS simulator suite (`apps/ios-sim`)

Finger-driven manual-QA scenarios, automated on real Mobile Safari in the
Xcode iPad simulator. Appium's XCUITest driver sends **native** touches
(UIKit synthesises them, so Safari produces the real iOS event sequences:
touch pointer events, Safari gesture events, `pointercancel` on a system
gesture), and the tests read the result back through the dev apps' existing
test hooks. Every scenario runs against the Solid dev app, and the ones the
guide marks "(both apps)" against the React one too.

macOS only. It is **not** a pnpm workspace package (see "Why it is outside
the workspace").

## Requirements

- macOS with Xcode 26 and an iOS 26 simulator runtime (developed on Xcode
  26.3, iOS 26.3.1, an Intel Mac mini).
- An iPad simulator. The suite uses "iPad Pro 11-inch (M5)" and creates it on
  the newest matching runtime if it does not exist.
- Node 24.11 or later (TypeScript runs through Node's type stripping, no build
  step). The repository's `.node-version` works.
- The repository built once: `pnpm install && pnpm build` at the root. The dev
  servers serve each package's `dist/`.

## Install (local, nothing global)

```sh
cd apps/ios-sim
npm ci                     # appium 3.9.1, webdriverio 10.2.0, typescript
npm run driver:install     # XCUITest driver 12.22.8 into ./.appium (APPIUM_HOME)
```

The first session builds WebDriverAgent with `xcodebuild` (5-10 minutes) into
DerivedData; later sessions reuse it (`WDA_DERIVED_DATA_PATH` pins the folder,
which CI caches).

## Run

```sh
npm test                                          # every scenario, Solid then React
IOS_SIM_APPS=solid npm test                       # one app
IOS_SIM_ONLY='^(I13|L5)$' npm test                # some scenarios (regex on the id)
npm run test:unit                                 # the gesture builder, no simulator
npm run typecheck
```

One `npm test` boots the simulator, starts both dev servers (Vite on 6311 and
6312, away from the default 5173/5174) and Appium (4723), opens one Safari
session, runs every test in order with no retries, then stops everything and
shuts the simulator down, checking that it stays down. Startup takes 2-3
minutes (boot about 50 s, the Safari session 70-140 s once WebDriverAgent is
built).

| Variable                                         | Default                        | Meaning                                              |
| ------------------------------------------------ | ------------------------------ | ---------------------------------------------------- |
| `IOS_SIM_APPS`                                   | `solid,react`                  | Which dev apps to run against                        |
| `IOS_SIM_ONLY`                                   | unset                          | Regex on the scenario id: run only the matches       |
| `SIM_DEVICE` / `SIM_OS` / `SIM_UDID`             | iPad Pro 11-inch (M5) / `26.3` | Device name, runtime version prefix, or a fixed UDID |
| `SIM_CREATE`                                     | `1`                            | `0`: fail instead of creating a missing device       |
| `IOS_SIM_SOLID_PORT` / `IOS_SIM_REACT_PORT`      | 6311 / 6312                    | Dev-server ports                                     |
| `APPIUM_PORT` / `WDA_PORT`                       | 4723 / 8100                    | Appium and WebDriverAgent ports                      |
| `WDA_DERIVED_DATA_PATH`                          | Xcode's default                | Where WebDriverAgent is built (cache it)             |
| `IOS_SIM_START_SERVERS` / `IOS_SIM_START_APPIUM` | `1`                            | `0`: reuse servers already listening                 |
| `IOS_SIM_KEEP`                                   | unset                          | `1`: leave the simulator booted afterwards           |
| `IOS_SIM_RUN_ID`                                 | a timestamp                    | Names the artifacts folder                           |

### Results and artifacts

`artifacts/<run id>/` (gitignored) holds `results.json` (every test: pass,
duration, measured values), the Appium and Vite logs, and for each failing
test `<app>/<scenario>/`: `failure.png` (a `simctl` screenshot of the whole
simulator screen), `pointer-events.json` (every pointer, touch and gesture
event the page saw, recorded in the capture phase), `annotations.json`,
`alerts.json`, `steps.log` and `error.txt`. Scenarios also save named
screenshots at key steps. `test:ci` adds a JUnit report.

## How it works

- `src/harness.ts` starts and stops the environment, with exit handlers for
  signals. `src/sim.ts` finds or creates the device and shuts it down; a
  WebDriverAgent `xcodebuild` that is still dying can boot the simulator again
  right after a shutdown (seen in the spike), so teardown kills it first, then
  watches the device for 15 s and shuts it down again if it came back.
- `src/touch.ts` builds W3C pointer actions from frames (where each finger is
  at the end of each frame). A finger that lands twice becomes two sources,
  because WebDriverAgent delivers only the first press of a source.
- `src/device.ts` owns the session, context switching and the calibration.
- `src/page.ts` is the page helper (see the next section).
- `src/scenario.ts` wraps each scenario with its failure artifacts and result.
- `test/scenarios/*.ts` hold the scenarios, `test/suite.test.ts` registers
  them per app with `node:test`.

### Why node:test

The runner has to own one long-lived, expensive environment (simulator,
servers, Appium, WebDriverAgent) and tear it down on every exit path. With
`node:test` the suite is a plain script: `before`/`after` start and stop it,
tests run in order, there are no retries unless written, per-test reporting
and JUnit come built in, and Node runs the TypeScript directly. The WebdriverIO
testrunner would add its own launcher, service and worker processes around the
session (and retries and spec-file sharding to turn off), which is exactly the
lifecycle this suite needs to control.

### Calibration

W3C actions in the `NATIVE_APP` context take screen points; the page thinks
in CSS px. The mapping is solved, not assumed: `ensureCalibrated` taps two
harmless points in the viewer (Navigate mode), reads the `pointerdown` each
produced, and solves `native = client * s + o` per axis. On the iPad Pro 11"
portrait simulator that gives `s = 1` and `o = (-1, 87)` (Safari's chrome).
The mapping is cached against the window geometry (inner/outer size, visual
viewport offset and scale), which is re-read before every gesture, and every
element position is re-measured right before it is tapped, because the page
can shift by a few points.

### Native touches vs setup through JS

Under test, always native touches: every toolbar button (tools, New mask,
Erase, the brush-size slider), the filmstrip, every stroke, drag, pinch,
two-finger pan, long-press and tap on the image, the second fingers, and the
system cancel.

Setup and reading, through JS:

- **Choosing the context.** The picker is a `<select>`; on iPadOS a tap opens
  a native popup that covers the toolbar, and it was the spike's main source
  of flakiness. The dev apps offer no other route (context cycling needs a
  hardware keyboard), so `selectContext` sets the select's value and fires
  the `change` event, which runs the app's own handler exactly as the popup
  does (switching to Navigate included).
- **Importing a fixture** (`importJson`): the app's Import JSON panel, opened
  and confirmed with `click()` on its own buttons, the text set through the
  textarea's `input` event.
- **L5's corner visits** jump to maximum zoom with OSD's viewport API: L5
  checks how masks draw there, not the zoom gesture (L4 tests pinching).
- **Reading state**: the hidden `annotations-json` readout, `__osdTest.serialize()`
  (what Export JSON shows), toolbar button state, `__osdOverlay` (image/screen
  conversion, the selected object, vertex-edit handles, press bookkeeping),
  `__osdViewer` (zoom), the Fabric canvases' pixels (tint, dimming,
  visibility), and the text decorations.
- **`window.alert` is replaced** after each load with a recorder: the dev apps
  alert from `onCapacityExceeded` and on an import failure, and a real alert is
  a native dialog that blocks every WebDriver call. The message and the page
  time it was raised are kept, so a test can tell an alert at the press from
  one mid-stroke.

A page-side probe (`startPaintProbe`) samples the Fabric canvases on every
animation frame. It is how a test checks "stays visible throughout" during a
native gesture, when no WebDriver call can run.

### The system cancel

The guide cancels a touch by pulling down Control Center with the other hand.
The suite does the same: a second native contact lands at the top-right
screen edge during the gesture and swipes down 120 pt. iPadOS starts to open
Control Center and delivers `pointercancel` and `touchcancel` to the page.
The panel then stays half open and swallows the next tap, so
`dismissSystemUi()` taps the empty bottom of the filmstrip column. (Launching
another app with `simctl launch` mid-gesture did not cancel anything the page
could see.)

The pull is not certain to open Control Center: on fresh pages 7 of 8 pulls
cancelled in a probe run, and a missed pull delivers a plain `pointerup`, so
the gesture completes instead. `cancelledGesture` therefore checks for a
trusted `pointercancel` and, when it is missing, logs `HARNESS: the Control
Center pull did not cancel`, reloads, redoes the step's setup and gesture, up
to three times. The step's assertions run once, on the cancelled attempt; an
assertion failure is never retried.

### Keeping synthesised input honest

Four harness defects showed up as test failures and were fixed in the
harness, with no change to any assertion:

- **The press point.** `path()` once dropped its first point, so every drag
  pressed one step (up to 40 px) along its line: taps on a stroke's start
  missed and drags came out short.
- **The last moves.** WebDriverAgent can lift a finger before its last
  interpolated moves reach the page; every drag, pinch and two-finger pan now
  rests `END_HOLD_MS` (150 ms) at its end point before lifting.
- **Layout after a tool change.** The brush controls row appears and goes
  with the tool, which resizes the viewer, and OSD re-fits the image a frame
  later. `settleLayout()` waits for the viewer and the image to stop moving
  after every tool or context change and image switch, before any point is
  computed.
- **A busy page at the press.** WebKit reports a press with the finger's
  position when the page handles it: right after a refused 512 px stroke the
  page received the next press 26 px along the line. Strokes that follow
  heavy work rest 400 ms before moving, and L9 checks (as a `HARNESS:`
  assertion) that the press and the end reached the page where planned.

## Known limits

- **Touch only.** XCUITest synthesises touches; the driver rewrites any
  `pointerType` to `touch` and WebDriverAgent rejects anything else. No Pencil
  (pen) and no mouse: those scenarios are out of scope here (a separate
  record/replay effort covers the Pencil).
- **No double tap.** A W3C chain with two taps delivers only the first tap
  (pause between them) or overlapping touches (a move between them);
  `mobile: doubleTap` also delivered one tap; separate calls are about a
  second apart. Double-tap scenarios stay manual or on replay.
- **The canvas limit differs.** The simulator's limit is 8192 x 8192
  (67,108,864 px), not the 16,777,216 px a real iPad is believed to enforce,
  so the I8 family (a preview canvas past the iPad's limit going blank) does
  not reproduce here.
- **Mac memory and GPU.** The simulator uses the host's memory and GPU, so
  nothing about iPad memory pressure, tab reloads or speed carries over.
  Timings are recorded as notes, never asserted.
- **One finger cannot lift while another stays down.** When one synthesised
  finger lifts and another remains, the page receives the `pointerup` with the
  REMAINING finger's id at the LIFTED finger's position, and the lifted
  finger's id then carries on along the remaining finger's path (seen with
  both source orders). The page cannot tell that from the first finger
  dragging on, so I13's "lift A; move B" step is not automatable; the test
  lifts both fingers together and the step stays manual. Gestures where both
  fingers lift together (pinch, two-finger pan, I3) are unaffected.
- **Slow input.** Every touch call costs 0.6-9 s of WebDriverAgent overhead
  (more fingers and frames cost more), so gestures are timed by frames, not
  by wall clock, and a scenario takes 30-120 s.
- **Lost input on the hosted runner.** There a gesture's tail can fail to
  reach Safari at all: in run 47345292314 (Solid I13) the page got a drag's
  press and first moves, then no further move, no second finger, no
  `pointerup` and no `pointercancel`, so the rectangle stayed mid-drag and was
  never committed, and the next scenario's first tap was swallowed. Locally
  the same gesture stretched 6x, or with the page's main thread stalled for 9
  s inside it, arrived whole, so this is input lost before the page, not the
  library. `deliveredGesture` (`test/scenarios/common.ts`) checks the page's
  own recording for every press and its end (`src/delivery.ts`) and redoes the
  setup and gesture, up to three times, only when input was lost, logging a
  `HARNESS:` line; I13 uses it. The assertions still run once, on a gesture
  the page received whole.

## Scenario classification

From the manual test guide ("Test and review guide: #149, #243, #245"): the
iPad scenarios I1-I18, the touchscreen ones T1-T4, and the large-image ones
L1-L12.

- **A**: automatable with native finger touches in the simulator; automated.
- **B**: needs an input the simulator cannot synthesise: a Pencil (pen
  `pointerType`), or, for the desktop scenarios, a mouse and a keyboard. Out
  of scope here (a separate record/replay effort covers the Pencil; the
  desktop ones belong to the Playwright layer).
- **C**: needs real hardware (memory, the real canvas limit, feel, speed) or
  a native double tap; out of scope.

Where a scenario mixes Pencil and finger steps, "A (finger part)" means the
finger steps are automated and the Pencil steps are done by finger instead
or left out; the test's comment says which.

"Apps" is where the test runs: the guide marks some scenarios "(both apps)";
the rest are binding-independent in the guide and run on Solid only.

| ID  | Class           | Automated | Apps  | One-line reason                                                                                             |
| --- | --------------- | --------- | ----- | ----------------------------------------------------------------------------------------------------------- |
| I1  | A (finger part) | yes       | both  | Paint, refine, New mask, select and erase are all one-finger strokes and taps                               |
| I2  | B               | no        | -     | Palm plus Pencil: the palm rejection depends on a pen pointer                                               |
| I3  | A               | yes       | Solid | One finger paints, a second finger lands mid-stroke                                                         |
| I4  | C               | no        | -     | Smoothness of fast Pencil zig-zags is feel and speed on real hardware                                       |
| I5  | A               | yes       | both  | Buttons and finger strokes only                                                                             |
| I6  | A               | yes       | Solid | Import (setup) and a pinch out                                                                              |
| I7  | A (finger part) | yes       | Solid | Erase and paint by finger instead of Pencil; visibility checked per frame                                   |
| I8  | A (capped part) | yes       | Solid | The `brushMaxPixels=16777216` refusal reproduces; the uncapped half needs the iPad's 16 Mi canvas limit (C) |
| I9  | A (finger part) | yes       | Solid | The L-shaped stroke by finger; the resting palm needs real hardware and the Pencil                          |
| I10 | B               | no        | -     | Palm, then Pencil: needs a pen pointer                                                                      |
| I11 | B               | no        | -     | The Pencil touching down is the trigger                                                                     |
| I12 | B               | no        | -     | A Pencil drag with a palm landing                                                                           |
| I13 | A               | yes       | both  | Two fingers, one lifting before the other                                                                   |
| I14 | C               | no        | -     | Needs a double tap, which WebDriverAgent cannot deliver                                                     |
| I15 | A (finger part) | yes       | Solid | Polyline taps, long-press and the add-vertex tap by finger                                                  |
| I16 | A (a, b); C (c) | (a), (b)  | both  | The system cancel is a second contact pulling Control Center; (c) ends in a double tap                      |
| I17 | A               | yes       | Solid | Finger strokes cancelled by the Control Center pull                                                         |
| I18 | A (finger part) | yes       | Solid | Finger strokes, pinch, two-finger pan and a finger drag; the Pencil and palm steps are left out             |
| T1  | B               | no        | -     | Needs a mouse painting while a finger rests                                                                 |
| T2  | B               | no        | -     | Needs a mouse press during a finger drag                                                                    |
| T3  | B               | no        | -     | Needs a Ctrl/Cmd mouse pan                                                                                  |
| T4  | B               | no        | -     | Needs a mouse pan and an app switch with the button held                                                    |
| L1  | B               | no        | -     | Desktop: keyboard shortcuts on a local tile source                                                          |
| L2  | B               | no        | -     | Desktop: mouse precision with shortcuts far from the origin                                                 |
| L3  | B               | no        | -     | Desktop: Ctrl/Cmd+scroll to the deepest zoom and single-cell clicks                                         |
| L4  | A (finger part) | yes       | both  | Pinch and a finger rectangle; the brush by finger instead of palm + Pencil                                  |
| L5  | A               | yes       | both  | Import (setup), then pixels read at each corner at maximum zoom                                             |
| L6  | C               | no        | -     | "Hardware only": live painting past 4,096² cells is about the iPad's GPU and memory                         |
| L7  | C               | no        | -     | "Hardware only": Pencil refining of big masks, memory and feel                                              |
| L8  | B               | no        | -     | Desktop: keyboard brush sizing and mouse hover on mips                                                      |
| L9  | A (a); B (b)    | (a)       | both  | (a) is a finger drag at 512px; (b) is desktop-only (keyboard, hover)                                        |
| L10 | B               | no        | -     | Desktop: keyboard shortcuts and clicks across many masks                                                    |
| L11 | B               | no        | -     | Desktop Chrome with DevTools' long-task observer                                                            |
| L12 | C               | no        | -     | "Hardware only": the FPS readout and import cost on the iPad                                                |

Results from the reliability runs are in "Reliability" below: every
automated scenario passes on every run except L4, which fails on its last
check (see "Open finding: L4 pinch anchoring").

## Reliability

Three full runs of the frozen suite on the development Mac (Intel Mac mini,
Xcode 26.3, iOS 26.3.1 simulator). Run 1 ran the two apps as separate
invocations, runs 2 and 3 as one `npm test` (Solid, then React). No retries;
no Control Center pull missed in these runs, so `cancelledGesture` never
redid a step.

| Scenario | Solid: pass, seconds (runs 1/2/3)   | React: pass, seconds (runs 1/2/3)   |
| -------- | ----------------------------------- | ----------------------------------- |
| I1       | 3/3, 27.8 / 27.8 / 29.1             | 3/3, 29.7 / 24.5 / 24.2             |
| I3       | 3/3, 16.3 / 17.0 / 17.0             | -                                   |
| I5       | 3/3, 19.3 / 19.5 / 18.9             | 3/3, 20.7 / 19.8 / 19.1             |
| I6       | 3/3, 13.3 / 13.4 / 13.6             | -                                   |
| I7       | 3/3, 13.3 / 13.5 / 13.4             | -                                   |
| I8       | 3/3, 9.6 / 9.3 / 9.4                | -                                   |
| I9       | 3/3, 12.8 / 12.4 / 12.7             | -                                   |
| I13      | 3/3, 19.2 / 19.1 / 19.4             | 3/3, 19.5 / 19.0 / 19.0             |
| I15      | 3/3, 12.4 / 12.4 / 12.6             | -                                   |
| I16      | 3/3, 30.2 / 29.9 / 30.6             | 3/3, 30.9 / 31.4 / 31.3             |
| I17      | 3/3, 33.3 / 32.9 / 33.8             | -                                   |
| I18      | 3/3, 36.3 / 36.0 / 36.6             | -                                   |
| L4       | 0/3 (see below), 81.9 / 79.9 / 82.2 | 0/3 (see below), 79.9 / 81.0 / 81.4 |
| L5       | 3/3, 24.0 / 24.1 / 24.2             | 3/3, 23.0 / 24.1 / 24.4             |
| L9       | 3/3, 16.8 / 16.7 / 16.7             | 3/3, 16.5 / 16.7 / 16.6             |

L4's anchoring check ran at 25 css px in runs 1 and 2 (Solid passed run 1)
and at 15 px in run 3; at 15 px all six L4 runs fail on it (the worst pinch
per run was 24.5-34.2 px). Every other L4 check passed in all six.

A combined run takes 11.5 minutes of test time (`duration_ms` 691 s and
696 s): about 65 s to boot the simulator (22-25 s) and open the Safari
session (35-36 s with WebDriverAgent already built), 405-413 s for Solid's 15
scenarios, 217 s for React's 7, then teardown. The simulator was shut down and
stayed down after every run.

## Open finding: L4 pinch anchoring

Observed: during each zooming pinch the image point under the fingers' midpoint
moves away from it. `startAnchorProbe` samples, on every animation frame, the
screen position of the image point the pinch started on and the midpoint of
the two fingers as the page received them. Over the zooming pinches (18 steps
over 1.8 s each, 33-45 OSD `canvas-pinch` events per pinch) the point ended
12.8-34.2 css px from the midpoint, in both apps. With 6-step pinches it was
33-66 px. A pinch at maximum zoom, where only the pan applies, stayed within
0.2-10.8 px, so the measurement itself holds to about 11 px. Safari's visual
viewport stayed at scale 1 (the page never zoomed). OSD's own pinch centre
(from its `canvas-pinch` events) sat 21-84 px from the received finger
midpoint.

Inferred, not established: the error grows with the input's step size, which
points at how OSD's pinch handling (Navigate mode hands it the touches; the
dev apps use `DEFAULT_VIEWER_OPTIONS`, including a 0.3 s animation) follows
coarse synthesised moves, and at the gap between OSD's pinch centre and the
pointer positions the page sees. Whether a real finger pinch on an iPad shows
it is not known. It is not attributed to osdlabel, so the test is not marked
as a known library failure: it fails as a plain failure, with the drift data
in `results.json`, until a real-device check or a closer look at OSD's pinch
centre explains it.

## Why it is outside the workspace

`pnpm-workspace.yaml` excludes it (`'!apps/ios-sim'`) and it installs with
npm from its own lockfile. Joining would put Appium's ~300-package tree
(and its native `sharp` build) into `pnpm-lock.yaml` and into every Linux CI
install, for a package that can only run on macOS. Its type safety is kept by
its own `tsconfig.json` (strict, `noUncheckedIndexedAccess`,
`exactOptionalPropertyTypes`, no `any`), checked by `npm run typecheck` as
the first step of `.github/workflows/ios-sim.yml`; the root `pnpm lint`,
`typecheck` and `test` do not see it, and Linux CI never tries to run it.

## CI

`.github/workflows/ios-sim.yml` runs on `workflow_dispatch` only (apps and a
name pattern as inputs). It selects the newest Xcode 26 on the `macos-26`
(Apple silicon) image, checks for an iOS 26 runtime and downloads one with
`xcodebuild -downloadPlatform iOS` if missing (the fallback), sets up pnpm and
Node as `ci.yml` does, builds the packages, restores and saves this package's
`node_modules` and Appium driver and WebDriverAgent's DerivedData (saved even
when a scenario fails), runs the suite, and uploads the artifacts folder when
it fails.

It is manual-only because a hosted run is not yet trustworthy (#257). The
setup works, and 20 of the 22 scenario runs passed in each of three full
runs, but a different pair failed each time: the runner delivers gestures 4-8
times slower than planned (a two-finger gesture planned at 0.9-2 s took
5-16 s) and sometimes loses part of one, as in the I13 run the delivery check
above was written for. L4 also fails there in a way it does not locally (the
viewer's zoom ends at 0.5 and Safari zooms the page). Read a hosted failure as
"look at the artifacts", not "the library broke". A cold run takes 25-30
minutes; the caches key on this package's `package.json` and lockfile, so an
edit to either makes the next run cold.
