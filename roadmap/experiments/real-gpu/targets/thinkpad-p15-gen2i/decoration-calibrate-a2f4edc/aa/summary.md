# DecorationLayer performance

Head build **a2f4edcb-head** (`/home/USER/development/osdlabel-gpu-bench/wt/bench-main`) vs base build **a2f4edcb** (`/home/USER/development/osdlabel-gpu-bench/wt/bench-main/apps/bench/.worktrees/a2f4edcb`).

## Machine & run facts

| | |
|---|---|
| Date | 2026-12-25T07:11:31.555Z |
| CPU | 11th Gen Intel(R) Core(TM) i9-11950H @ 2.60GHz × 16 |
| RAM | 33.3 GB |
| Chromium | /home/USER/.cache/ms-playwright/chromium-1223/chrome-linux64/chrome |
| Headless | yes |
| Repetitions (R) | 7, interleaved base/head, 1 warm-up run per scenario per build discarded each rep |
| Frames per phase | 240 rAFs |
| Phases | pan, static, live |
| `performance.now()` resolution | a2f4edcb=5.00 µs, a2f4edcb-head=5.00 µs (crossOriginIsolated = a2f4edcb=true, a2f4edcb-head=true) |
| transform-write hook verified | a2f4edcb=true, a2f4edcb-head=true |
| cell-anchored HUD supported (feature probe) | a2f4edcb=true, a2f4edcb-head=true |
| HUD emission mode | a2f4edcb=cell, a2f4edcb-head=cell |
| cached host box active | a2f4edcb=true, a2f4edcb-head=true |
| a2f4edcb build | `/home/USER/development/osdlabel-gpu-bench/wt/bench-main/apps/bench/.worktrees/a2f4edcb` @ a2f4edcb |
| a2f4edcb-head build | `/home/USER/development/osdlabel-gpu-bench/wt/bench-main` @ a2f4edcb |

## Per-phase tables

`_reposition` per-call cost in µs. "median" is the median across the 7 repetitions of each repetition's own in-window median; "p95" likewise for the in-window p95. "writes" is the number of `style.transform` assignments on decoration elements over the whole 240-frame window; "calls" is how many times `_reposition` ran in that window.

### P1 pan

| Scenario | a2f4edcb median | a2f4edcb-head median | Δ% | a2f4edcb mean | a2f4edcb-head mean | Δ% mean | a2f4edcb p95 | a2f4edcb-head p95 | a2f4edcb writes | a2f4edcb-head writes | a2f4edcb calls | a2f4edcb-head calls |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| **S0** N=0 | 0.0 | 0.0 | +0.0 | 1.2 | 1.3 | +10.3 | 5.0 | 5.0 | 0 | 0 | 239 | 239 |
| **S1** N=10 text | 60.0 | 65.0 | +8.3 | 63.1 | 63.6 | +0.8 | 80.0 | 75.0 | 2390 | 2390 | 239 | 239 |
| **S2** N=100 text | 290.0 | 290.0 | +0.0 | 293.2 | 292.2 | -0.3 | 320.0 | 325.0 | 23900 | 23900 | 239 | 239 |
| **S3** N=500 text | 1210.0 | 1220.0 | +0.8 | 1222.1 | 1228.9 | +0.6 | 1330.0 | 1350.0 | 119500 | 119500 | 239 | 239 |
| **S4** N=100 text + 100 DOM | 460.0 | 445.0 | -3.3 | 458.9 | 448.1 | -2.3 | 480.0 | 475.0 | 47800 | 47800 | 239 | 239 |
| **S5** N=100 text + 1 HUD | 295.0 | 285.0 | -3.4 | 294.5 | 287.5 | -2.4 | 320.0 | 315.0 | 23900 | 23900 | 239 | 239 |
| **S6** N=100 text + 4 HUD | 285.0 | 285.0 | -0.0 | 288.9 | 286.7 | -0.7 | 315.0 | 315.0 | 23900 | 23900 | 239 | 239 |
| **S7** N=500 text + 1 HUD | 1210.0 | 1225.0 | +1.2 | 1224.9 | 1246.7 | +1.8 | 1370.0 | 1395.0 | 119500 | 119500 | 239 | 239 |

### P2 static

| Scenario | a2f4edcb median | a2f4edcb-head median | Δ% | a2f4edcb mean | a2f4edcb-head mean | Δ% mean | a2f4edcb p95 | a2f4edcb-head p95 | a2f4edcb writes | a2f4edcb-head writes | a2f4edcb calls | a2f4edcb-head calls |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| **S0** N=0 | 0.0 | 0.0 | +0.0 | 1.1 | 1.0 | -11.1 | 5.0 | 5.0 | 0 | 0 | 240 | 240 |
| **S1** N=10 text | 15.0 | 15.0 | +0.0 | 13.6 | 14.1 | +3.8 | 20.0 | 20.0 | 0 | 0 | 240 | 240 |
| **S2** N=100 text | 100.0 | 100.0 | +0.0 | 100.6 | 100.6 | +0.0 | 115.0 | 115.0 | 0 | 0 | 240 | 240 |
| **S3** N=500 text | 425.0 | 425.0 | +0.0 | 429.0 | 429.0 | +0.0 | 455.0 | 455.0 | 0 | 0 | 240 | 240 |
| **S4** N=100 text + 100 DOM | 180.0 | 185.0 | +2.8 | 182.8 | 186.5 | +2.0 | 200.0 | 200.0 | 0 | 0 | 240 | 240 |
| **S5** N=100 text + 1 HUD | 100.0 | 100.0 | +0.0 | 99.8 | 100.5 | +0.6 | 110.0 | 115.0 | 0 | 0 | 240 | 240 |
| **S6** N=100 text + 4 HUD | 100.0 | 100.0 | +0.0 | 103.6 | 102.5 | -1.1 | 115.0 | 115.0 | 0 | 0 | 240 | 240 |
| **S7** N=500 text + 1 HUD | 440.0 | 435.0 | -1.1 | 439.8 | 436.2 | -0.8 | 465.0 | 455.0 | 0 | 0 | 240 | 240 |

### P3 live

| Scenario | a2f4edcb median | a2f4edcb-head median | Δ% | a2f4edcb mean | a2f4edcb-head mean | Δ% mean | a2f4edcb p95 | a2f4edcb-head p95 | a2f4edcb writes | a2f4edcb-head writes | a2f4edcb calls | a2f4edcb-head calls | a2f4edcb setDecorations | a2f4edcb-head setDecorations | Δ% |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| **S0** N=0 | 0.0 | 0.0 | +0.0 | 0.8 | 0.7 | -11.1 | 5.0 | 5.0 | 0 | 0 | 240 | 240 | 10.0 | 10.0 | +0.0 |
| **S1** N=10 text | 15.0 | 15.0 | +0.0 | 15.7 | 15.9 | +1.2 | 20.0 | 20.0 | 0 | 0 | 240 | 240 | 125.0 | 125.0 | +0.0 |
| **S2** N=100 text | 85.0 | 85.0 | +0.0 | 86.1 | 87.1 | +1.1 | 95.0 | 100.0 | 0 | 0 | 240 | 240 | 545.0 | 535.0 | -1.8 |
| **S3** N=500 text | 370.0 | 375.0 | +1.4 | 375.1 | 378.6 | +0.9 | 420.0 | 420.0 | 0 | 0 | 240 | 240 | 2265.0 | 2280.0 | +0.7 |
| **S4** N=100 text + 100 DOM | 160.0 | 155.0 | -3.1 | 162.3 | 160.5 | -1.1 | 180.0 | 175.0 | 0 | 0 | 240 | 240 | 710.0 | 705.0 | -0.7 |
| **S5** N=100 text + 1 HUD | 85.0 | 85.0 | +0.0 | 87.9 | 88.9 | +1.2 | 100.0 | 95.0 | 0 | 0 | 240 | 240 | 545.0 | 545.0 | +0.0 |
| **S6** N=100 text + 4 HUD | 85.0 | 85.0 | +0.0 | 87.5 | 85.4 | -2.4 | 95.0 | 95.0 | 0 | 0 | 240 | 240 | 550.0 | 555.0 | +0.9 |
| **S7** N=500 text + 1 HUD | 375.0 | 370.0 | -1.3 | 378.8 | 376.4 | -0.6 | 420.0 | 415.0 | 0 | 0 | 240 | 240 | 2285.0 | 2300.0 | +0.7 |

### Layout / style-recalc event counts

Not captured in this run (no `--trace` pass).

### Mean rAF interval (ms) — vsync kept, so ~16.7 ms means the phase never dropped below 60 fps

| Scenario | P1 pan a2f4edcb / a2f4edcb-head | P2 static a2f4edcb / a2f4edcb-head | P3 live a2f4edcb / a2f4edcb-head |
|---|---|---|---|
| **S0** | 16.62 / 16.62 | 16.65 / 16.65 | 16.65 / 16.65 |
| **S1** | 16.64 / 16.64 | 16.65 / 16.65 | 16.65 / 16.65 |
| **S2** | 16.63 / 16.63 | 16.65 / 16.65 | 16.65 / 16.65 |
| **S3** | 16.62 / 16.62 | 16.63 / 16.63 | 16.64 / 16.64 |
| **S4** | 16.61 / 16.62 | 16.64 / 16.64 | 16.65 / 16.65 |
| **S5** | 16.63 / 16.63 | 16.65 / 16.65 | 16.65 / 16.65 |
| **S6** | 16.63 / 16.63 | 16.65 / 16.65 | 16.65 / 16.65 |
| **S7** | 16.62 / 16.62 | 16.63 / 16.63 | 16.64 / 16.64 |

## Noise bands

The gate is paired (#198). The builds are interleaved within each rep, so each cell's statistic is built from per-rep log(head / base), which cancels machine drift both builds share. The run alternates which build goes first, and the estimate is the mean of the median log ratio for each order, which cancels a bias toward the first or second build. Its noise is the standard deviation of the log ratios around their order's median, pooled over the column's scenarios by their median; a cell is judged at the wider of its own and the pooled spread. A change counts when the estimate exceeds 3 standard errors, floored at ±5%. "Within-build spread" is each build's own run-to-run spread (p95/median of the per-rep statistic), shown for context only.

| Column | pooled σ (log) | band at pooled σ | within-build spread median | within-build spread p95 |
|---|---|---|---|---|
| P1 pan | 0.034 | **±5.0%** | +2.7% | +7.9% |
| P2 static | 0.047 | **±7.0%** | +4.9% | +20.0% |
| P3 live | 0.022 | **±5.0%** | +2.9% | +11.9% |
| P3 live setDecorations | 0.015 | **±5.0%** | +1.9% | +4.0% |

## Verdict

Columns are `_reposition` unless they name another method. Every column gates `--fail-on-regression`.

| Scenario | P1 pan | P2 static | P3 live | P3 live setDecorations | Overall |
|---|---|---|---|---|---|
| **S0** N=0 | not resolvable (< 5 timer quanta) | not resolvable (< 5 timer quanta) | not resolvable (< 5 timer quanta) | not resolvable (< 5 timer quanta) | **not resolvable** |
| **S1** N=10 text | neutral (+0.6%) * | not resolvable (< 5 timer quanta) | not resolvable (< 5 timer quanta) | neutral (-1.9%) | **neutral** |
| **S2** N=100 text | neutral (+0.9%) | neutral (-0.1%) | neutral (+1.6%) * | neutral (-1.4%) | **neutral** |
| **S3** N=500 text | neutral (+0.8%) | neutral (-1.7%) | neutral (+1.0%) | neutral (+0.7%) | **neutral** |
| **S4** N=100 text + 100 DOM | neutral (+0.2%) | neutral (+0.7%) | neutral (-1.6%) | neutral (-0.9%) | **neutral** |
| **S5** N=100 text + 1 HUD | neutral (-2.1%) | neutral (+1.2%) | neutral (+0.1%) * | neutral (-0.2%) | **neutral** |
| **S6** N=100 text + 4 HUD | neutral (+0.4%) | neutral (-2.4%) | neutral (-0.8%) * | neutral (+0.0%) | **neutral** |
| **S7** N=500 text + 1 HUD | neutral (+1.6%) | neutral (+0.9%) | neutral (-0.0%) | neutral (+0.6%) | **neutral** |

\* = computed from the per-call **mean** rather than the median, because at least one side's median is within 20 timer quanta (100 µs at this run's 5.00 µs resolution), where a single quantum step already exceeds the ±5% band floor. A cell is "not resolvable" when every side's mean is under 5 quanta (25 µs); it gets no verdict and does not widen its column's noise band.

## Method notes

- **`style.transform` write counting cannot be done by patching `CSSStyleDeclaration.prototype`.** Chromium implements CSS property accessors as V8 interceptors, not own accessor properties, so the prototype patch would silently count nothing. A per-instance accessor is installed on each decoration element's own `style` object, which does shadow the interceptor. It is self-tested at page load and recorded in `meta.json` as `transformHookOk`.
- **`performance.now()` needs cross-origin isolation.** Without it Chromium clamps the clock to 100 µs, coarser than most per-call costs here. The bench Vite server sends COOP/COEP; `crossOriginIsolated` and the measured resolution are recorded in `meta.json`.
- **Tracing is a separate single pass** per (build, scenario), never inside the timing loop: the timeline category emits ~1M events per run and would perturb the timings. Layout counts are therefore n=1.
- **P2 triggers the sync listeners via the public `FabricOverlay.sync()`**, not the private OSD handler.
- **P1 is OSD-redraw-bound**: the harness calls `panTo`/`zoomTo`/`forceRedraw` every frame, so on a small box the mean rAF interval exceeds 16.7 ms. Every build pays this identically and `_reposition` is timed per call, so the comparison is unaffected.
- **HUD rows** (S5/S6/S7) are emitted as cell-anchored decorations only on builds whose `DecorationLayer` supports `anchorSpace: 'cell'` (feature-probed at page load); elsewhere the same count is emitted as plain image-space text so N matches exactly. This run: a2f4edcb=cell, a2f4edcb-head=cell.

## Re-running

```bash
pnpm bench:compare -- --base origin/main --reps 7 --frames 240
pnpm --filter @osdlabel/bench bench:analyze -- --in ../../../../runs/20261225-083918-decoration-calibrate/aa
```
