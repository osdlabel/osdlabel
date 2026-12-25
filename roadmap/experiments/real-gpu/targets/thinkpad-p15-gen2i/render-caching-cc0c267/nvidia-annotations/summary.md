# Drawer bench: ANGLE (NVIDIA Corporation, NVIDIA RTX A2000 Laptop GPU/PCIe/SSE2, OpenGL ES 3.2)

- Browser: 159.0.8154.112, headed, frame rate uncapped (idle frame 0.06 ms)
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
| 1 | 0 | pan-fast | canvas | 1.00 (0.98–1.02) | 0.99 (0.95–1.04) | 1.00 (1.00–1.00) |
| 1 | 0 | pan-slow | canvas | 1.02 (1.01–1.04) | 1.02 (0.98–1.04) | 1.00 (1.00–1.00) |
| 1 | 0 | zoom | canvas | 0.98 (0.95–1.01) | 0.99 (0.97–1.00) | 1.00 (1.00–1.00) |
| 1 | 0 | pan-deep | canvas | 0.99 (0.97–1.00) | 0.99 (0.98–0.99) | 1.00 (1.00–1.00) |
| 1 | 0 | pan-magnified | canvas | 1.01 (0.99–1.02) | 1.02 (0.97–1.05) | 1.00 (1.00–1.00) |
| 1 | 10 | pan-fast | canvas | 1.02 (1.00–1.04) | 0.81 (0.65–1.02) | 1.11 (1.00–1.17) |
| 1 | 10 | pan-slow | canvas | 1.00 (0.98–1.03) | 0.69 (0.56–0.90) | 0.70 (0.40–0.89) |
| 1 | 10 | zoom | canvas | 0.41 (0.37–0.44) | 0.35 (0.33–0.39) | 0.04 (0.04–0.05) |
| 1 | 10 | pan-deep | canvas | 0.94 (0.88–0.98) | 0.77 (0.60–0.86) | 1.05 (0.86–1.20) |
| 1 | 10 | pan-magnified | canvas | 0.97 (0.91–1.00) | 0.20 (0.17–0.24) | 1.23 (1.17–1.40) |
| 1 | 100 | pan-fast | canvas | 0.98 (0.94–1.03) | 0.06 (0.04–0.08) | 1.19 (1.14–1.22) |
| 1 | 100 | pan-slow | canvas | 0.77 (0.59–1.00) | 0.05 (0.04–0.07) | 0.35 (0.07–1.00) |
| 1 | 100 | zoom | canvas | 0.06 (0.05–0.06) | 0.05 (0.04–0.05) | 0.02 (0.01–0.02) |
| 1 | 100 | pan-deep | canvas | 1.04 (1.01–1.06) | 0.05 (0.03–0.06) | 1.29 (1.27–1.33) |
| 1 | 100 | pan-magnified | canvas | 0.86 (0.65–0.99) | 0.03 (0.03–0.04) | 1.25 (1.21–1.29) |
| 1 | 500 | pan-fast | canvas | 0.08 (0.03–0.21) | 0.04 (0.03–0.04) | 0.12 (0.02–0.84) |
| 1 | 500 | pan-slow | canvas | 0.11 (0.05–0.20) | 0.03 (0.03–0.04) | 0.13 (0.02–0.54) |
| 1 | 500 | zoom | canvas | 0.03 (0.03–0.03) | 0.02 (0.02–0.02) | 0.01 (0.01–0.02) |
| 1 | 500 | pan-deep | canvas | 0.35 (0.15–1.00) | 0.03 (0.02–0.04) | 1.22 (1.13–1.35) |
| 1 | 500 | pan-magnified | canvas | 0.46 (0.10–0.99) | 0.01 (0.01–0.02) | 0.49 (0.03–1.27) |
| 1 | 2000 | pan-fast | canvas | 0.17 (0.03–1.01) | 0.05 (0.03–0.10) | 0.17 (0.02–0.89) |
| 1 | 2000 | pan-slow | canvas | 0.17 (0.06–0.53) | 0.05 (0.03–0.11) | 0.15 (0.02–0.76) |
| 1 | 2000 | zoom | canvas | 0.02 (0.02–0.04) | 0.03 (0.02–0.04) | 0.01 (0.01–0.03) |
| 1 | 2000 | pan-deep | canvas | 0.16 (0.02–0.96) | 0.03 (0.02–0.07) | 0.15 (0.01–1.13) |
| 1 | 2000 | pan-magnified | canvas | 0.18 (0.01–0.95) | 0.01 (0.01–0.02) | 0.28 (0.00–2.72) |

## Tiles cached

"Tiles loaded" should be 0: anything else means the pass was not fully cached.

| Cells | Overlay | Gesture | Drawer | Frame median | p95 | p99 | >16.7 | >33 | Frames | draw() median | draw() p95 | overlay sync | sync p95 | Cache redraws | Tiles/frame | Tiles loaded | Upload total |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | on, 0 annotations, caching on | pan-fast | canvas | 0.87 | 1.04 | 1.22 | 0 | 0 | 8889 | 0.320 | 0.368 | 0.005 | 0.010 | 0.0 | 72.3 | 0 | 0.0 |
| 1 | on, 0 annotations, caching on | pan-slow | canvas | 0.85 | 1.00 | 1.13 | 2 | 0 | 9163 | 0.307 | 0.360 | 0.005 | 0.010 | 0.0 | 71.4 | 0 | 0.0 |
| 1 | on, 0 annotations, caching on | zoom | canvas | 0.64 | 1.12 | 1.35 | 2 | 0 | 11055 | 0.172 | 0.468 | 0.005 | 0.010 | 0.0 | 50.2 | 0 | 0.0 |
| 1 | on, 0 annotations, caching on | pan-deep | canvas | 0.58 | 0.69 | 0.79 | 0 | 0 | 13478 | 0.143 | 0.185 | 0.005 | 0.010 | 0.0 | 32.6 | 0 | 0.0 |
| 1 | on, 0 annotations, caching on | pan-magnified | canvas | 0.41 | 0.49 | 0.60 | 0 | 0 | 19091 | 0.070 | 0.090 | 0.005 | 0.010 | 0.0 | 11.0 | 0 | 0.0 |
| 1 | on, 0 annotations, caching off | pan-fast | canvas | 0.87 | 1.03 | 1.20 | 0 | 0 | 8912 | 0.322 | 0.370 | 0.005 | 0.010 | 0.0 | 72.3 | 0 | 0.0 |
| 1 | on, 0 annotations, caching off | pan-slow | canvas | 0.86 | 1.01 | 1.21 | 2 | 0 | 8996 | 0.317 | 0.362 | 0.005 | 0.010 | 0.0 | 71.4 | 0 | 0.0 |
| 1 | on, 0 annotations, caching off | zoom | canvas | 0.62 | 1.12 | 1.34 | 2 | 0 | 11198 | 0.168 | 0.465 | 0.005 | 0.010 | 0.0 | 50.3 | 0 | 0.0 |
| 1 | on, 0 annotations, caching off | pan-deep | canvas | 0.57 | 0.68 | 0.77 | 0 | 0 | 13636 | 0.140 | 0.180 | 0.005 | 0.010 | 0.0 | 32.6 | 0 | 0.0 |
| 1 | on, 0 annotations, caching off | pan-magnified | canvas | 0.41 | 0.49 | 0.60 | 1 | 0 | 18922 | 0.070 | 0.088 | 0.005 | 0.010 | 0.0 | 11.1 | 0 | 0.0 |
| 1 | on, 10 annotations, caching on | pan-fast | canvas | 0.91 | 1.40 | 2.20 | 5 | 1 | 7999 | 0.328 | 0.370 | 0.035 | 0.138 | 4.2 | 72.3 | 0 | 0.0 |
| 1 | on, 10 annotations, caching on | pan-slow | canvas | 0.91 | 1.53 | 3.39 | 10 | 2 | 7608 | 0.322 | 0.380 | 0.045 | 0.145 | 4.9 | 71.2 | 0 | 0.0 |
| 1 | on, 10 annotations, caching on | zoom | canvas | 1.66 | 3.32 | 8.04 | 18 | 17 | 3983 | 0.182 | 0.505 | 0.822 | 2.223 | 10.0 | 51.8 | 2 | 0.0 |
| 1 | on, 10 annotations, caching on | pan-deep | canvas | 0.64 | 0.87 | 1.94 | 2 | 0 | 11244 | 0.145 | 0.195 | 0.030 | 0.133 | 3.7 | 32.6 | 0 | 0.0 |
| 1 | on, 10 annotations, caching on | pan-magnified | canvas | 0.46 | 2.90 | 4.73 | 4 | 0 | 9664 | 0.070 | 0.092 | 0.028 | 2.105 | 3.7 | 11.1 | 0 | 0.0 |
| 1 | on, 10 annotations, caching off | pan-fast | canvas | 0.93 | 1.10 | 1.24 | 2 | 0 | 8260 | 0.325 | 0.383 | 0.037 | 0.053 | 0.0 | 72.4 | 0 | 0.0 |
| 1 | on, 10 annotations, caching off | pan-slow | canvas | 0.92 | 1.07 | 1.24 | 3 | 0 | 8462 | 0.320 | 0.373 | 0.037 | 0.050 | 0.0 | 71.4 | 0 | 0.0 |
| 1 | on, 10 annotations, caching off | zoom | canvas | 0.67 | 1.17 | 1.41 | 1 | 0 | 10433 | 0.173 | 0.478 | 0.035 | 0.045 | 0.0 | 50.5 | 0 | 0.0 |
| 1 | on, 10 annotations, caching off | pan-deep | canvas | 0.60 | 0.72 | 0.83 | 3 | 0 | 12691 | 0.143 | 0.180 | 0.030 | 0.040 | 0.0 | 32.6 | 0 | 0.0 |
| 1 | on, 10 annotations, caching off | pan-magnified | canvas | 0.45 | 0.56 | 0.66 | 0 | 0 | 16917 | 0.070 | 0.093 | 0.035 | 0.043 | 0.0 | 11.0 | 0 | 0.0 |
| 1 | on, 100 annotations, caching on | pan-fast | canvas | 1.20 | 19.08 | 33.50 | 94 | 5 | 1216 | 0.327 | 0.375 | 0.210 | 17.240 | 43.4 | 72.9 | 0 | 0.0 |
| 1 | on, 100 annotations, caching on | pan-slow | canvas | 1.47 | 30.97 | 33.18 | 97 | 1 | 985 | 0.325 | 0.377 | 0.642 | 17.513 | 50.1 | 72.0 | 0 | 0.0 |
| 1 | on, 100 annotations, caching on | zoom | canvas | 17.32 | 33.40 | 34.29 | 225 | 6 | 458 | 0.205 | 0.535 | 16.387 | 25.642 | 99.1 | 53.4 | 0 | 0.0 |
| 1 | on, 100 annotations, caching on | pan-deep | canvas | 0.82 | 18.92 | 31.58 | 101 | 1 | 1342 | 0.150 | 0.195 | 0.182 | 17.665 | 37.1 | 32.5 | 0 | 0.0 |
| 1 | on, 100 annotations, caching on | pan-magnified | canvas | 0.75 | 24.43 | 31.94 | 143 | 2 | 1191 | 0.088 | 0.137 | 0.193 | 25.407 | 35.4 | 11.0 | 0 | 0.0 |
| 1 | on, 100 annotations, caching off | pan-fast | canvas | 1.17 | 1.38 | 2.50 | 1 | 0 | 6403 | 0.330 | 0.385 | 0.248 | 0.295 | 0.0 | 72.5 | 0 | 0.0 |
| 1 | on, 100 annotations, caching off | pan-slow | canvas | 1.14 | 1.33 | 2.33 | 3 | 0 | 6483 | 0.317 | 0.370 | 0.243 | 0.283 | 0.0 | 71.3 | 0 | 0.0 |
| 1 | on, 100 annotations, caching off | zoom | canvas | 0.98 | 1.52 | 2.37 | 1 | 0 | 7248 | 0.190 | 0.513 | 0.248 | 0.287 | 0.0 | 51.7 | 0 | 0.0 |
| 1 | on, 100 annotations, caching off | pan-deep | canvas | 0.85 | 1.02 | 2.18 | 2 | 0 | 8712 | 0.147 | 0.190 | 0.235 | 0.270 | 0.0 | 32.8 | 0 | 0.0 |
| 1 | on, 100 annotations, caching off | pan-magnified | canvas | 0.68 | 0.84 | 1.42 | 1 | 0 | 10676 | 0.072 | 0.097 | 0.237 | 0.277 | 0.0 | 11.1 | 0 | 0.0 |
| 1 | on, 500 annotations, caching on | pan-fast | canvas | 42.47 | 85.16 | 99.73 | 97 | 97 | 216 | 0.354 | 0.453 | 36.358 | 83.963 | 254.1 | 70.8 | 0 | 0.0 |
| 1 | on, 500 annotations, caching on | pan-slow | canvas | 17.28 | 87.69 | 100.56 | 99 | 98 | 205 | 0.349 | 0.460 | 8.183 | 84.822 | 259.8 | 71.1 | 0 | 0.0 |
| 1 | on, 500 annotations, caching on | zoom | canvas | 81.42 | 153.08 | 162.02 | 84 | 84 | 96 | 0.211 | 0.580 | 81.716 | 140.005 | 479.2 | 49.6 | 0 | 0.0 |
| 1 | on, 500 annotations, caching on | pan-deep | canvas | 6.07 | 82.14 | 101.20 | 98 | 97 | 305 | 0.165 | 0.222 | 0.949 | 82.487 | 172.0 | 32.9 | 0 | 0.0 |
| 1 | on, 500 annotations, caching on | pan-magnified | canvas | 2.67 | 156.15 | 170.21 | 66 | 65 | 220 | 0.102 | 0.157 | 0.935 | 156.283 | 157.8 | 11.6 | 0 | 0.0 |
| 1 | on, 500 annotations, caching off | pan-fast | canvas | 2.29 | 3.15 | 7.74 | 0 | 0 | 3176 | 0.330 | 0.387 | 1.200 | 1.320 | 0.0 | 72.5 | 0 | 0.0 |
| 1 | on, 500 annotations, caching off | pan-slow | canvas | 2.32 | 2.87 | 7.67 | 3 | 0 | 3157 | 0.328 | 0.397 | 1.210 | 1.345 | 0.0 | 71.6 | 0 | 0.0 |
| 1 | on, 500 annotations, caching off | zoom | canvas | 2.22 | 3.42 | 7.87 | 3 | 0 | 3228 | 0.210 | 0.543 | 1.218 | 1.365 | 0.0 | 54.2 | 4 | 0.0 |
| 1 | on, 500 annotations, caching off | pan-deep | canvas | 1.94 | 2.48 | 7.37 | 2 | 0 | 3666 | 0.150 | 0.205 | 1.145 | 1.283 | 0.0 | 32.7 | 0 | 0.0 |
| 1 | on, 500 annotations, caching off | pan-magnified | canvas | 1.77 | 2.18 | 7.15 | 2 | 0 | 4055 | 0.078 | 0.115 | 1.152 | 1.287 | 0.0 | 11.1 | 0 | 0.0 |
| 1 | on, 2000 annotations, caching on | pan-fast | canvas | 51.39 | 329.41 | 329.41 | 29 | 28 | 58 | 0.386 | 0.523 | 51.553 | 322.545 | 1009.0 | 66.1 | 0 | 0.0 |
| 1 | on, 2000 annotations, caching on | pan-slow | canvas | 67.14 | 314.92 | 318.48 | 28 | 28 | 63 | 0.384 | 0.472 | 130.203 | 314.777 | 1015.9 | 68.7 | 0 | 0.0 |
| 1 | on, 2000 annotations, caching on | zoom | canvas | 452.60 | 528.23 | 528.23 | 20 | 20 | 28 | 0.163 | 0.452 | 449.575 | 525.602 | 1714.3 | 37.9 | 0 | 0.0 |
| 1 | on, 2000 annotations, caching on | pan-deep | canvas | 85.43 | 471.66 | 472.08 | 20 | 20 | 56 | 0.188 | 0.255 | 186.895 | 469.497 | 1028.6 | 31.2 | 0 | 0.0 |
| 1 | on, 2000 annotations, caching on | pan-magnified | canvas | 17.26 | 1968.45 | 1968.45 | 6 | 6 | 19 | 0.141 | 0.183 | 5.230 | 1967.105 | 666.7 | 9.5 | 0 | 0.0 |
| 1 | on, 2000 annotations, caching off | pan-fast | canvas | 6.78 | 11.74 | 12.56 | 30 | 9 | 918 | 0.361 | 0.455 | 4.875 | 5.350 | 0.0 | 72.2 | 0 | 0.0 |
| 1 | on, 2000 annotations, caching off | pan-slow | canvas | 6.83 | 11.71 | 12.71 | 18 | 5 | 931 | 0.357 | 0.432 | 4.915 | 5.280 | 0.0 | 71.3 | 0 | 0.0 |
| 1 | on, 2000 annotations, caching off | zoom | canvas | 7.07 | 12.21 | 13.67 | 52 | 2 | 901 | 0.238 | 0.600 | 4.930 | 5.662 | 0.0 | 55.3 | 1 | 0.0 |
| 1 | on, 2000 annotations, caching off | pan-deep | canvas | 6.08 | 11.08 | 11.69 | 20 | 1 | 1012 | 0.168 | 0.232 | 4.617 | 4.990 | 0.0 | 32.8 | 0 | 0.0 |
| 1 | on, 2000 annotations, caching off | pan-magnified | canvas | 6.02 | 10.92 | 11.60 | 20 | 0 | 1032 | 0.105 | 0.172 | 4.696 | 5.150 | 0.0 | 11.1 | 0 | 0.0 |
| 1 | off | pan-fast | canvas | 0.80 | 0.94 | 1.04 | 0 | 0 | 9705 | 0.323 | 0.375 | 0.000 | 0.000 | 0.0 | 72.2 | 0 | 0.0 |
| 1 | off | pan-slow | canvas | 0.79 | 0.92 | 1.16 | 0 | 0 | 9797 | 0.315 | 0.370 | 0.000 | 0.000 | 0.0 | 71.4 | 0 | 0.0 |
| 1 | off | zoom | canvas | 0.56 | 1.04 | 1.26 | 2 | 0 | 12602 | 0.170 | 0.470 | 0.000 | 0.000 | 0.0 | 49.9 | 0 | 0.0 |
| 1 | off | pan-deep | canvas | 0.49 | 0.62 | 0.71 | 0 | 0 | 15657 | 0.145 | 0.190 | 0.000 | 0.000 | 0.0 | 32.5 | 0 | 0.0 |
| 1 | off | pan-magnified | canvas | 0.32 | 0.41 | 0.51 | 0 | 0 | 24076 | 0.070 | 0.088 | 0.000 | 0.000 | 0.0 | 11.0 | 0 | 0.0 |

## Cold: first visit, tiles loading while moving

| Cells | Overlay | Gesture | Drawer | Frame median | p95 | p99 | >16.7 | >33 | Frames | draw() median | draw() p95 | overlay sync | sync p95 | Cache redraws | Tiles/frame | Tiles loaded | Upload total |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | on, 0 annotations, caching on | zoom-in | canvas | 0.59 | 1.60 | 2.20 | 5 | 0 | 5772 | 0.173 | 0.588 | 0.010 | 0.020 | 0.0 | 47.7 | 270 | 0.0 |
| 1 | on, 0 annotations, caching on | pan-fast | canvas | 0.87 | 1.62 | 2.26 | 1 | 0 | 8159 | 0.320 | 0.667 | 0.005 | 0.015 | 0.0 | 74.3 | 205 | 0.0 |
| 1 | on, 0 annotations, caching off | zoom-in | canvas | 0.59 | 1.56 | 2.08 | 4 | 0 | 5842 | 0.175 | 0.575 | 0.010 | 0.018 | 0.0 | 47.9 | 277 | 0.0 |
| 1 | on, 0 annotations, caching off | pan-fast | canvas | 0.87 | 1.64 | 2.26 | 0 | 0 | 8122 | 0.322 | 0.670 | 0.005 | 0.015 | 0.0 | 74.4 | 205 | 0.0 |
| 1 | on, 10 annotations, caching on | zoom-in | canvas | 0.78 | 1.81 | 2.73 | 4 | 0 | 4522 | 0.183 | 0.590 | 0.150 | 0.260 | 10.0 | 47.5 | 252 | 0.0 |
| 1 | on, 10 annotations, caching on | pan-fast | canvas | 0.91 | 1.90 | 4.50 | 14 | 6 | 6851 | 0.328 | 0.707 | 0.040 | 0.165 | 4.0 | 74.8 | 205 | 0.0 |
| 1 | on, 10 annotations, caching off | zoom-in | canvas | 0.65 | 1.70 | 2.41 | 4 | 0 | 5245 | 0.185 | 0.613 | 0.045 | 0.082 | 0.0 | 47.6 | 262 | 0.0 |
| 1 | on, 10 annotations, caching off | pan-fast | canvas | 0.91 | 1.71 | 2.33 | 1 | 0 | 7687 | 0.320 | 0.675 | 0.040 | 0.060 | 0.0 | 74.5 | 205 | 0.0 |
| 1 | on, 100 annotations, caching on | zoom-in | canvas | 2.58 | 22.98 | 33.42 | 60 | 2 | 758 | 0.210 | 0.820 | 1.275 | 19.540 | 97.9 | 43.9 | 67 | 0.0 |
| 1 | on, 100 annotations, caching on | pan-fast | canvas | 2.11 | 23.84 | 34.14 | 121 | 6 | 1154 | 0.520 | 1.088 | 0.270 | 17.530 | 39.7 | 81.5 | 189 | 0.0 |
| 1 | on, 100 annotations, caching off | zoom-in | canvas | 0.97 | 2.26 | 6.70 | 4 | 0 | 3557 | 0.195 | 0.700 | 0.293 | 0.412 | 0.0 | 47.3 | 229 | 0.0 |
| 1 | on, 100 annotations, caching off | pan-fast | canvas | 1.20 | 2.17 | 4.03 | 2 | 0 | 5829 | 0.328 | 0.745 | 0.252 | 0.307 | 0.0 | 75.2 | 205 | 0.0 |
| 1 | on, 500 annotations, caching on | zoom-in | canvas | 9.84 | 86.73 | 102.36 | 52 | 51 | 195 | 0.232 | 0.613 | 7.178 | 92.532 | 459.2 | 37.3 | 13 | 0.0 |
| 1 | on, 500 annotations, caching on | pan-fast | canvas | 11.67 | 90.71 | 101.80 | 95 | 95 | 248 | 0.609 | 0.810 | 1.947 | 86.793 | 214.8 | 61.0 | 50 | 0.0 |
| 1 | on, 500 annotations, caching off | zoom-in | canvas | 2.58 | 4.78 | 17.52 | 9 | 0 | 1571 | 0.228 | 0.822 | 1.270 | 1.795 | 0.0 | 44.8 | 173 | 0.0 |
| 1 | on, 500 annotations, caching off | pan-fast | canvas | 2.40 | 4.12 | 8.03 | 0 | 0 | 2855 | 0.337 | 0.935 | 1.212 | 1.453 | 0.0 | 78.4 | 204 | 0.0 |
| 1 | on, 2000 annotations, caching on | zoom-in | canvas | 17.91 | 336.69 | 336.69 | 38 | 29 | 76 | 0.172 | 0.605 | 134.775 | 388.817 | 1578.9 | 36.2 | 1 | 0.0 |
| 1 | on, 2000 annotations, caching on | pan-fast | canvas | 81.47 | 436.11 | 436.11 | 25 | 25 | 58 | 0.267 | 1.025 | 147.794 | 436.463 | 936.3 | 55.2 | 9 | 0.0 |
| 1 | on, 2000 annotations, caching off | zoom-in | canvas | 8.04 | 17.41 | 17.64 | 40 | 5 | 491 | 0.325 | 0.828 | 5.660 | 7.262 | 0.0 | 37.6 | 70 | 0.0 |
| 1 | on, 2000 annotations, caching off | pan-fast | canvas | 8.01 | 12.89 | 16.31 | 81 | 5 | 820 | 0.642 | 1.150 | 5.192 | 6.572 | 0.0 | 79.0 | 170 | 0.0 |
| 1 | off | zoom-in | canvas | 0.56 | 1.54 | 2.17 | 4 | 0 | 5984 | 0.188 | 0.598 | 0.000 | 0.000 | 0.0 | 47.8 | 275 | 0.0 |
| 1 | off | pan-fast | canvas | 0.83 | 1.55 | 2.08 | 0 | 0 | 8650 | 0.328 | 0.673 | 0.000 | 0.000 | 0.0 | 74.2 | 205 | 0.0 |

## End of zoom to fully loaded

Median over repetitions, until every cell reports fully loaded. First visit to each level.

| Cells | Overlay | Stop | Screen px per image px | Canvas | WebGL |
| --- | --- | --- | --- | --- | --- |
| 1 | on, 0 annotations, caching on | 1 | 0.063 | 175 | – |
| 1 | on, 0 annotations, caching on | 2 | 0.158 | 50 | – |
| 1 | on, 0 annotations, caching on | 3 | 0.398 | 1 | – |
| 1 | on, 0 annotations, caching on | 4 | 1.000 | 1 | – |
| 1 | on, 0 annotations, caching off | 1 | 0.063 | 179 | – |
| 1 | on, 0 annotations, caching off | 2 | 0.158 | 53 | – |
| 1 | on, 0 annotations, caching off | 3 | 0.398 | 1 | – |
| 1 | on, 0 annotations, caching off | 4 | 1.000 | 1 | – |
| 1 | on, 10 annotations, caching on | 1 | 0.063 | 186 | – |
| 1 | on, 10 annotations, caching on | 2 | 0.158 | 70 | – |
| 1 | on, 10 annotations, caching on | 3 | 0.398 | 1 | – |
| 1 | on, 10 annotations, caching on | 4 | 1.000 | 1 | – |
| 1 | on, 10 annotations, caching off | 1 | 0.063 | 190 | – |
| 1 | on, 10 annotations, caching off | 2 | 0.158 | 62 | – |
| 1 | on, 10 annotations, caching off | 3 | 0.398 | 1 | – |
| 1 | on, 10 annotations, caching off | 4 | 1.000 | 1 | – |
| 1 | on, 100 annotations, caching on | 1 | 0.063 | 216 | – |
| 1 | on, 100 annotations, caching on | 2 | 0.158 | 143 | – |
| 1 | on, 100 annotations, caching on | 3 | 0.398 | 61 | – |
| 1 | on, 100 annotations, caching on | 4 | 1.000 | 55 | – |
| 1 | on, 100 annotations, caching off | 1 | 0.063 | 190 | – |
| 1 | on, 100 annotations, caching off | 2 | 0.158 | 67 | – |
| 1 | on, 100 annotations, caching off | 3 | 0.398 | 2 | – |
| 1 | on, 100 annotations, caching off | 4 | 1.000 | 2 | – |
| 1 | on, 500 annotations, caching on | 1 | 0.063 | 304 | – |
| 1 | on, 500 annotations, caching on | 2 | 0.158 | 186 | – |
| 1 | on, 500 annotations, caching on | 3 | 0.398 | 130 | – |
| 1 | on, 500 annotations, caching on | 4 | 1.000 | 163 | – |
| 1 | on, 500 annotations, caching off | 1 | 0.063 | 204 | – |
| 1 | on, 500 annotations, caching off | 2 | 0.158 | 82 | – |
| 1 | on, 500 annotations, caching off | 3 | 0.398 | 4 | – |
| 1 | on, 500 annotations, caching off | 4 | 1.000 | 4 | – |
| 1 | on, 2000 annotations, caching on | 1 | 0.063 | 639 | – |
| 1 | on, 2000 annotations, caching on | 2 | 0.158 | 471 | – |
| 1 | on, 2000 annotations, caching on | 3 | 0.398 | 386 | – |
| 1 | on, 2000 annotations, caching on | 4 | 1.000 | 526 | – |
| 1 | on, 2000 annotations, caching off | 1 | 0.063 | 267 | – |
| 1 | on, 2000 annotations, caching off | 2 | 0.158 | 138 | – |
| 1 | on, 2000 annotations, caching off | 3 | 0.398 | 54 | – |
| 1 | on, 2000 annotations, caching off | 4 | 1.000 | 29 | – |
| 1 | off | 1 | 0.063 | 200 | – |
| 1 | off | 2 | 0.158 | 51 | – |
| 1 | off | 3 | 0.398 | 1 | – |
| 1 | off | 4 | 1.000 | 1 | – |
