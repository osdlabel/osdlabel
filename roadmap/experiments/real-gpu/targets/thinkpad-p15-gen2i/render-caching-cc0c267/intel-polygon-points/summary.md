# Drawer bench: ANGLE (Intel, Mesa Intel(R) UHD Graphics (TGL GT1), OpenGL ES 3.2)

- Browser: 159.0.8154.112, headed, frame rate uncapped (idle frame 0.07 ms)
- GPU asked for: `intel`; WebGL renderer reported: `ANGLE (Intel, Mesa Intel(R) UHD Graphics (TGL GT1), OpenGL ES 3.2)`
- 2D canvas: `enabled`; GPU compositing: `enabled`
- Window 1600x900 CSS px at device pixel ratio 1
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
| 1 | on, 300 annotations, 20-point polygons, caching on | pan-fast | – | – | – |
| 1 | on, 300 annotations, 20-point polygons, caching on | pan-slow | – | – | – |
| 1 | on, 300 annotations, 20-point polygons, caching on | zoom | – | – | – |
| 1 | on, 300 annotations, 20-point polygons, caching on | pan-deep | – | – | – |
| 1 | on, 300 annotations, 20-point polygons, caching on | pan-magnified | – | – | – |
| 1 | on, 300 annotations, 20-point polygons, caching off | pan-fast | – | – | – |
| 1 | on, 300 annotations, 20-point polygons, caching off | pan-slow | – | – | – |
| 1 | on, 300 annotations, 20-point polygons, caching off | zoom | – | – | – |
| 1 | on, 300 annotations, 20-point polygons, caching off | pan-deep | – | – | – |
| 1 | on, 300 annotations, 20-point polygons, caching off | pan-magnified | – | – | – |
| 1 | on, 300 annotations, 500-point polygons, caching on | pan-fast | – | – | – |
| 1 | on, 300 annotations, 500-point polygons, caching on | pan-slow | – | – | – |
| 1 | on, 300 annotations, 500-point polygons, caching on | zoom | – | – | – |
| 1 | on, 300 annotations, 500-point polygons, caching on | pan-deep | – | – | – |
| 1 | on, 300 annotations, 500-point polygons, caching on | pan-magnified | – | – | – |
| 1 | on, 300 annotations, 500-point polygons, caching off | pan-fast | – | – | – |
| 1 | on, 300 annotations, 500-point polygons, caching off | pan-slow | – | – | – |
| 1 | on, 300 annotations, 500-point polygons, caching off | zoom | – | – | – |
| 1 | on, 300 annotations, 500-point polygons, caching off | pan-deep | – | – | – |
| 1 | on, 300 annotations, 500-point polygons, caching off | pan-magnified | – | – | – |
| 1 | on, 300 annotations, 2000-point polygons, caching on | pan-fast | – | – | – |
| 1 | on, 300 annotations, 2000-point polygons, caching on | pan-slow | – | – | – |
| 1 | on, 300 annotations, 2000-point polygons, caching on | zoom | – | – | – |
| 1 | on, 300 annotations, 2000-point polygons, caching on | pan-deep | – | – | – |
| 1 | on, 300 annotations, 2000-point polygons, caching on | pan-magnified | – | – | – |
| 1 | on, 300 annotations, 2000-point polygons, caching off | pan-fast | – | – | – |
| 1 | on, 300 annotations, 2000-point polygons, caching off | pan-slow | – | – | – |
| 1 | on, 300 annotations, 2000-point polygons, caching off | zoom | – | – | – |
| 1 | on, 300 annotations, 2000-point polygons, caching off | pan-deep | – | – | – |
| 1 | on, 300 annotations, 2000-point polygons, caching off | pan-magnified | – | – | – |

## Fabric object caching off relative to on, tiles cached

Off divided by on, paired within each repetition: mean (range). Below 1 means off is faster.

| Cells | Annotations | Gesture | Drawer | Frame median | Frame p95 | overlay sync |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | 300, 20-point polygons | pan-fast | canvas | 0.80 (0.76–0.85) | 0.47 (0.45–0.49) | 0.91 (0.87–0.94) |
| 1 | 300, 20-point polygons | pan-slow | canvas | 0.56 (0.50–0.75) | 0.48 (0.46–0.49) | 0.47 (0.26–0.88) |
| 1 | 300, 20-point polygons | zoom | canvas | 0.23 (0.23–0.24) | 0.14 (0.14–0.15) | 0.12 (0.12–0.12) |
| 1 | 300, 20-point polygons | pan-deep | canvas | 0.83 (0.81–0.84) | 0.18 (0.17–0.18) | 0.97 (0.95–0.99) |
| 1 | 300, 20-point polygons | pan-magnified | canvas | 0.64 (0.63–0.64) | 0.12 (0.11–0.13) | 0.84 (0.82–0.85) |
| 1 | 300, 500-point polygons | pan-fast | canvas | 1.44 (1.03–1.77) | 0.20 (0.17–0.23) | 1.95 (0.96–2.60) |
| 1 | 300, 500-point polygons | pan-slow | canvas | 1.15 (0.96–1.54) | 0.16 (0.13–0.23) | 1.80 (0.92–2.38) |
| 1 | 300, 500-point polygons | zoom | canvas | 0.19 (0.17–0.21) | 0.13 (0.12–0.13) | 0.11 (0.10–0.13) |
| 1 | 300, 500-point polygons | pan-deep | canvas | 0.41 (0.24–1.00) | 0.06 (0.04–0.07) | 1.87 (0.87–2.55) |
| 1 | 300, 500-point polygons | pan-magnified | canvas | 0.42 (0.16–1.72) | 0.03 (0.02–0.03) | 1.83 (0.82–2.99) |
| 1 | 300, 2000-point polygons | pan-fast | canvas | 1.66 (0.73–2.83) | 0.30 (0.29–0.32) | 5.03 (2.72–6.60) |
| 1 | 300, 2000-point polygons | pan-slow | canvas | 0.79 (0.72–0.91) | 0.30 (0.27–0.31) | 2.86 (0.69–6.51) |
| 1 | 300, 2000-point polygons | zoom | canvas | 0.27 (0.26–0.28) | 0.18 (0.17–0.19) | 0.23 (0.22–0.25) |
| 1 | 300, 2000-point polygons | pan-deep | canvas | 1.19 (0.59–2.98) | 0.08 (0.08–0.08) | 5.68 (2.72–7.63) |
| 1 | 300, 2000-point polygons | pan-magnified | canvas | 0.35 (0.23–0.45) | 0.04 (0.04–0.05) | 2.77 (0.23–6.47) |

## Tiles cached

"Tiles loaded" should be 0: anything else means the pass was not fully cached.

| Cells | Overlay | Gesture | Drawer | Frame median | p95 | p99 | >16.7 | >33 | Frames | draw() median | draw() p95 | overlay sync | sync p95 | Cache redraws | Tiles/frame | Tiles loaded | Upload total |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | on, 300 annotations, 20-point polygons, caching on | pan-fast | canvas | 2.69 | 5.78 | 7.94 | 2 | 0 | 2324 | 0.357 | 0.468 | 0.843 | 3.705 | 121.2 | 72.4 | 0 | 0.0 |
| 1 | on, 300 annotations, 20-point polygons, caching on | pan-slow | canvas | 4.07 | 5.72 | 10.26 | 4 | 0 | 2200 | 0.357 | 0.460 | 1.902 | 3.668 | 148.6 | 71.4 | 0 | 0.0 |
| 1 | on, 300 annotations, 20-point polygons, caching on | zoom | canvas | 7.53 | 21.30 | 24.81 | 64 | 0 | 851 | 0.244 | 0.602 | 6.112 | 19.910 | 298.6 | 54.7 | 1 | 0.0 |
| 1 | on, 300 annotations, 20-point polygons, caching on | pan-deep | canvas | 1.80 | 11.94 | 13.27 | 0 | 0 | 1850 | 0.168 | 0.232 | 0.697 | 10.232 | 112.9 | 32.7 | 0 | 0.0 |
| 1 | on, 300 annotations, 20-point polygons, caching on | pan-magnified | canvas | 2.01 | 14.49 | 55.43 | 28 | 27 | 1378 | 0.133 | 0.188 | 0.798 | 12.488 | 116.6 | 11.0 | 0 | 0.0 |
| 1 | on, 300 annotations, 20-point polygons, caching off | pan-fast | canvas | 2.12 | 2.71 | 7.23 | 2 | 0 | 3538 | 0.357 | 0.453 | 0.768 | 0.867 | 0.0 | 72.5 | 0 | 0.0 |
| 1 | on, 300 annotations, 20-point polygons, caching off | pan-slow | canvas | 2.11 | 2.71 | 7.21 | 4 | 0 | 3556 | 0.357 | 0.453 | 0.765 | 0.873 | 0.0 | 71.6 | 0 | 0.0 |
| 1 | on, 300 annotations, 20-point polygons, caching off | zoom | canvas | 1.77 | 3.09 | 7.37 | 2 | 0 | 3964 | 0.202 | 0.560 | 0.738 | 0.860 | 0.0 | 52.0 | 4 | 0.0 |
| 1 | on, 300 annotations, 20-point polygons, caching off | pan-deep | canvas | 1.49 | 2.14 | 6.72 | 1 | 0 | 4776 | 0.150 | 0.215 | 0.675 | 0.765 | 0.0 | 32.9 | 0 | 0.0 |
| 1 | on, 300 annotations, 20-point polygons, caching off | pan-magnified | canvas | 1.28 | 1.72 | 6.64 | 2 | 0 | 5572 | 0.080 | 0.120 | 0.670 | 0.752 | 0.0 | 11.1 | 0 | 0.0 |
| 1 | on, 300 annotations, 500-point polygons, caching on | pan-fast | canvas | 2.36 | 20.07 | 30.96 | 114 | 0 | 1108 | 0.345 | 0.442 | 0.795 | 16.145 | 115.7 | 72.4 | 0 | 0.0 |
| 1 | on, 300 annotations, 500-point polygons, caching on | pan-slow | canvas | 3.33 | 27.16 | 34.08 | 140 | 7 | 917 | 0.348 | 0.443 | 0.875 | 16.265 | 142.4 | 71.3 | 0 | 0.0 |
| 1 | on, 300 annotations, 500-point polygons, caching on | zoom | canvas | 18.36 | 63.61 | 72.57 | 156 | 93 | 293 | 0.246 | 0.620 | 16.534 | 60.080 | 295.9 | 54.0 | 0 | 0.0 |
| 1 | on, 300 annotations, 500-point polygons, caching on | pan-deep | canvas | 8.54 | 60.99 | 77.01 | 163 | 108 | 460 | 0.178 | 0.260 | 0.749 | 47.715 | 111.5 | 32.5 | 0 | 0.0 |
| 1 | on, 300 annotations, 500-point polygons, caching on | pan-magnified | canvas | 8.05 | 115.49 | 155.33 | 90 | 86 | 263 | 0.120 | 0.782 | 0.815 | 82.790 | 119.3 | 11.0 | 0 | 0.0 |
| 1 | on, 300 annotations, 500-point polygons, caching off | pan-fast | canvas | 3.59 | 4.08 | 8.54 | 4 | 0 | 2144 | 0.387 | 0.470 | 1.915 | 2.080 | 0.0 | 72.5 | 0 | 0.0 |
| 1 | on, 300 annotations, 500-point polygons, caching off | pan-slow | canvas | 3.61 | 4.04 | 8.40 | 4 | 0 | 2145 | 0.385 | 0.457 | 1.918 | 2.065 | 0.0 | 71.5 | 0 | 0.0 |
| 1 | on, 300 annotations, 500-point polygons, caching off | zoom | canvas | 3.45 | 8.01 | 13.09 | 2 | 0 | 2057 | 0.235 | 0.590 | 1.895 | 2.105 | 0.0 | 54.1 | 3 | 0.0 |
| 1 | on, 300 annotations, 500-point polygons, caching off | pan-deep | canvas | 2.75 | 3.49 | 7.86 | 5 | 0 | 2719 | 0.158 | 0.235 | 1.742 | 1.870 | 0.0 | 32.8 | 0 | 0.0 |
| 1 | on, 300 annotations, 500-point polygons, caching off | pan-magnified | canvas | 2.59 | 3.16 | 7.66 | 4 | 0 | 2935 | 0.090 | 0.140 | 1.745 | 1.920 | 0.0 | 11.1 | 0 | 0.0 |
| 1 | on, 300 annotations, 2000-point polygons, caching on | pan-fast | canvas | 3.67 | 26.47 | 32.95 | 240 | 5 | 833 | 0.345 | 0.455 | 0.869 | 24.617 | 110.4 | 72.6 | 0 | 0.0 |
| 1 | on, 300 annotations, 2000-point polygons, caching on | pan-slow | canvas | 9.43 | 26.45 | 29.32 | 275 | 0 | 666 | 0.345 | 0.435 | 1.468 | 24.902 | 142.3 | 72.1 | 0 | 0.0 |
| 1 | on, 300 annotations, 2000-point polygons, caching on | zoom | canvas | 25.95 | 100.22 | 109.59 | 179 | 58 | 217 | 0.235 | 0.610 | 23.693 | 93.053 | 294.2 | 52.2 | 0 | 0.0 |
| 1 | on, 300 annotations, 2000-point polygons, caching on | pan-deep | canvas | 6.80 | 87.14 | 98.59 | 95 | 95 | 288 | 0.171 | 0.250 | 0.695 | 88.115 | 106.4 | 32.0 | 0 | 0.0 |
| 1 | on, 300 annotations, 2000-point polygons, caching on | pan-magnified | canvas | 15.72 | 146.17 | 159.49 | 62 | 58 | 140 | 0.131 | 0.205 | 0.778 | 151.407 | 131.0 | 10.9 | 0 | 0.0 |
| 1 | on, 300 annotations, 2000-point polygons, caching off | pan-fast | canvas | 7.10 | 8.07 | 12.05 | 0 | 0 | 1094 | 0.393 | 0.520 | 5.213 | 5.607 | 0.0 | 72.4 | 0 | 0.0 |
| 1 | on, 300 annotations, 2000-point polygons, caching off | pan-slow | canvas | 7.23 | 7.91 | 12.13 | 3 | 0 | 1083 | 0.393 | 0.508 | 5.260 | 5.658 | 0.0 | 71.5 | 0 | 0.0 |
| 1 | on, 300 annotations, 2000-point polygons, caching off | zoom | canvas | 6.85 | 17.59 | 26.82 | 44 | 0 | 980 | 0.273 | 0.630 | 5.274 | 6.260 | 0.0 | 55.1 | 2 | 0.0 |
| 1 | on, 300 annotations, 2000-point polygons, caching off | pan-deep | canvas | 6.23 | 6.89 | 11.04 | 2 | 0 | 1241 | 0.178 | 0.245 | 4.865 | 5.067 | 0.0 | 32.8 | 0 | 0.0 |
| 1 | on, 300 annotations, 2000-point polygons, caching off | pan-magnified | canvas | 6.01 | 6.68 | 10.68 | 5 | 0 | 1290 | 0.117 | 0.165 | 4.874 | 5.150 | 0.0 | 11.1 | 0 | 0.0 |

## Cold: first visit, tiles loading while moving

| Cells | Overlay | Gesture | Drawer | Frame median | p95 | p99 | >16.7 | >33 | Frames | draw() median | draw() p95 | overlay sync | sync p95 | Cache redraws | Tiles/frame | Tiles loaded | Upload total |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | on, 300 annotations, 20-point polygons, caching on | zoom-in | canvas | 5.54 | 10.89 | 17.55 | 1 | 0 | 779 | 0.354 | 0.825 | 3.879 | 6.707 | 293.9 | 39.4 | 99 | 0.0 |
| 1 | on, 300 annotations, 20-point polygons, caching on | pan-fast | canvas | 3.54 | 7.81 | 15.62 | 2 | 1 | 1935 | 0.406 | 1.178 | 0.943 | 4.238 | 120.8 | 80.6 | 203 | 0.0 |
| 1 | on, 300 annotations, 20-point polygons, caching off | zoom-in | canvas | 2.05 | 3.55 | 17.57 | 10 | 0 | 1962 | 0.235 | 0.777 | 0.807 | 1.160 | 0.0 | 45.0 | 186 | 0.0 |
| 1 | on, 300 annotations, 20-point polygons, caching off | pan-fast | canvas | 2.35 | 3.96 | 7.53 | 3 | 0 | 3056 | 0.380 | 0.998 | 0.790 | 0.993 | 0.0 | 77.8 | 204 | 0.0 |
| 1 | on, 300 annotations, 500-point polygons, caching on | zoom-in | canvas | 7.23 | 27.33 | 33.39 | 68 | 3 | 448 | 0.277 | 0.705 | 5.497 | 20.880 | 289.4 | 38.5 | 42 | 0.0 |
| 1 | on, 300 annotations, 500-point polygons, caching on | pan-fast | canvas | 3.89 | 35.85 | 62.97 | 144 | 46 | 820 | 0.445 | 1.127 | 0.974 | 17.930 | 111.3 | 75.6 | 138 | 0.0 |
| 1 | on, 300 annotations, 500-point polygons, caching off | zoom-in | canvas | 3.62 | 6.94 | 17.55 | 7 | 0 | 1170 | 0.298 | 0.845 | 2.029 | 2.418 | 0.0 | 42.6 | 142 | 0.0 |
| 1 | on, 300 annotations, 500-point polygons, caching off | pan-fast | canvas | 3.94 | 5.37 | 9.86 | 2 | 0 | 1892 | 0.428 | 1.035 | 1.963 | 2.172 | 0.0 | 80.6 | 202 | 0.0 |
| 1 | on, 300 annotations, 2000-point polygons, caching on | zoom-in | canvas | 17.26 | 33.91 | 84.65 | 107 | 12 | 273 | 0.259 | 0.672 | 15.972 | 34.995 | 282.4 | 36.6 | 19 | 0.0 |
| 1 | on, 300 annotations, 2000-point polygons, caching on | pan-fast | canvas | 4.48 | 28.53 | 81.82 | 220 | 16 | 691 | 0.572 | 1.118 | 0.930 | 25.300 | 110.3 | 73.9 | 131 | 0.0 |
| 1 | on, 300 annotations, 2000-point polygons, caching off | zoom-in | canvas | 7.46 | 17.57 | 26.13 | 17 | 0 | 554 | 0.386 | 0.990 | 5.444 | 6.600 | 0.0 | 37.6 | 71 | 0.0 |
| 1 | on, 300 annotations, 2000-point polygons, caching off | pan-fast | canvas | 7.98 | 8.97 | 12.71 | 3 | 0 | 989 | 0.691 | 1.105 | 5.366 | 5.810 | 0.0 | 79.9 | 179 | 0.0 |

## End of zoom to fully loaded

Median over repetitions, until every cell reports fully loaded. First visit to each level.

| Cells | Overlay | Stop | Screen px per image px | Canvas | WebGL |
| --- | --- | --- | --- | --- | --- |
| 1 | on, 300 annotations, 20-point polygons, caching on | 1 | 0.063 | 260 | – |
| 1 | on, 300 annotations, 20-point polygons, caching on | 2 | 0.158 | 104 | – |
| 1 | on, 300 annotations, 20-point polygons, caching on | 3 | 0.398 | 51 | – |
| 1 | on, 300 annotations, 20-point polygons, caching on | 4 | 1.000 | 26 | – |
| 1 | on, 300 annotations, 20-point polygons, caching off | 1 | 0.063 | 227 | – |
| 1 | on, 300 annotations, 20-point polygons, caching off | 2 | 0.158 | 98 | – |
| 1 | on, 300 annotations, 20-point polygons, caching off | 3 | 0.398 | 11 | – |
| 1 | on, 300 annotations, 20-point polygons, caching off | 4 | 1.000 | 3 | – |
| 1 | on, 300 annotations, 500-point polygons, caching on | 1 | 0.063 | 217 | – |
| 1 | on, 300 annotations, 500-point polygons, caching on | 2 | 0.158 | 139 | – |
| 1 | on, 300 annotations, 500-point polygons, caching on | 3 | 0.398 | 72 | – |
| 1 | on, 300 annotations, 500-point polygons, caching on | 4 | 1.000 | 73 | – |
| 1 | on, 300 annotations, 500-point polygons, caching off | 1 | 0.063 | 244 | – |
| 1 | on, 300 annotations, 500-point polygons, caching off | 2 | 0.158 | 114 | – |
| 1 | on, 300 annotations, 500-point polygons, caching off | 3 | 0.398 | 30 | – |
| 1 | on, 300 annotations, 500-point polygons, caching off | 4 | 1.000 | 6 | – |
| 1 | on, 300 annotations, 2000-point polygons, caching on | 1 | 0.063 | 294 | – |
| 1 | on, 300 annotations, 2000-point polygons, caching on | 2 | 0.158 | 143 | – |
| 1 | on, 300 annotations, 2000-point polygons, caching on | 3 | 0.398 | 80 | – |
| 1 | on, 300 annotations, 2000-point polygons, caching on | 4 | 1.000 | 123 | – |
| 1 | on, 300 annotations, 2000-point polygons, caching off | 1 | 0.063 | 292 | – |
| 1 | on, 300 annotations, 2000-point polygons, caching off | 2 | 0.158 | 141 | – |
| 1 | on, 300 annotations, 2000-point polygons, caching off | 3 | 0.398 | 62 | – |
| 1 | on, 300 annotations, 2000-point polygons, caching off | 4 | 1.000 | 18 | – |
