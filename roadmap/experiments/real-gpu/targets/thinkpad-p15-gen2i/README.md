# ThinkPad P15 Gen 2i, December 25, 2026: Fabric object cache on and off

For pull request #274. Bench: `claude/render-model-caching` at cc0c267, canvas drawer, one cell, uncapped, 4 repetitions, tiles cached. All 5 runs finished without errors (180 page loads).

**Turning the cache off makes the average frame faster on both GPUs in almost every case, and for outlines of up to 2,000 points.** The gain is large from 500 annotations up. It is smallest for Intel at 4K pixels: none when panning 10 annotations, 4% when panning 100.

Machine: hybrid graphics, on mains power. NVIDIA RTX A2000 Laptop and Intel UHD (TGL GT1); details in `render-caching-cc0c267/env.txt`. NVIDIA frames reach the screen through Intel in this mode, so do not compare them with the discrete-mode results in `../../drawer/`. The cache on/off ratios are within one run and are fair.

## Which number to read

With the cache on, frames are uneven: many short ones and some very long. The median lands on either kind, so its ratio swings between repetitions (0.16 to 1.72 in one row). Mean frame time (gesture length divided by frames drawn) and p95 do not have that problem. `caching-table.txt` has all three, from `drawer/caching-table.py`; each `summary.md` has the bench's own median and p95 table.

## Mean frame time, ms, cache on -> off

| Annotations | Gesture       | Intel         | Intel, 4K pixels | NVIDIA         |
| ----------- | ------------- | ------------- | ---------------- | -------------- |
| 100         | pan-fast      | 2.00 -> 1.56  | 8.21 -> 7.91     | 6.82 -> 1.24   |
| 100         | zoom          | 3.22 -> 1.25  | 8.30 -> 5.14     | 17.55 -> 1.10  |
| 500         | pan-fast      | 5.18 -> 2.99  | 10.61 -> 9.48    | 39.97 -> 2.52  |
| 500         | zoom          | 15.87 -> 2.77 | 23.81 -> 6.86    | 83.33 -> 2.48  |
| 500         | pan-magnified | 10.19 -> 2.07 | 21.74 -> 3.49    | 34.05 -> 1.98  |
| 2000        | pan-fast      | 19.52 -> 7.74 | 19.85 -> 13.84   | 139.42 -> 7.50 |
| 2000        | zoom          | 76.92 -> 8.10 | 99.03 -> 12.31   | 285.71 -> 7.63 |

300 annotations, by points per polygon:

| Points | Gesture       | Intel         | NVIDIA        |
| ------ | ------------- | ------------- | ------------- |
| 500    | pan-deep      | 17.66 -> 2.93 | 15.38 -> 3.47 |
| 500    | pan-magnified | 32.22 -> 2.73 | 30.58 -> 3.31 |
| 2000   | pan-deep      | 28.47 -> 6.42 | 17.27 -> 6.36 |
| 2000   | pan-magnified | 56.44 -> 6.20 | 39.38 -> 6.16 |

## Where the cache still wins

- 10 annotations, Intel, panning: p95 is 11-12% higher uncached, 1.80 to 1.99 ms. The mean is 4% lower.
- Detailed outlines, by median only: up to 1.66 (Intel, 2,000 points, pan-fast), where the mean is 0.76 and p95 0.30.
- Overlay sync time (JavaScript only) goes up for detailed outlines when panning, up to 5.7 times on average, but whole frames are still faster.

## Limits

- The Intel runs were hot: median 94-96 C, peak 100 C. On and off alternate within each repetition, so this affects absolute times more than ratios.
- Some tiles still loaded in timed passes, mostly in the 4K run (755 in total). That adds noise there.
- Frame times come from an uncapped browser. On a 60 Hz display anything under 16.7 ms looks the same.

# Decoration bench calibration, December 25, 2026

`apps/bench` on main at a2f4edc (canvas drawer), headless Playwright Chromium, R=7. **The gate's k=3 still holds: keep it.**

| k   | False positives, identical code, R=7 | R=6 subsets | R=5 subsets | +15% `_reposition` cells caught |
| --- | ------------------------------------ | ----------- | ----------- | ------------------------------- |
| 2   | 0                                    | 0%          | 0%          | 19 of 19                        |
| 2.5 | 0                                    | 0%          | 0%          | 19 of 19                        |
| 3   | 0                                    | 0%          | 0%          | 19 of 19                        |
| 3.5 | 0                                    | 0%          | 0%          | 17 of 19                        |
| 4   | 0                                    | 0%          | 0%          | 16 of 19                        |

- At k=3, cell bands on identical code are 5.0-16.9%, and no change exceeds 2.4%.
- `setDecorations` is mostly not flagged in the slowed run. That is expected: only the `_reposition` part of it was slowed, so it moved 3-5%.
- The tightest catches are the static phase of S2 (13.7% against a band of 12.8%) and S5 (15.1% against 13.6%).
- One run of each kind, on one machine.

To repeat: build a second checkout with `decoration-calibrate-a2f4edc/slowdown-15pct.patch` applied (never commit it). In each, run `bench:compare --base a2f4edc --reps 7 --out <folder>`, then `bench:calibrate --aa <folder> --slow <folder>`. Each compare took 32 minutes.
