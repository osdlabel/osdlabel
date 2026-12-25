# Drawer bench: ANGLE (NVIDIA Corporation, NVIDIA RTX A2000 Laptop GPU/PCIe/SSE2, OpenGL ES 3.2)

- Browser: 159.0.8154.112, headed, frame rate uncapped (idle frame 0.07 ms)
- GPU asked for: `nvidia`; WebGL renderer reported: `ANGLE (NVIDIA Corporation, NVIDIA RTX A2000 Laptop GPU/PCIe/SSE2, OpenGL ES 3.2)`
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
| 1 | 300, 20-point polygons | pan-fast | canvas | 0.20 (0.13–0.43) | 0.04 (0.04–0.05) | 1.16 (1.12–1.24) |
| 1 | 300, 20-point polygons | pan-slow | canvas | 0.10 (0.05–0.14) | 0.03 (0.03–0.04) | 0.37 (0.02–1.09) |
| 1 | 300, 20-point polygons | zoom | canvas | 0.03 (0.03–0.03) | 0.03 (0.03–0.03) | 0.01 (0.01–0.01) |
| 1 | 300, 20-point polygons | pan-deep | canvas | 0.35 (0.11–0.97) | 0.03 (0.03–0.04) | 1.24 (1.16–1.30) |
| 1 | 300, 20-point polygons | pan-magnified | canvas | 0.41 (0.18–0.75) | 0.02 (0.02–0.02) | 1.24 (1.11–1.38) |
| 1 | 300, 500-point polygons | pan-fast | canvas | 0.40 (0.17–1.19) | 0.07 (0.05–0.09) | 3.69 (2.78–5.13) |
| 1 | 300, 500-point polygons | pan-slow | canvas | 0.21 (0.16–0.26) | 0.08 (0.06–0.10) | 1.04 (0.30–3.77) |
| 1 | 300, 500-point polygons | zoom | canvas | 0.07 (0.06–0.09) | 0.05 (0.04–0.06) | 0.06 (0.04–0.09) |
| 1 | 300, 500-point polygons | pan-deep | canvas | 0.37 (0.24–0.49) | 0.07 (0.06–0.09) | 4.29 (3.19–6.13) |
| 1 | 300, 500-point polygons | pan-magnified | canvas | 0.43 (0.16–2.14) | 0.03 (0.02–0.05) | 3.91 (2.83–5.38) |
| 1 | 300, 2000-point polygons | pan-fast | canvas | 0.59 (0.42–0.80) | 0.14 (0.14–0.15) | 4.50 (2.67–7.80) |
| 1 | 300, 2000-point polygons | pan-slow | canvas | 0.39 (0.20–0.51) | 0.14 (0.12–0.15) | 2.14 (0.15–7.68) |
| 1 | 300, 2000-point polygons | zoom | canvas | 0.12 (0.11–0.12) | 0.23 (0.17–0.27) | 0.10 (0.10–0.10) |
| 1 | 300, 2000-point polygons | pan-deep | canvas | 0.91 (0.35–3.88) | 0.14 (0.12–0.15) | 3.19 (0.48–8.93) |
| 1 | 300, 2000-point polygons | pan-magnified | canvas | 0.52 (0.12–2.43) | 0.07 (0.07–0.08) | 0.75 (0.06–3.00) |

## Tiles cached

"Tiles loaded" should be 0: anything else means the pass was not fully cached.

| Cells | Overlay | Gesture | Drawer | Frame median | p95 | p99 | >16.7 | >33 | Frames | draw() median | draw() p95 | overlay sync | sync p95 | Cache redraws | Tiles/frame | Tiles loaded | Upload total |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | on, 300 annotations, 20-point polygons, caching on | pan-fast | canvas | 10.32 | 52.23 | 67.15 | 157 | 150 | 450 | 0.339 | 0.400 | 0.639 | 50.723 | 112.1 | 72.1 | 0 | 0.0 |
| 1 | on, 300 annotations, 20-point polygons, caching on | pan-slow | canvas | 15.68 | 64.28 | 68.57 | 152 | 150 | 331 | 0.335 | 0.412 | 0.682 | 52.610 | 139.8 | 70.9 | 0 | 0.0 |
| 1 | on, 300 annotations, 20-point polygons, caching on | zoom | canvas | 54.95 | 80.58 | 91.40 | 137 | 136 | 153 | 0.215 | 0.630 | 51.428 | 78.967 | 292.2 | 51.7 | 0 | 0.0 |
| 1 | on, 300 annotations, 20-point polygons, caching on | pan-deep | canvas | 6.00 | 51.27 | 58.53 | 159 | 158 | 478 | 0.151 | 0.220 | 0.556 | 50.805 | 108.5 | 32.2 | 0 | 0.0 |
| 1 | on, 300 annotations, 20-point polygons, caching on | pan-magnified | canvas | 3.17 | 87.06 | 92.62 | 119 | 117 | 370 | 0.095 | 0.143 | 0.580 | 91.065 | 106.5 | 11.3 | 0 | 0.0 |
| 1 | on, 300 annotations, 20-point polygons, caching off | pan-fast | canvas | 1.77 | 2.12 | 6.89 | 2 | 0 | 4181 | 0.330 | 0.385 | 0.727 | 0.813 | 0.0 | 72.5 | 0 | 0.0 |
| 1 | on, 300 annotations, 20-point polygons, caching off | pan-slow | canvas | 1.77 | 2.09 | 6.92 | 2 | 0 | 4177 | 0.330 | 0.388 | 0.732 | 0.807 | 0.0 | 71.4 | 0 | 0.0 |
| 1 | on, 300 annotations, 20-point polygons, caching off | zoom | canvas | 1.62 | 2.31 | 6.89 | 1 | 0 | 4388 | 0.199 | 0.520 | 0.740 | 0.835 | 0.0 | 53.7 | 3 | 0.0 |
| 1 | on, 300 annotations, 20-point polygons, caching off | pan-deep | canvas | 1.41 | 1.67 | 6.65 | 3 | 0 | 5112 | 0.150 | 0.195 | 0.692 | 0.783 | 0.0 | 32.7 | 0 | 0.0 |
| 1 | on, 300 annotations, 20-point polygons, caching off | pan-magnified | canvas | 1.29 | 1.58 | 6.45 | 1 | 0 | 5625 | 0.078 | 0.105 | 0.715 | 0.828 | 0.0 | 11.0 | 0 | 0.0 |
| 1 | on, 300 annotations, 500-point polygons, caching on | pan-fast | canvas | 13.33 | 59.89 | 74.06 | 177 | 112 | 434 | 0.345 | 0.428 | 0.681 | 43.797 | 129.8 | 72.0 | 0 | 0.0 |
| 1 | on, 300 annotations, 500-point polygons, caching on | pan-slow | canvas | 18.41 | 54.40 | 74.62 | 184 | 115 | 362 | 0.340 | 0.408 | 3.010 | 42.418 | 151.0 | 71.6 | 0 | 0.0 |
| 1 | on, 300 annotations, 500-point polygons, caching on | zoom | canvas | 52.46 | 105.85 | 120.72 | 132 | 110 | 148 | 0.230 | 0.655 | 45.102 | 100.148 | 292.1 | 51.0 | 0 | 0.0 |
| 1 | on, 300 annotations, 500-point polygons, caching on | pan-deep | canvas | 8.89 | 52.03 | 63.87 | 186 | 122 | 504 | 0.155 | 0.217 | 0.563 | 43.645 | 105.3 | 32.2 | 0 | 0.0 |
| 1 | on, 300 annotations, 500-point polygons, caching on | pan-magnified | canvas | 9.71 | 117.05 | 147.12 | 104 | 99 | 274 | 0.109 | 1.125 | 0.625 | 90.072 | 117.1 | 11.0 | 0 | 0.0 |
| 1 | on, 300 annotations, 500-point polygons, caching off | pan-fast | canvas | 3.73 | 4.31 | 8.78 | 1 | 0 | 2104 | 0.333 | 0.397 | 2.578 | 2.810 | 0.0 | 72.4 | 0 | 0.0 |
| 1 | on, 300 annotations, 500-point polygons, caching off | pan-slow | canvas | 3.76 | 4.31 | 8.94 | 2 | 0 | 2094 | 0.330 | 0.397 | 2.595 | 2.817 | 0.0 | 71.5 | 0 | 0.0 |
| 1 | on, 300 annotations, 500-point polygons, caching off | zoom | canvas | 3.78 | 5.35 | 9.33 | 1 | 0 | 2033 | 0.215 | 0.558 | 2.584 | 2.963 | 0.0 | 54.5 | 3 | 0.0 |
| 1 | on, 300 annotations, 500-point polygons, caching off | pan-deep | canvas | 3.32 | 3.74 | 8.47 | 0 | 0 | 2374 | 0.155 | 0.205 | 2.492 | 2.642 | 0.0 | 32.8 | 0 | 0.0 |
| 1 | on, 300 annotations, 500-point polygons, caching off | pan-magnified | canvas | 3.13 | 3.59 | 8.34 | 7 | 0 | 2512 | 0.085 | 0.120 | 2.473 | 2.705 | 0.0 | 11.1 | 0 | 0.0 |
| 1 | on, 300 annotations, 2000-point polygons, caching on | pan-fast | canvas | 11.56 | 54.02 | 61.40 | 154 | 148 | 406 | 0.341 | 0.427 | 1.329 | 50.918 | 123.6 | 72.3 | 0 | 0.0 |
| 1 | on, 300 annotations, 2000-point polygons, caching on | pan-slow | canvas | 14.29 | 56.19 | 66.18 | 156 | 152 | 356 | 0.340 | 0.415 | 1.372 | 49.743 | 137.8 | 70.9 | 0 | 0.0 |
| 1 | on, 300 annotations, 2000-point polygons, caching on | zoom | canvas | 57.93 | 99.04 | 121.21 | 123 | 122 | 136 | 0.220 | 0.558 | 53.555 | 97.545 | 291.2 | 52.4 | 0 | 0.0 |
| 1 | on, 300 annotations, 2000-point polygons, caching on | pan-deep | canvas | 8.75 | 49.30 | 59.32 | 162 | 155 | 453 | 0.160 | 0.225 | 1.155 | 48.918 | 112.8 | 32.5 | 0 | 0.0 |
| 1 | on, 300 annotations, 2000-point polygons, caching on | pan-magnified | canvas | 12.57 | 97.48 | 109.65 | 81 | 81 | 222 | 0.098 | 0.155 | 4.919 | 96.618 | 132.7 | 11.2 | 0 | 0.0 |
| 1 | on, 300 annotations, 2000-point polygons, caching off | pan-fast | canvas | 6.88 | 7.74 | 12.10 | 2 | 0 | 1126 | 0.370 | 0.423 | 5.302 | 5.615 | 0.0 | 72.4 | 0 | 0.0 |
| 1 | on, 300 annotations, 2000-point polygons, caching off | pan-slow | canvas | 6.91 | 7.59 | 12.00 | 1 | 0 | 1128 | 0.370 | 0.440 | 5.333 | 5.675 | 0.0 | 71.5 | 0 | 0.0 |
| 1 | on, 300 annotations, 2000-point polygons, caching off | zoom | canvas | 6.67 | 25.11 | 26.53 | 58 | 0 | 994 | 0.259 | 0.643 | 5.425 | 6.360 | 0.0 | 55.4 | 2 | 0.0 |
| 1 | on, 300 annotations, 2000-point polygons, caching off | pan-deep | canvas | 6.18 | 6.96 | 11.02 | 2 | 0 | 1255 | 0.172 | 0.240 | 5.030 | 5.397 | 0.0 | 32.8 | 0 | 0.0 |
| 1 | on, 300 annotations, 2000-point polygons, caching off | pan-magnified | canvas | 5.97 | 6.74 | 10.82 | 3 | 0 | 1300 | 0.105 | 0.145 | 5.017 | 5.355 | 0.0 | 11.1 | 0 | 0.0 |

## Cold: first visit, tiles loading while moving

| Cells | Overlay | Gesture | Drawer | Frame median | p95 | p99 | >16.7 | >33 | Frames | draw() median | draw() p95 | overlay sync | sync p95 | Cache redraws | Tiles/frame | Tiles loaded | Upload total |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | on, 300 annotations, 20-point polygons, caching on | zoom-in | canvas | 5.98 | 55.33 | 66.52 | 77 | 70 | 291 | 0.251 | 0.745 | 4.216 | 55.553 | 283.4 | 39.1 | 25 | 0.0 |
| 1 | on, 300 annotations, 20-point polygons, caching on | pan-fast | canvas | 9.92 | 55.16 | 65.56 | 147 | 144 | 415 | 0.620 | 1.092 | 0.867 | 53.447 | 113.9 | 68.6 | 94 | 0.0 |
| 1 | on, 300 annotations, 20-point polygons, caching off | zoom-in | canvas | 1.81 | 3.39 | 17.06 | 2 | 0 | 2168 | 0.210 | 0.743 | 0.770 | 1.120 | 0.0 | 45.8 | 195 | 0.0 |
| 1 | on, 300 annotations, 20-point polygons, caching off | pan-fast | canvas | 1.86 | 3.20 | 7.21 | 0 | 0 | 3688 | 0.332 | 0.885 | 0.743 | 0.938 | 0.0 | 76.9 | 205 | 0.0 |
| 1 | on, 300 annotations, 500-point polygons, caching on | zoom-in | canvas | 17.21 | 60.58 | 72.89 | 83 | 67 | 226 | 0.224 | 0.682 | 6.715 | 50.545 | 278.8 | 37.7 | 14 | 0.0 |
| 1 | on, 300 annotations, 500-point polygons, caching on | pan-fast | canvas | 11.79 | 74.97 | 88.84 | 138 | 108 | 360 | 0.593 | 1.092 | 0.874 | 45.202 | 123.3 | 66.1 | 80 | 0.0 |
| 1 | on, 300 annotations, 500-point polygons, caching off | zoom-in | canvas | 4.19 | 7.06 | 17.51 | 1 | 0 | 1061 | 0.253 | 0.840 | 2.801 | 3.363 | 0.0 | 41.9 | 130 | 0.0 |
| 1 | on, 300 annotations, 500-point polygons, caching off | pan-fast | canvas | 4.21 | 5.85 | 9.98 | 1 | 0 | 1860 | 0.380 | 1.058 | 2.680 | 2.967 | 0.0 | 80.7 | 202 | 0.0 |
| 1 | on, 300 annotations, 2000-point polygons, caching on | zoom-in | canvas | 17.50 | 61.94 | 67.77 | 88 | 75 | 185 | 0.202 | 0.605 | 32.998 | 55.725 | 273.9 | 37.0 | 6 | 0.0 |
| 1 | on, 300 annotations, 2000-point polygons, caching on | pan-fast | canvas | 11.32 | 62.28 | 98.89 | 139 | 132 | 367 | 0.594 | 1.072 | 1.505 | 54.085 | 116.9 | 65.6 | 82 | 0.0 |
| 1 | on, 300 annotations, 2000-point polygons, caching off | zoom-in | canvas | 7.55 | 17.47 | 26.91 | 14 | 0 | 557 | 0.373 | 0.872 | 5.563 | 6.923 | 0.0 | 37.6 | 69 | 0.0 |
| 1 | on, 300 annotations, 2000-point polygons, caching off | pan-fast | canvas | 7.73 | 9.15 | 14.76 | 1 | 0 | 1011 | 0.652 | 1.113 | 5.571 | 6.043 | 0.0 | 80.2 | 181 | 0.0 |

## End of zoom to fully loaded

Median over repetitions, until every cell reports fully loaded. First visit to each level.

| Cells | Overlay | Stop | Screen px per image px | Canvas | WebGL |
| --- | --- | --- | --- | --- | --- |
| 1 | on, 300 annotations, 20-point polygons, caching on | 1 | 0.063 | 264 | – |
| 1 | on, 300 annotations, 20-point polygons, caching on | 2 | 0.158 | 177 | – |
| 1 | on, 300 annotations, 20-point polygons, caching on | 3 | 0.398 | 109 | – |
| 1 | on, 300 annotations, 20-point polygons, caching on | 4 | 1.000 | 113 | – |
| 1 | on, 300 annotations, 20-point polygons, caching off | 1 | 0.063 | 193 | – |
| 1 | on, 300 annotations, 20-point polygons, caching off | 2 | 0.158 | 75 | – |
| 1 | on, 300 annotations, 20-point polygons, caching off | 3 | 0.398 | 8 | – |
| 1 | on, 300 annotations, 20-point polygons, caching off | 4 | 1.000 | 3 | – |
| 1 | on, 300 annotations, 500-point polygons, caching on | 1 | 0.063 | 283 | – |
| 1 | on, 300 annotations, 500-point polygons, caching on | 2 | 0.158 | 172 | – |
| 1 | on, 300 annotations, 500-point polygons, caching on | 3 | 0.398 | 124 | – |
| 1 | on, 300 annotations, 500-point polygons, caching on | 4 | 1.000 | 91 | – |
| 1 | on, 300 annotations, 500-point polygons, caching off | 1 | 0.063 | 209 | – |
| 1 | on, 300 annotations, 500-point polygons, caching off | 2 | 0.158 | 106 | – |
| 1 | on, 300 annotations, 500-point polygons, caching off | 3 | 0.398 | 24 | – |
| 1 | on, 300 annotations, 500-point polygons, caching off | 4 | 1.000 | 9 | – |
| 1 | on, 300 annotations, 2000-point polygons, caching on | 1 | 0.063 | 299 | – |
| 1 | on, 300 annotations, 2000-point polygons, caching on | 2 | 0.158 | 164 | – |
| 1 | on, 300 annotations, 2000-point polygons, caching on | 3 | 0.398 | 100 | – |
| 1 | on, 300 annotations, 2000-point polygons, caching on | 4 | 1.000 | 101 | – |
| 1 | on, 300 annotations, 2000-point polygons, caching off | 1 | 0.063 | 255 | – |
| 1 | on, 300 annotations, 2000-point polygons, caching off | 2 | 0.158 | 119 | – |
| 1 | on, 300 annotations, 2000-point polygons, caching off | 3 | 0.398 | 65 | – |
| 1 | on, 300 annotations, 2000-point polygons, caching off | 4 | 1.000 | 18 | – |
