# DecorationLayer performance

Head build **a2f4edcb-head** (`/home/USER/development/osdlabel-gpu-bench/wt/bench-slow`) vs base build **a2f4edcb** (`/home/USER/development/osdlabel-gpu-bench/wt/bench-slow/apps/bench/.worktrees/a2f4edcb`).

## Machine & run facts

| | |
|---|---|
| Date | 2026-12-25T07:43:42.328Z |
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
| a2f4edcb build | `/home/USER/development/osdlabel-gpu-bench/wt/bench-slow/apps/bench/.worktrees/a2f4edcb` @ a2f4edcb |
| a2f4edcb-head build | `/home/USER/development/osdlabel-gpu-bench/wt/bench-slow` @ a2f4edcb |

## Per-phase tables

`_reposition` per-call cost in µs. "median" is the median across the 7 repetitions of each repetition's own in-window median; "p95" likewise for the in-window p95. "writes" is the number of `style.transform` assignments on decoration elements over the whole 240-frame window; "calls" is how many times `_reposition` ran in that window.

### P1 pan

| Scenario | a2f4edcb median | a2f4edcb-head median | Δ% | a2f4edcb mean | a2f4edcb-head mean | Δ% mean | a2f4edcb p95 | a2f4edcb-head p95 | a2f4edcb writes | a2f4edcb-head writes | a2f4edcb calls | a2f4edcb-head calls |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| **S0** N=0 | 0.0 | 0.0 | +0.0 | 1.0 | 3.0 | +195.9 | 5.0 | 10.0 | 0 | 0 | 239 | 239 |
| **S1** N=10 text | 65.0 | 75.0 | +15.4 | 63.7 | 75.0 | +17.8 | 80.0 | 95.0 | 2390 | 2390 | 239 | 239 |
| **S2** N=100 text | 290.0 | 335.0 | +15.5 | 292.6 | 339.2 | +15.9 | 320.0 | 365.0 | 23900 | 23900 | 239 | 239 |
| **S3** N=500 text | 1205.0 | 1395.0 | +15.8 | 1214.1 | 1404.5 | +15.7 | 1315.0 | 1520.0 | 119500 | 119500 | 239 | 239 |
| **S4** N=100 text + 100 DOM | 450.0 | 530.0 | +17.8 | 452.0 | 531.7 | +17.6 | 475.0 | 560.0 | 47800 | 47800 | 239 | 239 |
| **S5** N=100 text + 1 HUD | 290.0 | 335.0 | +15.5 | 293.1 | 333.6 | +13.8 | 315.0 | 360.0 | 23900 | 23900 | 239 | 239 |
| **S6** N=100 text + 4 HUD | 290.0 | 330.0 | +13.8 | 289.5 | 336.4 | +16.2 | 310.0 | 365.0 | 23900 | 23900 | 239 | 239 |
| **S7** N=500 text + 1 HUD | 1220.0 | 1405.0 | +15.2 | 1237.8 | 1426.0 | +15.2 | 1385.0 | 1595.0 | 119500 | 119500 | 239 | 239 |

### P2 static

| Scenario | a2f4edcb median | a2f4edcb-head median | Δ% | a2f4edcb mean | a2f4edcb-head mean | Δ% mean | a2f4edcb p95 | a2f4edcb-head p95 | a2f4edcb writes | a2f4edcb-head writes | a2f4edcb calls | a2f4edcb-head calls |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| **S0** N=0 | 0.0 | 0.0 | +0.0 | 1.1 | 2.9 | +174.5 | 5.0 | 10.0 | 0 | 0 | 240 | 240 |
| **S1** N=10 text | 15.0 | 20.0 | +33.3 | 14.4 | 19.6 | +35.8 | 20.0 | 25.0 | 0 | 0 | 240 | 240 |
| **S2** N=100 text | 100.0 | 115.0 | +15.0 | 102.1 | 119.2 | +16.8 | 120.0 | 140.0 | 0 | 0 | 240 | 240 |
| **S3** N=500 text | 435.0 | 490.0 | +12.6 | 433.1 | 491.9 | +13.6 | 455.0 | 520.0 | 0 | 0 | 240 | 240 |
| **S4** N=100 text + 100 DOM | 185.0 | 220.0 | +18.9 | 185.2 | 219.5 | +18.5 | 200.0 | 240.0 | 0 | 0 | 240 | 240 |
| **S5** N=100 text + 1 HUD | 100.0 | 115.0 | +15.0 | 103.0 | 120.1 | +16.6 | 115.0 | 135.0 | 0 | 0 | 240 | 240 |
| **S6** N=100 text + 4 HUD | 100.0 | 120.0 | +20.0 | 103.6 | 120.6 | +16.4 | 110.0 | 135.0 | 0 | 0 | 240 | 240 |
| **S7** N=500 text + 1 HUD | 425.0 | 490.0 | +15.3 | 423.2 | 493.4 | +16.6 | 445.0 | 525.0 | 0 | 0 | 240 | 240 |

### P3 live

| Scenario | a2f4edcb median | a2f4edcb-head median | Δ% | a2f4edcb mean | a2f4edcb-head mean | Δ% mean | a2f4edcb p95 | a2f4edcb-head p95 | a2f4edcb writes | a2f4edcb-head writes | a2f4edcb calls | a2f4edcb-head calls | a2f4edcb setDecorations | a2f4edcb-head setDecorations | Δ% |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| **S0** N=0 | 0.0 | 0.0 | +0.0 | 0.8 | 2.3 | +186.8 | 5.0 | 10.0 | 0 | 0 | 240 | 240 | 10.0 | 10.0 | +0.0 |
| **S1** N=10 text | 15.0 | 20.0 | +33.3 | 15.6 | 21.4 | +37.4 | 20.0 | 25.0 | 0 | 0 | 240 | 240 | 125.0 | 130.0 | +4.0 |
| **S2** N=100 text | 85.0 | 100.0 | +17.6 | 88.2 | 101.5 | +15.1 | 100.0 | 110.0 | 0 | 0 | 240 | 240 | 535.0 | 550.0 | +2.8 |
| **S3** N=500 text | 370.0 | 430.0 | +16.2 | 379.0 | 436.0 | +15.1 | 415.0 | 485.0 | 0 | 0 | 240 | 240 | 2265.0 | 2325.0 | +2.6 |
| **S4** N=100 text + 100 DOM | 155.0 | 185.0 | +19.4 | 161.2 | 187.9 | +16.5 | 185.0 | 210.0 | 0 | 0 | 240 | 240 | 705.0 | 745.0 | +5.7 |
| **S5** N=100 text + 1 HUD | 90.0 | 100.0 | +11.1 | 88.6 | 103.4 | +16.7 | 100.0 | 115.0 | 0 | 0 | 240 | 240 | 550.0 | 565.0 | +2.7 |
| **S6** N=100 text + 4 HUD | 85.0 | 100.0 | +17.6 | 88.5 | 102.8 | +16.1 | 100.0 | 115.0 | 0 | 0 | 240 | 240 | 555.0 | 570.0 | +2.7 |
| **S7** N=500 text + 1 HUD | 370.0 | 435.0 | +17.6 | 378.3 | 439.7 | +16.2 | 420.0 | 485.0 | 0 | 0 | 240 | 240 | 2280.0 | 2345.0 | +2.9 |

### Layout / style-recalc event counts

Not captured in this run (no `--trace` pass).

### Mean rAF interval (ms) — vsync kept, so ~16.7 ms means the phase never dropped below 60 fps

| Scenario | P1 pan a2f4edcb / a2f4edcb-head | P2 static a2f4edcb / a2f4edcb-head | P3 live a2f4edcb / a2f4edcb-head |
|---|---|---|---|
| **S0** | 16.62 / 16.64 | 16.65 / 16.65 | 16.65 / 16.65 |
| **S1** | 16.64 / 16.64 | 16.65 / 16.65 | 16.65 / 16.65 |
| **S2** | 16.63 / 16.63 | 16.65 / 16.64 | 16.65 / 16.65 |
| **S3** | 16.62 / 16.67 | 16.63 / 16.63 | 16.64 / 16.64 |
| **S4** | 16.61 / 16.62 | 16.64 / 16.64 | 16.65 / 16.65 |
| **S5** | 16.63 / 16.63 | 16.65 / 16.65 | 16.65 / 16.65 |
| **S6** | 16.63 / 16.63 | 16.65 / 16.65 | 16.65 / 16.65 |
| **S7** | 16.62 / 16.67 | 16.63 / 16.63 | 16.64 / 16.64 |

## Noise bands

The gate is paired (#198). The builds are interleaved within each rep, so each cell's statistic is built from per-rep log(head / base), which cancels machine drift both builds share. The run alternates which build goes first, and the estimate is the mean of the median log ratio for each order, which cancels a bias toward the first or second build. Its noise is the standard deviation of the log ratios around their order's median, pooled over the column's scenarios by their median; a cell is judged at the wider of its own and the pooled spread. A change counts when the estimate exceeds 3 standard errors, floored at ±5%. "Within-build spread" is each build's own run-to-run spread (p95/median of the per-rep statistic), shown for context only.

| Column | pooled σ (log) | band at pooled σ | within-build spread median | within-build spread p95 |
|---|---|---|---|---|
| P1 pan | 0.031 | **±5.0%** | +2.5% | +6.1% |
| P2 static | 0.065 | **±9.7%** | +5.0% | +8.7% |
| P3 live | 0.022 | **±5.0%** | +2.2% | +6.5% |
| P3 live setDecorations | 0.014 | **±5.0%** | +1.3% | +4.0% |

## Verdict

Columns are `_reposition` unless they name another method. Every column gates `--fail-on-regression`.

| Scenario | P1 pan | P2 static | P3 live | P3 live setDecorations | Overall |
|---|---|---|---|---|---|
| **S0** N=0 | not resolvable (< 5 timer quanta) | not resolvable (< 5 timer quanta) | not resolvable (< 5 timer quanta) | not resolvable (< 5 timer quanta) | **not resolvable** |
| **S1** N=10 text | regression (+16.7%) * | not resolvable (< 5 timer quanta) | not resolvable (< 5 timer quanta) | neutral (+2.9%) | **regression** |
| **S2** N=100 text | regression (+16.0%) | regression (+13.7%) | regression (+16.8%) * | neutral (+3.5%) | **regression** |
| **S3** N=500 text | regression (+16.4%) | regression (+13.6%) | regression (+16.2%) | neutral (+2.9%) | **regression** |
| **S4** N=100 text + 100 DOM | regression (+17.9%) | regression (+19.1%) | regression (+17.5%) | regression (+5.4%) | **regression** |
| **S5** N=100 text + 1 HUD | regression (+14.5%) | regression (+15.1%) | regression (+18.6%) * | neutral (+3.2%) | **regression** |
| **S6** N=100 text + 4 HUD | regression (+14.8%) | regression (+14.7%) | regression (+15.8%) * | neutral (+3.0%) | **regression** |
| **S7** N=500 text + 1 HUD | regression (+15.1%) | regression (+17.1%) | regression (+17.2%) | neutral (+3.0%) | **regression** |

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
pnpm --filter @osdlabel/bench bench:analyze -- --in ../../../../runs/20261225-083918-decoration-calibrate/slow
```
