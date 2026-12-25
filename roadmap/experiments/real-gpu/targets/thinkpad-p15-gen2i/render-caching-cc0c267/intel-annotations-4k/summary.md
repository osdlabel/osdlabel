# Drawer bench: ANGLE (Intel, Mesa Intel(R) UHD Graphics (TGL GT1), OpenGL ES 3.2)

- Browser: 159.0.8154.112, headed, frame rate uncapped (idle frame 0.07 ms)
- GPU asked for: `intel`; WebGL renderer reported: `ANGLE (Intel, Mesa Intel(R) UHD Graphics (TGL GT1), OpenGL ES 3.2)`
- 2D canvas: `enabled`; GPU compositing: `enabled`
- Window 1920x1080 CSS px at device pixel ratio 2
- Image: normal_108.dzi, 45056x35840
- 4 repetitions of 2000 ms per gesture; 0 failed runs

Times are in ms. Each value is the median over repetitions of that repetition's
statistic. `>16.7` and `>33` are totals over all repetitions, with 1 ms of
tolerance. `draw()` and overlay sync are summed over the cells of one frame.
`draw()` is main-thread time only: a GPU-backed 2D canvas records its commands
there and rasterizes later. Compare the drawers by frame time, uncapped.

## WebGL relative to canvas, tiles cached

WebGL divided by canvas, paired within each repetition: mean (range). Below 1
means WebGL is faster.

| Cells | Overlay | Gesture | Frame median | Frame p95 | draw() median |
| --- | --- | --- | --- | --- | --- |
| 1 | on, 0 annotations, caching on | pan-fast | – | – | – |
| 1 | on, 0 annotations, caching on | pan-slow | – | – | – |
| 1 | on, 0 annotations, caching on | zoom | – | – | – |
| 1 | on, 0 annotations, caching on | pan-deep | – | – | – |
| 1 | on, 0 annotations, caching on | pan-magnified | – | – | – |
| 1 | on, 0 annotations, caching off | pan-fast | – | – | – |
| 1 | on, 0 annotations, caching off | pan-slow | – | – | – |
| 1 | on, 0 annotations, caching off | zoom | – | – | – |
| 1 | on, 0 annotations, caching off | pan-deep | – | – | – |
| 1 | on, 0 annotations, caching off | pan-magnified | – | – | – |
| 1 | on, 10 annotations, caching on | pan-fast | – | – | – |
| 1 | on, 10 annotations, caching on | pan-slow | – | – | – |
| 1 | on, 10 annotations, caching on | zoom | – | – | – |
| 1 | on, 10 annotations, caching on | pan-deep | – | – | – |
| 1 | on, 10 annotations, caching on | pan-magnified | – | – | – |
| 1 | on, 10 annotations, caching off | pan-fast | – | – | – |
| 1 | on, 10 annotations, caching off | pan-slow | – | – | – |
| 1 | on, 10 annotations, caching off | zoom | – | – | – |
| 1 | on, 10 annotations, caching off | pan-deep | – | – | – |
| 1 | on, 10 annotations, caching off | pan-magnified | – | – | – |
| 1 | on, 100 annotations, caching on | pan-fast | – | – | – |
| 1 | on, 100 annotations, caching on | pan-slow | – | – | – |
| 1 | on, 100 annotations, caching on | zoom | – | – | – |
| 1 | on, 100 annotations, caching on | pan-deep | – | – | – |
| 1 | on, 100 annotations, caching on | pan-magnified | – | – | – |
| 1 | on, 100 annotations, caching off | pan-fast | – | – | – |
| 1 | on, 100 annotations, caching off | pan-slow | – | – | – |
| 1 | on, 100 annotations, caching off | zoom | – | – | – |
| 1 | on, 100 annotations, caching off | pan-deep | – | – | – |
| 1 | on, 100 annotations, caching off | pan-magnified | – | – | – |
| 1 | on, 500 annotations, caching on | pan-fast | – | – | – |
| 1 | on, 500 annotations, caching on | pan-slow | – | – | – |
| 1 | on, 500 annotations, caching on | zoom | – | – | – |
| 1 | on, 500 annotations, caching on | pan-deep | – | – | – |
| 1 | on, 500 annotations, caching on | pan-magnified | – | – | – |
| 1 | on, 500 annotations, caching off | pan-fast | – | – | – |
| 1 | on, 500 annotations, caching off | pan-slow | – | – | – |
| 1 | on, 500 annotations, caching off | zoom | – | – | – |
| 1 | on, 500 annotations, caching off | pan-deep | – | – | – |
| 1 | on, 500 annotations, caching off | pan-magnified | – | – | – |
| 1 | on, 2000 annotations, caching on | pan-fast | – | – | – |
| 1 | on, 2000 annotations, caching on | pan-slow | – | – | – |
| 1 | on, 2000 annotations, caching on | zoom | – | – | – |
| 1 | on, 2000 annotations, caching on | pan-deep | – | – | – |
| 1 | on, 2000 annotations, caching on | pan-magnified | – | – | – |
| 1 | on, 2000 annotations, caching off | pan-fast | – | – | – |
| 1 | on, 2000 annotations, caching off | pan-slow | – | – | – |
| 1 | on, 2000 annotations, caching off | zoom | – | – | – |
| 1 | on, 2000 annotations, caching off | pan-deep | – | – | – |
| 1 | on, 2000 annotations, caching off | pan-magnified | – | – | – |
| 1 | off | pan-fast | – | – | – |
| 1 | off | pan-slow | – | – | – |
| 1 | off | zoom | – | – | – |
| 1 | off | pan-deep | – | – | – |
| 1 | off | pan-magnified | – | – | – |

## Fabric object caching off relative to on, tiles cached

Off divided by on, paired within each repetition: mean (range). Below 1 means off is faster.

| Cells | Annotations | Gesture | Drawer | Frame median | Frame p95 | overlay sync |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | 0 | pan-fast | canvas | 0.99 (0.96–1.00) | 1.00 (0.97–1.02) | 1.00 (1.00–1.00) |
| 1 | 0 | pan-slow | canvas | 1.00 (0.98–1.02) | 1.00 (0.99–1.00) | 1.00 (1.00–1.00) |
| 1 | 0 | zoom | canvas | 1.00 (0.95–1.05) | 0.99 (0.96–1.02) | 1.00 (1.00–1.00) |
| 1 | 0 | pan-deep | canvas | 1.01 (1.00–1.02) | 0.99 (0.98–1.01) | 1.03 (1.00–1.14) |
| 1 | 0 | pan-magnified | canvas | 1.00 (0.98–1.03) | 1.00 (0.99–1.02) | 1.00 (1.00–1.00) |
| 1 | 10 | pan-fast | canvas | 1.00 (0.98–1.01) | 0.99 (0.98–1.01) | 0.97 (0.86–1.03) |
| 1 | 10 | pan-slow | canvas | 1.00 (0.99–1.02) | 1.00 (0.98–1.01) | 0.97 (0.92–1.03) |
| 1 | 10 | zoom | canvas | 0.85 (0.82–0.88) | 0.99 (0.92–1.04) | 0.22 (0.21–0.24) |
| 1 | 10 | pan-deep | canvas | 0.90 (0.89–0.92) | 0.98 (0.96–1.00) | 1.03 (1.00–1.12) |
| 1 | 10 | pan-magnified | canvas | 0.90 (0.88–0.92) | 0.93 (0.89–0.96) | 0.93 (0.87–1.00) |
| 1 | 100 | pan-fast | canvas | 0.94 (0.91–0.96) | 0.94 (0.92–0.97) | 0.83 (0.53–0.99) |
| 1 | 100 | pan-slow | canvas | 0.94 (0.90–0.97) | 0.95 (0.91–0.97) | 0.84 (0.55–0.98) |
| 1 | 100 | zoom | canvas | 0.53 (0.47–0.56) | 0.83 (0.81–0.88) | 0.16 (0.13–0.19) |
| 1 | 100 | pan-deep | canvas | 0.74 (0.71–0.75) | 0.74 (0.68–0.76) | 0.75 (0.45–0.91) |
| 1 | 100 | pan-magnified | canvas | 0.76 (0.71–0.81) | 0.68 (0.61–0.72) | 0.82 (0.50–1.00) |
| 1 | 500 | pan-fast | canvas | 0.95 (0.91–0.98) | 0.78 (0.75–0.80) | 0.55 (0.52–0.58) |
| 1 | 500 | pan-slow | canvas | 0.93 (0.91–0.94) | 0.75 (0.71–0.80) | 0.54 (0.51–0.58) |
| 1 | 500 | zoom | canvas | 0.29 (0.25–0.30) | 0.27 (0.25–0.29) | 0.10 (0.09–0.11) |
| 1 | 500 | pan-deep | canvas | 0.80 (0.78–0.81) | 0.16 (0.10–0.21) | 0.85 (0.82–0.88) |
| 1 | 500 | pan-magnified | canvas | 0.66 (0.63–0.72) | 0.03 (0.03–0.03) | 0.81 (0.78–0.87) |
| 1 | 2000 | pan-fast | canvas | 0.80 (0.76–0.82) | 0.56 (0.37–0.84) | 0.56 (0.55–0.59) |
| 1 | 2000 | pan-slow | canvas | 0.81 (0.80–0.82) | 0.50 (0.37–0.81) | 0.55 (0.55–0.56) |
| 1 | 2000 | zoom | canvas | 0.14 (0.11–0.18) | 0.10 (0.09–0.12) | 0.07 (0.05–0.09) |
| 1 | 2000 | pan-deep | canvas | 0.70 (0.64–0.77) | 0.09 (0.09–0.10) | 0.58 (0.58–0.59) |
| 1 | 2000 | pan-magnified | canvas | 0.44 (0.39–0.47) | 0.05 (0.04–0.06) | 0.33 (0.19–0.54) |

## Tiles cached

"Tiles loaded" should be 0: anything else means the pass was not fully cached.

| Cells | Overlay | Gesture | Drawer | Frame median | p95 | p99 | >16.7 | >33 | Frames | draw() median | draw() p95 | overlay sync | sync p95 | Cache redraws | Tiles/frame | Tiles loaded | Upload total |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | on, 0 annotations, caching on | pan-fast | canvas | 7.15 | 10.12 | 13.05 | 3 | 0 | 1065 | 4.505 | 6.490 | 0.025 | 0.058 | 0.0 | 300.4 | 0 | 0.0 |
| 1 | on, 0 annotations, caching on | pan-slow | canvas | 7.18 | 10.09 | 13.42 | 0 | 0 | 1065 | 4.623 | 6.370 | 0.025 | 0.058 | 0.0 | 301.3 | 0 | 0.0 |
| 1 | on, 0 annotations, caching on | zoom | canvas | 3.63 | 10.38 | 14.81 | 4 | 0 | 1748 | 0.809 | 6.383 | 0.020 | 0.053 | 0.0 | 174.9 | 22 | 0.0 |
| 1 | on, 0 annotations, caching on | pan-deep | canvas | 2.51 | 3.42 | 3.83 | 6 | 0 | 3463 | 0.288 | 0.395 | 0.020 | 0.030 | 0.0 | 45.3 | 0 | 0.0 |
| 1 | on, 0 annotations, caching on | pan-magnified | canvas | 1.99 | 2.52 | 2.79 | 6 | 0 | 4521 | 0.145 | 0.200 | 0.015 | 0.025 | 0.0 | 14.8 | 0 | 0.0 |
| 1 | on, 0 annotations, caching off | pan-fast | canvas | 7.07 | 10.20 | 13.56 | 2 | 0 | 1069 | 4.513 | 6.410 | 0.025 | 0.055 | 0.0 | 300.3 | 0 | 0.0 |
| 1 | on, 0 annotations, caching off | pan-slow | canvas | 7.22 | 10.07 | 12.85 | 0 | 0 | 1058 | 4.648 | 6.357 | 0.025 | 0.055 | 0.0 | 301.3 | 0 | 0.0 |
| 1 | on, 0 annotations, caching off | zoom | canvas | 3.73 | 10.25 | 14.19 | 3 | 0 | 1776 | 0.775 | 6.430 | 0.020 | 0.050 | 0.0 | 172.2 | 21 | 0.0 |
| 1 | on, 0 annotations, caching off | pan-deep | canvas | 2.55 | 3.42 | 3.79 | 4 | 0 | 3450 | 0.290 | 0.410 | 0.020 | 0.035 | 0.0 | 45.3 | 0 | 0.0 |
| 1 | on, 0 annotations, caching off | pan-magnified | canvas | 1.99 | 2.52 | 2.83 | 3 | 0 | 4531 | 0.140 | 0.198 | 0.015 | 0.025 | 0.0 | 14.8 | 0 | 0.0 |
| 1 | on, 10 annotations, caching on | pan-fast | canvas | 7.26 | 10.22 | 13.75 | 2 | 0 | 1055 | 4.609 | 6.348 | 0.094 | 0.305 | 1.9 | 300.7 | 0 | 0.0 |
| 1 | on, 10 annotations, caching on | pan-slow | canvas | 7.30 | 10.23 | 13.33 | 1 | 0 | 1044 | 4.651 | 6.420 | 0.094 | 0.310 | 1.7 | 301.3 | 0 | 0.0 |
| 1 | on, 10 annotations, caching on | zoom | canvas | 4.45 | 11.11 | 14.84 | 3 | 0 | 1496 | 1.516 | 6.710 | 0.374 | 0.627 | 10.0 | 187.2 | 22 | 0.0 |
| 1 | on, 10 annotations, caching on | pan-deep | canvas | 2.84 | 3.66 | 4.06 | 3 | 0 | 3078 | 0.300 | 0.418 | 0.075 | 0.260 | 3.7 | 45.4 | 0 | 0.0 |
| 1 | on, 10 annotations, caching on | pan-magnified | canvas | 2.34 | 2.78 | 3.04 | 5 | 0 | 3438 | 0.157 | 0.215 | 0.072 | 0.220 | 4.0 | 14.8 | 0 | 0.0 |
| 1 | on, 10 annotations, caching off | pan-fast | canvas | 7.21 | 10.16 | 13.08 | 1 | 0 | 1054 | 4.554 | 6.367 | 0.090 | 0.170 | 0.0 | 300.2 | 0 | 0.0 |
| 1 | on, 10 annotations, caching off | pan-slow | canvas | 7.31 | 10.22 | 13.20 | 2 | 0 | 1038 | 4.650 | 6.365 | 0.091 | 0.182 | 0.0 | 301.1 | 0 | 0.0 |
| 1 | on, 10 annotations, caching off | zoom | canvas | 3.83 | 11.12 | 14.85 | 3 | 0 | 1698 | 0.857 | 6.385 | 0.080 | 0.157 | 0.0 | 174.1 | 23 | 0.0 |
| 1 | on, 10 annotations, caching off | pan-deep | canvas | 2.56 | 3.57 | 3.88 | 2 | 0 | 3357 | 0.288 | 0.408 | 0.075 | 0.110 | 0.0 | 45.3 | 0 | 0.0 |
| 1 | on, 10 annotations, caching off | pan-magnified | canvas | 2.08 | 2.58 | 2.87 | 5 | 0 | 4390 | 0.140 | 0.195 | 0.065 | 0.093 | 0.0 | 14.8 | 0 | 0.0 |
| 1 | on, 100 annotations, caching on | pan-fast | canvas | 8.10 | 11.10 | 13.65 | 0 | 0 | 968 | 4.834 | 6.370 | 0.336 | 1.705 | 18.7 | 300.5 | 0 | 0.0 |
| 1 | on, 100 annotations, caching on | pan-slow | canvas | 8.20 | 10.98 | 13.75 | 1 | 0 | 964 | 4.903 | 6.410 | 0.333 | 1.660 | 18.8 | 301.3 | 0 | 0.0 |
| 1 | on, 100 annotations, caching on | zoom | canvas | 7.84 | 13.02 | 16.54 | 1 | 0 | 948 | 3.051 | 7.115 | 1.828 | 3.635 | 99.6 | 214.1 | 16 | 0.0 |
| 1 | on, 100 annotations, caching on | pan-deep | canvas | 3.81 | 5.31 | 7.03 | 1 | 0 | 1951 | 0.325 | 0.415 | 0.350 | 1.490 | 39.8 | 45.3 | 0 | 0.0 |
| 1 | on, 100 annotations, caching on | pan-magnified | canvas | 3.04 | 4.28 | 9.27 | 12 | 7 | 2185 | 0.172 | 0.217 | 0.310 | 1.363 | 38.9 | 14.8 | 0 | 0.0 |
| 1 | on, 100 annotations, caching off | pan-fast | canvas | 7.69 | 10.44 | 13.34 | 0 | 0 | 1008 | 4.654 | 6.237 | 0.316 | 0.480 | 0.0 | 300.5 | 0 | 0.0 |
| 1 | on, 100 annotations, caching off | pan-slow | canvas | 7.65 | 10.39 | 13.64 | 1 | 0 | 1002 | 4.680 | 6.302 | 0.317 | 0.465 | 0.0 | 301.3 | 0 | 0.0 |
| 1 | on, 100 annotations, caching off | zoom | canvas | 4.27 | 10.67 | 15.31 | 2 | 0 | 1575 | 0.946 | 6.537 | 0.315 | 0.480 | 0.0 | 178.0 | 21 | 0.0 |
| 1 | on, 100 annotations, caching off | pan-deep | canvas | 2.84 | 4.02 | 7.03 | 2 | 0 | 2940 | 0.282 | 0.410 | 0.300 | 0.375 | 0.0 | 45.4 | 0 | 0.0 |
| 1 | on, 100 annotations, caching off | pan-magnified | canvas | 2.37 | 2.99 | 4.15 | 6 | 0 | 3794 | 0.140 | 0.205 | 0.295 | 0.402 | 0.0 | 14.8 | 0 | 0.0 |
| 1 | on, 500 annotations, caching on | pan-fast | canvas | 9.85 | 15.94 | 17.57 | 3 | 0 | 756 | 4.910 | 6.245 | 2.420 | 8.808 | 100.1 | 300.7 | 1 | 0.0 |
| 1 | on, 500 annotations, caching on | pan-slow | canvas | 9.95 | 16.27 | 17.56 | 8 | 0 | 748 | 4.967 | 6.355 | 2.410 | 9.168 | 87.0 | 301.0 | 0 | 0.0 |
| 1 | on, 500 annotations, caching on | zoom | canvas | 22.36 | 46.80 | 60.15 | 186 | 63 | 336 | 3.545 | 8.033 | 13.459 | 41.763 | 494.0 | 255.4 | 7 | 0.0 |
| 1 | on, 500 annotations, caching on | pan-deep | canvas | 5.27 | 32.67 | 91.02 | 101 | 29 | 712 | 0.328 | 0.412 | 1.471 | 24.110 | 175.1 | 45.5 | 0 | 0.0 |
| 1 | on, 500 annotations, caching on | pan-magnified | canvas | 5.49 | 145.00 | 169.26 | 79 | 36 | 395 | 0.195 | 0.250 | 1.542 | 143.280 | 214.7 | 14.5 | 0 | 0.0 |
| 1 | on, 500 annotations, caching off | pan-fast | canvas | 9.36 | 12.51 | 14.38 | 2 | 0 | 843 | 4.812 | 6.152 | 1.324 | 1.738 | 0.0 | 300.6 | 0 | 0.0 |
| 1 | on, 500 annotations, caching off | pan-slow | canvas | 9.19 | 12.20 | 14.57 | 0 | 0 | 844 | 4.904 | 6.125 | 1.319 | 1.747 | 0.0 | 301.2 | 0 | 0.0 |
| 1 | on, 500 annotations, caching off | zoom | canvas | 6.17 | 12.39 | 17.36 | 6 | 0 | 1166 | 1.635 | 6.703 | 1.366 | 1.815 | 0.0 | 189.7 | 16 | 0.0 |
| 1 | on, 500 annotations, caching off | pan-deep | canvas | 4.22 | 5.96 | 9.80 | 4 | 0 | 1916 | 0.285 | 0.440 | 1.263 | 1.580 | 0.0 | 45.4 | 0 | 0.0 |
| 1 | on, 500 annotations, caching off | pan-magnified | canvas | 3.55 | 4.72 | 9.23 | 2 | 0 | 2288 | 0.145 | 0.240 | 1.225 | 1.503 | 0.0 | 14.8 | 0 | 0.0 |
| 1 | on, 2000 annotations, caching on | pan-fast | canvas | 16.58 | 41.31 | 50.61 | 151 | 42 | 403 | 5.545 | 7.298 | 9.400 | 27.640 | 382.5 | 300.6 | 2 | 0.0 |
| 1 | on, 2000 annotations, caching on | pan-slow | canvas | 16.38 | 39.81 | 50.40 | 120 | 32 | 417 | 5.554 | 7.157 | 9.430 | 27.997 | 348.5 | 299.1 | 0 | 0.0 |
| 1 | on, 2000 annotations, caching on | zoom | canvas | 87.23 | 198.46 | 205.65 | 72 | 70 | 82 | 3.422 | 8.755 | 82.799 | 192.950 | 1901.0 | 228.2 | 1 | 0.0 |
| 1 | on, 2000 annotations, caching on | pan-deep | canvas | 12.47 | 149.55 | 167.20 | 59 | 54 | 210 | 0.345 | 0.453 | 8.135 | 143.398 | 667.8 | 44.6 | 0 | 0.0 |
| 1 | on, 2000 annotations, caching on | pan-magnified | canvas | 17.42 | 293.84 | 336.57 | 71 | 44 | 150 | 0.260 | 0.508 | 15.011 | 294.648 | 737.4 | 14.7 | 0 | 0.0 |
| 1 | on, 2000 annotations, caching off | pan-fast | canvas | 13.32 | 23.60 | 31.54 | 48 | 1 | 580 | 4.476 | 5.662 | 5.250 | 6.215 | 0.0 | 300.3 | 1 | 0.0 |
| 1 | on, 2000 annotations, caching off | pan-slow | canvas | 13.32 | 17.99 | 31.79 | 48 | 3 | 581 | 4.586 | 5.643 | 5.239 | 6.073 | 0.0 | 300.5 | 0 | 0.0 |
| 1 | on, 2000 annotations, caching off | zoom | canvas | 11.98 | 18.86 | 33.54 | 45 | 2 | 652 | 2.655 | 7.255 | 5.196 | 6.468 | 0.0 | 210.6 | 11 | 0.0 |
| 1 | on, 2000 annotations, caching off | pan-deep | canvas | 8.64 | 13.25 | 14.15 | 2 | 0 | 895 | 0.295 | 0.453 | 4.726 | 5.475 | 0.0 | 45.3 | 0 | 0.0 |
| 1 | on, 2000 annotations, caching off | pan-magnified | canvas | 7.88 | 12.72 | 13.84 | 1 | 0 | 962 | 0.160 | 0.287 | 4.707 | 5.240 | 0.0 | 14.8 | 0 | 0.0 |
| 1 | off | pan-fast | canvas | 6.69 | 8.29 | 11.59 | 4 | 0 | 1190 | 5.085 | 6.505 | 0.000 | 0.000 | 0.0 | 300.6 | 0 | 0.0 |
| 1 | off | pan-slow | canvas | 6.72 | 8.35 | 11.95 | 2 | 0 | 1178 | 5.089 | 6.497 | 0.000 | 0.000 | 0.0 | 301.4 | 0 | 0.0 |
| 1 | off | zoom | canvas | 3.10 | 9.11 | 13.15 | 0 | 0 | 1962 | 0.815 | 6.530 | 0.000 | 0.000 | 0.0 | 170.7 | 24 | 0.0 |
| 1 | off | pan-deep | canvas | 1.99 | 2.47 | 2.77 | 4 | 0 | 4066 | 0.298 | 0.405 | 0.000 | 0.000 | 0.0 | 45.3 | 0 | 0.0 |
| 1 | off | pan-magnified | canvas | 1.45 | 1.80 | 2.04 | 3 | 0 | 5324 | 0.148 | 0.207 | 0.000 | 0.000 | 0.0 | 14.8 | 0 | 0.0 |

## Cold: first visit, tiles loading while moving

| Cells | Overlay | Gesture | Drawer | Frame median | p95 | p99 | >16.7 | >33 | Frames | draw() median | draw() p95 | overlay sync | sync p95 | Cache redraws | Tiles/frame | Tiles loaded | Upload total |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | on, 0 annotations, caching on | zoom-in | canvas | 3.49 | 6.79 | 17.64 | 7 | 0 | 1209 | 1.105 | 3.085 | 0.040 | 0.085 | 0.0 | 121.5 | 131 | 0.0 |
| 1 | on, 0 annotations, caching on | pan-fast | canvas | 6.63 | 9.30 | 14.91 | 1 | 0 | 1213 | 2.880 | 4.465 | 0.040 | 0.090 | 0.0 | 249.8 | 296 | 0.0 |
| 1 | on, 0 annotations, caching off | zoom-in | canvas | 3.53 | 6.86 | 17.69 | 11 | 0 | 1200 | 1.100 | 3.040 | 0.040 | 0.085 | 0.0 | 121.4 | 129 | 0.0 |
| 1 | on, 0 annotations, caching off | pan-fast | canvas | 6.71 | 9.48 | 15.20 | 4 | 0 | 1206 | 2.874 | 4.545 | 0.040 | 0.095 | 0.0 | 249.7 | 294 | 0.0 |
| 1 | on, 10 annotations, caching on | zoom-in | canvas | 4.07 | 7.02 | 17.71 | 10 | 0 | 1047 | 1.144 | 3.210 | 0.375 | 0.690 | 9.8 | 124.5 | 122 | 0.0 |
| 1 | on, 10 annotations, caching on | pan-fast | canvas | 6.71 | 9.34 | 16.72 | 4 | 0 | 1197 | 2.811 | 4.525 | 0.115 | 0.345 | 2.0 | 248.6 | 292 | 0.0 |
| 1 | on, 10 annotations, caching off | zoom-in | canvas | 3.64 | 6.84 | 17.70 | 11 | 0 | 1174 | 1.115 | 3.078 | 0.115 | 0.215 | 0.0 | 122.1 | 128 | 0.0 |
| 1 | on, 10 annotations, caching off | pan-fast | canvas | 6.80 | 9.41 | 17.05 | 2 | 0 | 1194 | 2.822 | 4.542 | 0.113 | 0.233 | 0.0 | 249.1 | 291 | 0.0 |
| 1 | on, 100 annotations, caching on | zoom-in | canvas | 6.27 | 14.21 | 17.68 | 6 | 0 | 694 | 1.134 | 3.775 | 1.740 | 3.600 | 97.7 | 125.9 | 87 | 0.0 |
| 1 | on, 100 annotations, caching on | pan-fast | canvas | 7.37 | 10.46 | 17.02 | 2 | 0 | 1087 | 2.890 | 4.505 | 0.411 | 1.888 | 18.6 | 244.4 | 267 | 0.0 |
| 1 | on, 100 annotations, caching off | zoom-in | canvas | 4.02 | 7.80 | 17.69 | 9 | 0 | 1053 | 1.082 | 3.252 | 0.390 | 0.637 | 0.0 | 121.3 | 113 | 0.0 |
| 1 | on, 100 annotations, caching off | pan-fast | canvas | 7.08 | 9.76 | 16.42 | 1 | 0 | 1141 | 2.817 | 4.475 | 0.368 | 0.570 | 0.0 | 247.7 | 279 | 0.0 |
| 1 | on, 500 annotations, caching on | zoom-in | canvas | 12.35 | 24.73 | 34.00 | 43 | 2 | 346 | 1.162 | 3.792 | 7.631 | 19.105 | 476.9 | 129.0 | 39 | 0.0 |
| 1 | on, 500 annotations, caching on | pan-fast | canvas | 8.99 | 15.29 | 17.46 | 6 | 0 | 841 | 2.874 | 4.210 | 2.600 | 8.665 | 85.3 | 238.2 | 207 | 0.0 |
| 1 | on, 500 annotations, caching off | zoom-in | canvas | 5.61 | 12.59 | 17.74 | 10 | 0 | 780 | 1.094 | 3.237 | 1.479 | 2.102 | 0.0 | 122.7 | 85 | 0.0 |
| 1 | on, 500 annotations, caching off | pan-fast | canvas | 8.22 | 11.68 | 15.16 | 1 | 0 | 955 | 2.666 | 4.425 | 1.485 | 2.008 | 0.0 | 240.5 | 234 | 0.0 |
| 1 | on, 2000 annotations, caching on | zoom-in | canvas | 31.44 | 87.46 | 101.32 | 112 | 41 | 150 | 1.098 | 5.205 | 27.754 | 90.432 | 1786.6 | 138.0 | 10 | 0.0 |
| 1 | on, 2000 annotations, caching on | pan-fast | canvas | 15.13 | 48.55 | 220.87 | 94 | 47 | 383 | 3.186 | 4.820 | 8.572 | 30.793 | 445.8 | 225.5 | 90 | 0.0 |
| 1 | on, 2000 annotations, caching off | zoom-in | canvas | 10.49 | 17.58 | 17.76 | 11 | 0 | 444 | 1.110 | 3.380 | 5.187 | 6.972 | 0.0 | 122.6 | 48 | 0.0 |
| 1 | on, 2000 annotations, caching off | pan-fast | canvas | 12.36 | 17.16 | 30.18 | 18 | 0 | 619 | 2.224 | 3.682 | 5.489 | 7.213 | 0.0 | 227.9 | 151 | 0.0 |
| 1 | off | zoom-in | canvas | 3.35 | 6.19 | 17.67 | 13 | 0 | 1283 | 1.111 | 3.193 | 0.000 | 0.000 | 0.0 | 122.1 | 135 | 0.0 |
| 1 | off | pan-fast | canvas | 5.97 | 7.86 | 15.12 | 1 | 0 | 1318 | 3.233 | 4.742 | 0.000 | 0.000 | 0.0 | 253.4 | 318 | 0.0 |

## End of zoom to fully loaded

Median over repetitions, until every cell reports fully loaded. First visit to each level.

| Cells | Overlay | Stop | Screen px per image px | Canvas | WebGL |
| --- | --- | --- | --- | --- | --- |
| 1 | on, 0 annotations, caching on | 1 | 0.072 | 2684 | – |
| 1 | on, 0 annotations, caching on | 2 | 0.174 | 1548 | – |
| 1 | on, 0 annotations, caching on | 3 | 0.417 | 845 | – |
| 1 | on, 0 annotations, caching on | 4 | 1.000 | 3 | – |
| 1 | on, 0 annotations, caching off | 1 | 0.072 | 2687 | – |
| 1 | on, 0 annotations, caching off | 2 | 0.174 | 1561 | – |
| 1 | on, 0 annotations, caching off | 3 | 0.417 | 842 | – |
| 1 | on, 0 annotations, caching off | 4 | 1.000 | 3 | – |
| 1 | on, 10 annotations, caching on | 1 | 0.072 | 2689 | – |
| 1 | on, 10 annotations, caching on | 2 | 0.174 | 1568 | – |
| 1 | on, 10 annotations, caching on | 3 | 0.417 | 848 | – |
| 1 | on, 10 annotations, caching on | 4 | 1.000 | 5 | – |
| 1 | on, 10 annotations, caching off | 1 | 0.072 | 2683 | – |
| 1 | on, 10 annotations, caching off | 2 | 0.174 | 1547 | – |
| 1 | on, 10 annotations, caching off | 3 | 0.417 | 830 | – |
| 1 | on, 10 annotations, caching off | 4 | 1.000 | 4 | – |
| 1 | on, 100 annotations, caching on | 1 | 0.072 | 2746 | – |
| 1 | on, 100 annotations, caching on | 2 | 0.174 | 1600 | – |
| 1 | on, 100 annotations, caching on | 3 | 0.417 | 901 | – |
| 1 | on, 100 annotations, caching on | 4 | 1.000 | 8 | – |
| 1 | on, 100 annotations, caching off | 1 | 0.072 | 2687 | – |
| 1 | on, 100 annotations, caching off | 2 | 0.174 | 1580 | – |
| 1 | on, 100 annotations, caching off | 3 | 0.417 | 850 | – |
| 1 | on, 100 annotations, caching off | 4 | 1.000 | 4 | – |
| 1 | on, 500 annotations, caching on | 1 | 0.072 | 2932 | – |
| 1 | on, 500 annotations, caching on | 2 | 0.174 | 1716 | – |
| 1 | on, 500 annotations, caching on | 3 | 0.417 | 821 | – |
| 1 | on, 500 annotations, caching on | 4 | 1.000 | 22 | – |
| 1 | on, 500 annotations, caching off | 1 | 0.072 | 2777 | – |
| 1 | on, 500 annotations, caching off | 2 | 0.174 | 1575 | – |
| 1 | on, 500 annotations, caching off | 3 | 0.417 | 881 | – |
| 1 | on, 500 annotations, caching off | 4 | 1.000 | 6 | – |
| 1 | on, 2000 annotations, caching on | 1 | 0.072 | 3427 | – |
| 1 | on, 2000 annotations, caching on | 2 | 0.174 | 1956 | – |
| 1 | on, 2000 annotations, caching on | 3 | 0.417 | 1030 | – |
| 1 | on, 2000 annotations, caching on | 4 | 1.000 | 260 | – |
| 1 | on, 2000 annotations, caching off | 1 | 0.072 | 2918 | – |
| 1 | on, 2000 annotations, caching off | 2 | 0.174 | 1694 | – |
| 1 | on, 2000 annotations, caching off | 3 | 0.417 | 967 | – |
| 1 | on, 2000 annotations, caching off | 4 | 1.000 | 15 | – |
| 1 | off | 1 | 0.072 | 2655 | – |
| 1 | off | 2 | 0.174 | 1550 | – |
| 1 | off | 3 | 0.417 | 821 | – |
| 1 | off | 4 | 1.000 | 3 | – |
