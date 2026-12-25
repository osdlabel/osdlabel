# Drawer bench: ANGLE (Intel, Mesa Intel(R) UHD Graphics (TGL GT1), OpenGL ES 3.2)

- Browser: 159.0.8154.112, headed, frame rate uncapped (idle frame 0.06 ms)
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
| 1 | 0 | pan-fast | canvas | 1.01 (0.98–1.03) | 1.01 (0.99–1.04) | 1.00 (1.00–1.00) |
| 1 | 0 | pan-slow | canvas | 1.00 (0.98–1.01) | 0.99 (0.97–1.02) | 1.00 (1.00–1.00) |
| 1 | 0 | zoom | canvas | 1.02 (0.99–1.06) | 1.02 (1.00–1.06) | 1.00 (1.00–1.00) |
| 1 | 0 | pan-deep | canvas | 1.00 (0.99–1.02) | 1.00 (0.96–1.07) | 1.00 (1.00–1.00) |
| 1 | 0 | pan-magnified | canvas | 0.99 (0.99–1.00) | 1.00 (0.97–1.01) | 1.00 (1.00–1.00) |
| 1 | 10 | pan-fast | canvas | 0.81 (0.81–0.82) | 1.12 (1.08–1.15) | 0.74 (0.69–0.75) |
| 1 | 10 | pan-slow | canvas | 0.82 (0.80–0.84) | 1.11 (1.10–1.12) | 0.59 (0.56–0.64) |
| 1 | 10 | zoom | canvas | 0.80 (0.79–0.82) | 0.94 (0.91–0.98) | 0.29 (0.29–0.30) |
| 1 | 10 | pan-deep | canvas | 0.92 (0.91–0.93) | 0.98 (0.91–1.01) | 1.00 (1.00–1.00) |
| 1 | 10 | pan-magnified | canvas | 0.90 (0.88–0.93) | 0.85 (0.82–0.89) | 1.12 (1.00–1.17) |
| 1 | 100 | pan-fast | canvas | 0.79 (0.74–0.89) | 0.71 (0.67–0.81) | 1.07 (0.88–1.76) |
| 1 | 100 | pan-slow | canvas | 0.74 (0.71–0.76) | 0.72 (0.67–0.81) | 0.53 (0.27–0.80) |
| 1 | 100 | zoom | canvas | 0.47 (0.43–0.60) | 0.31 (0.28–0.35) | 0.27 (0.22–0.47) |
| 1 | 100 | pan-deep | canvas | 0.91 (0.83–1.13) | 0.52 (0.44–0.67) | 1.31 (1.07–2.20) |
| 1 | 100 | pan-magnified | canvas | 0.75 (0.68–0.98) | 0.21 (0.19–0.27) | 1.07 (0.88–1.75) |
| 1 | 500 | pan-fast | canvas | 0.86 (0.81–1.00) | 0.28 (0.22–0.30) | 0.69 (0.65–0.78) |
| 1 | 500 | pan-slow | canvas | 0.57 (0.43–0.79) | 0.26 (0.21–0.30) | 0.39 (0.23–0.67) |
| 1 | 500 | zoom | canvas | 0.18 (0.15–0.20) | 0.10 (0.10–0.11) | 0.10 (0.08–0.12) |
| 1 | 500 | pan-deep | canvas | 0.86 (0.81–0.92) | 0.11 (0.10–0.12) | 0.96 (0.93–1.01) |
| 1 | 500 | pan-magnified | canvas | 0.65 (0.63–0.68) | 0.06 (0.05–0.08) | 0.84 (0.82–0.86) |
| 1 | 2000 | pan-fast | canvas | 0.52 (0.33–0.71) | 0.25 (0.23–0.26) | 0.57 (0.34–0.71) |
| 1 | 2000 | pan-slow | canvas | 0.39 (0.28–0.65) | 0.24 (0.23–0.26) | 0.42 (0.21–0.70) |
| 1 | 2000 | zoom | canvas | 0.11 (0.11–0.12) | 0.11 (0.09–0.17) | 0.09 (0.09–0.09) |
| 1 | 2000 | pan-deep | canvas | 0.56 (0.40–0.71) | 0.14 (0.13–0.15) | 0.71 (0.36–0.91) |
| 1 | 2000 | pan-magnified | canvas | 0.46 (0.21–0.64) | 0.08 (0.08–0.08) | 0.63 (0.32–0.81) |

## Tiles cached

"Tiles loaded" should be 0: anything else means the pass was not fully cached.

| Cells | Overlay | Gesture | Drawer | Frame median | p95 | p99 | >16.7 | >33 | Frames | draw() median | draw() p95 | overlay sync | sync p95 | Cache redraws | Tiles/frame | Tiles loaded | Upload total |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | on, 0 annotations, caching on | pan-fast | canvas | 0.93 | 1.83 | 2.04 | 0 | 0 | 6997 | 0.325 | 0.498 | 0.010 | 0.025 | 0.0 | 72.3 | 0 | 0.0 |
| 1 | on, 0 annotations, caching on | pan-slow | canvas | 0.92 | 1.79 | 2.06 | 3 | 0 | 7043 | 0.320 | 0.480 | 0.010 | 0.025 | 0.0 | 71.4 | 0 | 0.0 |
| 1 | on, 0 annotations, caching on | zoom | canvas | 0.68 | 1.66 | 2.37 | 1 | 0 | 9512 | 0.173 | 0.512 | 0.005 | 0.020 | 0.0 | 49.3 | 0 | 0.0 |
| 1 | on, 0 annotations, caching on | pan-deep | canvas | 0.61 | 1.02 | 1.29 | 2 | 0 | 11817 | 0.140 | 0.203 | 0.005 | 0.015 | 0.0 | 32.6 | 0 | 0.0 |
| 1 | on, 0 annotations, caching on | pan-magnified | canvas | 0.42 | 0.55 | 0.68 | 4 | 0 | 18154 | 0.070 | 0.090 | 0.005 | 0.010 | 0.0 | 11.0 | 0 | 0.0 |
| 1 | on, 0 annotations, caching off | pan-fast | canvas | 0.94 | 1.83 | 2.03 | 2 | 0 | 6965 | 0.325 | 0.493 | 0.010 | 0.025 | 0.0 | 72.4 | 0 | 0.0 |
| 1 | on, 0 annotations, caching off | pan-slow | canvas | 0.92 | 1.79 | 2.01 | 0 | 0 | 7123 | 0.318 | 0.465 | 0.010 | 0.025 | 0.0 | 71.4 | 0 | 0.0 |
| 1 | on, 0 annotations, caching off | zoom | canvas | 0.69 | 1.70 | 2.31 | 0 | 0 | 9432 | 0.173 | 0.510 | 0.005 | 0.020 | 0.0 | 49.6 | 0 | 0.0 |
| 1 | on, 0 annotations, caching off | pan-deep | canvas | 0.60 | 1.01 | 1.30 | 0 | 0 | 11718 | 0.140 | 0.203 | 0.005 | 0.015 | 0.0 | 32.6 | 0 | 0.0 |
| 1 | on, 0 annotations, caching off | pan-magnified | canvas | 0.42 | 0.55 | 0.70 | 0 | 0 | 18196 | 0.070 | 0.090 | 0.005 | 0.010 | 0.0 | 11.0 | 0 | 0.0 |
| 1 | on, 10 annotations, caching on | pan-fast | canvas | 1.20 | 1.80 | 2.05 | 3 | 0 | 6270 | 0.345 | 0.458 | 0.060 | 0.223 | 4.1 | 72.3 | 0 | 0.0 |
| 1 | on, 10 annotations, caching on | pan-slow | canvas | 1.20 | 1.74 | 2.20 | 2 | 0 | 6323 | 0.330 | 0.432 | 0.077 | 0.220 | 4.9 | 71.4 | 0 | 0.0 |
| 1 | on, 10 annotations, caching on | zoom | canvas | 0.93 | 1.82 | 2.50 | 0 | 0 | 7627 | 0.173 | 0.520 | 0.140 | 0.290 | 10.0 | 49.9 | 3 | 0.0 |
| 1 | on, 10 annotations, caching on | pan-deep | canvas | 0.70 | 1.08 | 1.37 | 0 | 0 | 10542 | 0.143 | 0.197 | 0.035 | 0.165 | 3.8 | 32.7 | 0 | 0.0 |
| 1 | on, 10 annotations, caching on | pan-magnified | canvas | 0.51 | 0.71 | 0.94 | 1 | 0 | 14712 | 0.072 | 0.100 | 0.030 | 0.150 | 3.8 | 11.0 | 0 | 0.0 |
| 1 | on, 10 annotations, caching off | pan-fast | canvas | 0.98 | 1.99 | 2.30 | 6 | 0 | 6527 | 0.320 | 0.498 | 0.045 | 0.105 | 0.0 | 72.4 | 0 | 0.0 |
| 1 | on, 10 annotations, caching off | pan-slow | canvas | 0.99 | 1.94 | 2.22 | 2 | 0 | 6570 | 0.325 | 0.485 | 0.045 | 0.100 | 0.0 | 71.5 | 0 | 0.0 |
| 1 | on, 10 annotations, caching off | zoom | canvas | 0.74 | 1.72 | 2.45 | 0 | 0 | 8869 | 0.175 | 0.517 | 0.040 | 0.078 | 0.0 | 49.7 | 1 | 0.0 |
| 1 | on, 10 annotations, caching off | pan-deep | canvas | 0.65 | 1.06 | 1.30 | 3 | 0 | 11051 | 0.143 | 0.200 | 0.035 | 0.060 | 0.0 | 32.6 | 0 | 0.0 |
| 1 | on, 10 annotations, caching off | pan-magnified | canvas | 0.45 | 0.60 | 0.77 | 0 | 0 | 16552 | 0.070 | 0.090 | 0.035 | 0.045 | 0.0 | 11.1 | 0 | 0.0 |
| 1 | on, 100 annotations, caching on | pan-fast | canvas | 1.87 | 3.08 | 3.81 | 3 | 0 | 3999 | 0.350 | 0.480 | 0.310 | 1.342 | 41.7 | 72.5 | 0 | 0.0 |
| 1 | on, 100 annotations, caching on | pan-slow | canvas | 2.02 | 3.07 | 3.74 | 3 | 0 | 3813 | 0.350 | 0.460 | 0.688 | 1.320 | 50.6 | 71.5 | 0 | 0.0 |
| 1 | on, 100 annotations, caching on | zoom | canvas | 2.42 | 7.14 | 8.50 | 0 | 0 | 2506 | 0.220 | 0.570 | 1.123 | 5.390 | 99.8 | 54.5 | 3 | 0.0 |
| 1 | on, 100 annotations, caching on | pan-deep | canvas | 1.07 | 2.81 | 5.34 | 1 | 0 | 5462 | 0.155 | 0.215 | 0.222 | 1.297 | 36.5 | 32.8 | 0 | 0.0 |
| 1 | on, 100 annotations, caching on | pan-magnified | canvas | 1.02 | 4.77 | 16.99 | 35 | 33 | 3873 | 0.095 | 0.150 | 0.260 | 3.440 | 38.2 | 11.1 | 0 | 0.0 |
| 1 | on, 100 annotations, caching off | pan-fast | canvas | 1.45 | 2.12 | 4.19 | 5 | 0 | 4929 | 0.342 | 0.460 | 0.280 | 0.352 | 0.0 | 72.4 | 0 | 0.0 |
| 1 | on, 100 annotations, caching off | pan-slow | canvas | 1.46 | 2.10 | 3.68 | 0 | 0 | 4967 | 0.340 | 0.460 | 0.278 | 0.350 | 0.0 | 71.4 | 0 | 0.0 |
| 1 | on, 100 annotations, caching off | zoom | canvas | 1.06 | 2.14 | 2.96 | 1 | 0 | 6096 | 0.182 | 0.530 | 0.250 | 0.325 | 0.0 | 50.8 | 2 | 0.0 |
| 1 | on, 100 annotations, caching off | pan-deep | canvas | 0.91 | 1.42 | 2.97 | 0 | 0 | 7368 | 0.145 | 0.207 | 0.240 | 0.295 | 0.0 | 32.7 | 0 | 0.0 |
| 1 | on, 100 annotations, caching off | pan-magnified | canvas | 0.70 | 0.97 | 1.74 | 0 | 0 | 9613 | 0.070 | 0.100 | 0.235 | 0.275 | 0.0 | 11.0 | 0 | 0.0 |
| 1 | on, 500 annotations, caching on | pan-fast | canvas | 3.38 | 11.75 | 14.46 | 8 | 0 | 1470 | 0.350 | 0.458 | 1.887 | 9.873 | 202.4 | 72.5 | 0 | 0.0 |
| 1 | on, 500 annotations, caching on | pan-slow | canvas | 5.18 | 12.64 | 16.72 | 8 | 0 | 1276 | 0.350 | 0.447 | 3.667 | 10.807 | 252.9 | 71.4 | 0 | 0.0 |
| 1 | on, 500 annotations, caching on | zoom | canvas | 12.79 | 37.43 | 43.54 | 136 | 34 | 474 | 0.248 | 0.620 | 11.070 | 33.065 | 496.0 | 53.7 | 0 | 0.0 |
| 1 | on, 500 annotations, caching on | pan-deep | canvas | 2.41 | 25.94 | 33.20 | 169 | 3 | 1196 | 0.179 | 0.243 | 1.203 | 18.037 | 190.1 | 32.8 | 0 | 0.0 |
| 1 | on, 500 annotations, caching on | pan-magnified | canvas | 2.90 | 33.59 | 73.57 | 183 | 33 | 791 | 0.148 | 0.195 | 1.370 | 22.178 | 197.3 | 10.9 | 0 | 0.0 |
| 1 | on, 500 annotations, caching off | pan-fast | canvas | 2.79 | 3.52 | 7.91 | 8 | 0 | 2671 | 0.368 | 0.455 | 1.267 | 1.423 | 0.0 | 72.4 | 0 | 0.0 |
| 1 | on, 500 annotations, caching off | pan-slow | canvas | 2.76 | 3.51 | 7.84 | 5 | 0 | 2701 | 0.355 | 0.445 | 1.255 | 1.412 | 0.0 | 71.5 | 0 | 0.0 |
| 1 | on, 500 annotations, caching off | zoom | canvas | 2.53 | 3.84 | 7.95 | 0 | 0 | 2896 | 0.217 | 0.577 | 1.240 | 1.420 | 0.0 | 53.7 | 4 | 0.0 |
| 1 | on, 500 annotations, caching off | pan-deep | canvas | 2.07 | 2.92 | 7.43 | 2 | 0 | 3436 | 0.155 | 0.235 | 1.135 | 1.280 | 0.0 | 32.8 | 0 | 0.0 |
| 1 | on, 500 annotations, caching off | pan-magnified | canvas | 1.87 | 2.39 | 7.30 | 4 | 0 | 3875 | 0.085 | 0.123 | 1.145 | 1.265 | 0.0 | 11.1 | 0 | 0.0 |
| 1 | on, 2000 annotations, caching on | pan-fast | canvas | 13.44 | 46.16 | 56.71 | 174 | 76 | 401 | 0.402 | 0.520 | 7.164 | 40.748 | 827.5 | 72.0 | 0 | 0.0 |
| 1 | on, 2000 annotations, caching on | pan-slow | canvas | 20.34 | 49.04 | 53.59 | 176 | 101 | 349 | 0.395 | 0.498 | 11.147 | 42.612 | 936.5 | 70.9 | 0 | 0.0 |
| 1 | on, 2000 annotations, caching on | zoom | canvas | 62.37 | 146.43 | 149.55 | 96 | 95 | 105 | 0.267 | 0.598 | 57.045 | 144.380 | 1923.1 | 54.5 | 0 | 0.0 |
| 1 | on, 2000 annotations, caching on | pan-deep | canvas | 10.59 | 79.18 | 85.61 | 109 | 98 | 283 | 0.215 | 0.295 | 5.109 | 71.060 | 794.5 | 32.5 | 0 | 0.0 |
| 1 | on, 2000 annotations, caching on | pan-magnified | canvas | 10.12 | 130.37 | 142.18 | 79 | 68 | 219 | 0.178 | 0.242 | 5.656 | 126.528 | 695.1 | 11.0 | 0 | 0.0 |
| 1 | on, 2000 annotations, caching off | pan-fast | canvas | 7.21 | 11.63 | 12.22 | 0 | 0 | 1031 | 0.398 | 0.462 | 4.895 | 5.380 | 0.0 | 72.3 | 0 | 0.0 |
| 1 | on, 2000 annotations, caching off | pan-slow | canvas | 7.18 | 11.61 | 12.49 | 3 | 0 | 1035 | 0.395 | 0.457 | 4.874 | 5.220 | 0.0 | 71.5 | 0 | 0.0 |
| 1 | on, 2000 annotations, caching off | zoom | canvas | 7.05 | 15.62 | 25.31 | 41 | 2 | 993 | 0.268 | 0.632 | 4.940 | 5.912 | 0.0 | 55.5 | 2 | 0.0 |
| 1 | on, 2000 annotations, caching off | pan-deep | canvas | 6.20 | 10.94 | 11.51 | 2 | 0 | 1186 | 0.178 | 0.245 | 4.490 | 4.863 | 0.0 | 32.7 | 0 | 0.0 |
| 1 | on, 2000 annotations, caching off | pan-magnified | canvas | 5.98 | 10.76 | 11.31 | 3 | 0 | 1224 | 0.115 | 0.168 | 4.482 | 4.840 | 0.0 | 11.1 | 0 | 0.0 |
| 1 | off | pan-fast | canvas | 0.86 | 1.66 | 1.89 | 1 | 0 | 7553 | 0.327 | 0.503 | 0.000 | 0.000 | 0.0 | 72.3 | 0 | 0.0 |
| 1 | off | pan-slow | canvas | 0.84 | 1.62 | 1.84 | 1 | 0 | 7745 | 0.320 | 0.480 | 0.000 | 0.000 | 0.0 | 71.4 | 0 | 0.0 |
| 1 | off | zoom | canvas | 0.60 | 1.49 | 2.14 | 1 | 0 | 10708 | 0.170 | 0.515 | 0.000 | 0.000 | 0.0 | 48.7 | 0 | 0.0 |
| 1 | off | pan-deep | canvas | 0.52 | 0.93 | 1.12 | 2 | 0 | 13366 | 0.140 | 0.202 | 0.000 | 0.000 | 0.0 | 32.5 | 0 | 0.0 |
| 1 | off | pan-magnified | canvas | 0.33 | 0.44 | 0.57 | 0 | 0 | 23422 | 0.070 | 0.090 | 0.000 | 0.000 | 0.0 | 11.0 | 0 | 0.0 |

## Cold: first visit, tiles loading while moving

| Cells | Overlay | Gesture | Drawer | Frame median | p95 | p99 | >16.7 | >33 | Frames | draw() median | draw() p95 | overlay sync | sync p95 | Cache redraws | Tiles/frame | Tiles loaded | Upload total |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | on, 0 annotations, caching on | zoom-in | canvas | 0.66 | 2.09 | 2.83 | 6 | 0 | 4858 | 0.185 | 0.735 | 0.010 | 0.030 | 0.0 | 46.5 | 249 | 0.0 |
| 1 | on, 0 annotations, caching on | pan-fast | canvas | 1.02 | 2.49 | 3.54 | 1 | 0 | 6181 | 0.338 | 0.885 | 0.010 | 0.030 | 0.0 | 74.9 | 205 | 0.0 |
| 1 | on, 0 annotations, caching off | zoom-in | canvas | 0.67 | 2.03 | 2.84 | 6 | 0 | 4893 | 0.185 | 0.705 | 0.010 | 0.030 | 0.0 | 46.6 | 253 | 0.0 |
| 1 | on, 0 annotations, caching off | pan-fast | canvas | 1.02 | 2.37 | 3.38 | 0 | 0 | 6219 | 0.332 | 0.850 | 0.010 | 0.030 | 0.0 | 74.9 | 205 | 0.0 |
| 1 | on, 10 annotations, caching on | zoom-in | canvas | 0.88 | 2.30 | 3.57 | 3 | 0 | 3866 | 0.178 | 0.718 | 0.168 | 0.315 | 10.0 | 45.9 | 227 | 0.0 |
| 1 | on, 10 annotations, caching on | pan-fast | canvas | 1.32 | 2.67 | 3.68 | 2 | 0 | 5420 | 0.355 | 0.908 | 0.075 | 0.242 | 4.3 | 75.5 | 205 | 0.0 |
| 1 | on, 10 annotations, caching off | zoom-in | canvas | 0.72 | 2.13 | 3.02 | 4 | 0 | 4508 | 0.180 | 0.712 | 0.055 | 0.105 | 0.0 | 46.3 | 245 | 0.0 |
| 1 | on, 10 annotations, caching off | pan-fast | canvas | 1.13 | 2.53 | 3.61 | 0 | 0 | 5805 | 0.335 | 0.860 | 0.050 | 0.115 | 0.0 | 75.2 | 205 | 0.0 |
| 1 | on, 100 annotations, caching on | zoom-in | canvas | 2.62 | 4.02 | 17.44 | 7 | 0 | 1609 | 0.244 | 0.795 | 1.232 | 2.235 | 99.0 | 44.3 | 167 | 0.0 |
| 1 | on, 100 annotations, caching on | pan-fast | canvas | 2.14 | 3.92 | 5.54 | 1 | 0 | 3478 | 0.377 | 1.010 | 0.333 | 1.430 | 41.0 | 77.1 | 204 | 0.0 |
| 1 | on, 100 annotations, caching off | zoom-in | canvas | 1.12 | 2.75 | 16.98 | 12 | 0 | 2951 | 0.197 | 0.768 | 0.310 | 0.480 | 0.0 | 45.7 | 214 | 0.0 |
| 1 | on, 100 annotations, caching off | pan-fast | canvas | 1.60 | 3.05 | 5.53 | 4 | 0 | 4363 | 0.357 | 0.933 | 0.290 | 0.397 | 0.0 | 76.1 | 205 | 0.0 |
| 1 | on, 500 annotations, caching on | zoom-in | canvas | 8.40 | 17.33 | 17.68 | 5 | 2 | 511 | 0.295 | 0.810 | 6.493 | 12.705 | 484.3 | 37.4 | 57 | 0.0 |
| 1 | on, 500 annotations, caching on | pan-fast | canvas | 4.17 | 20.96 | 31.58 | 63 | 3 | 1147 | 0.614 | 0.925 | 2.083 | 16.947 | 188.7 | 79.4 | 173 | 0.0 |
| 1 | on, 500 annotations, caching off | zoom-in | canvas | 2.94 | 5.31 | 17.53 | 5 | 0 | 1428 | 0.272 | 0.817 | 1.345 | 1.830 | 0.0 | 44.1 | 166 | 0.0 |
| 1 | on, 500 annotations, caching off | pan-fast | canvas | 3.07 | 4.70 | 8.24 | 3 | 0 | 2375 | 0.395 | 1.038 | 1.300 | 1.552 | 0.0 | 79.2 | 203 | 0.0 |
| 1 | on, 2000 annotations, caching on | zoom-in | canvas | 28.31 | 45.91 | 93.04 | 134 | 38 | 175 | 0.307 | 0.605 | 26.275 | 51.355 | 1827.9 | 33.8 | 15 | 0.0 |
| 1 | on, 2000 annotations, caching on | pan-fast | canvas | 12.34 | 54.39 | 104.77 | 156 | 89 | 337 | 0.679 | 1.103 | 7.473 | 46.873 | 839.1 | 64.7 | 76 | 0.0 |
| 1 | on, 2000 annotations, caching off | zoom-in | canvas | 7.86 | 17.30 | 17.63 | 5 | 0 | 562 | 0.345 | 0.790 | 5.242 | 6.762 | 0.0 | 37.7 | 70 | 0.0 |
| 1 | on, 2000 annotations, caching off | pan-fast | canvas | 8.13 | 12.77 | 13.77 | 2 | 0 | 929 | 0.701 | 1.128 | 5.012 | 6.100 | 0.0 | 79.7 | 171 | 0.0 |
| 1 | off | zoom-in | canvas | 0.60 | 1.97 | 2.81 | 6 | 0 | 5175 | 0.188 | 0.683 | 0.000 | 0.000 | 0.0 | 46.2 | 252 | 0.0 |
| 1 | off | pan-fast | canvas | 0.98 | 2.22 | 3.20 | 0 | 0 | 6657 | 0.335 | 0.842 | 0.000 | 0.000 | 0.0 | 74.7 | 205 | 0.0 |

## End of zoom to fully loaded

Median over repetitions, until every cell reports fully loaded. First visit to each level.

| Cells | Overlay | Stop | Screen px per image px | Canvas | WebGL |
| --- | --- | --- | --- | --- | --- |
| 1 | on, 0 annotations, caching on | 1 | 0.063 | 217 | – |
| 1 | on, 0 annotations, caching on | 2 | 0.158 | 73 | – |
| 1 | on, 0 annotations, caching on | 3 | 0.398 | 1 | – |
| 1 | on, 0 annotations, caching on | 4 | 1.000 | 1 | – |
| 1 | on, 0 annotations, caching off | 1 | 0.063 | 220 | – |
| 1 | on, 0 annotations, caching off | 2 | 0.158 | 70 | – |
| 1 | on, 0 annotations, caching off | 3 | 0.398 | 1 | – |
| 1 | on, 0 annotations, caching off | 4 | 1.000 | 1 | – |
| 1 | on, 10 annotations, caching on | 1 | 0.063 | 228 | – |
| 1 | on, 10 annotations, caching on | 2 | 0.158 | 87 | – |
| 1 | on, 10 annotations, caching on | 3 | 0.398 | 2 | – |
| 1 | on, 10 annotations, caching on | 4 | 1.000 | 2 | – |
| 1 | on, 10 annotations, caching off | 1 | 0.063 | 218 | – |
| 1 | on, 10 annotations, caching off | 2 | 0.158 | 79 | – |
| 1 | on, 10 annotations, caching off | 3 | 0.398 | 2 | – |
| 1 | on, 10 annotations, caching off | 4 | 1.000 | 1 | – |
| 1 | on, 100 annotations, caching on | 1 | 0.063 | 242 | – |
| 1 | on, 100 annotations, caching on | 2 | 0.158 | 105 | – |
| 1 | on, 100 annotations, caching on | 3 | 0.398 | 8 | – |
| 1 | on, 100 annotations, caching on | 4 | 1.000 | 4 | – |
| 1 | on, 100 annotations, caching off | 1 | 0.063 | 223 | – |
| 1 | on, 100 annotations, caching off | 2 | 0.158 | 89 | – |
| 1 | on, 100 annotations, caching off | 3 | 0.398 | 2 | – |
| 1 | on, 100 annotations, caching off | 4 | 1.000 | 2 | – |
| 1 | on, 500 annotations, caching on | 1 | 0.063 | 281 | – |
| 1 | on, 500 annotations, caching on | 2 | 0.158 | 130 | – |
| 1 | on, 500 annotations, caching on | 3 | 0.398 | 55 | – |
| 1 | on, 500 annotations, caching on | 4 | 1.000 | 74 | – |
| 1 | on, 500 annotations, caching off | 1 | 0.063 | 246 | – |
| 1 | on, 500 annotations, caching off | 2 | 0.158 | 108 | – |
| 1 | on, 500 annotations, caching off | 3 | 0.398 | 10 | – |
| 1 | on, 500 annotations, caching off | 4 | 1.000 | 4 | – |
| 1 | on, 2000 annotations, caching on | 1 | 0.063 | 390 | – |
| 1 | on, 2000 annotations, caching on | 2 | 0.158 | 186 | – |
| 1 | on, 2000 annotations, caching on | 3 | 0.398 | 111 | – |
| 1 | on, 2000 annotations, caching on | 4 | 1.000 | 251 | – |
| 1 | on, 2000 annotations, caching off | 1 | 0.063 | 297 | – |
| 1 | on, 2000 annotations, caching off | 2 | 0.158 | 150 | – |
| 1 | on, 2000 annotations, caching off | 3 | 0.398 | 55 | – |
| 1 | on, 2000 annotations, caching off | 4 | 1.000 | 26 | – |
| 1 | off | 1 | 0.063 | 234 | – |
| 1 | off | 2 | 0.158 | 72 | – |
| 1 | off | 3 | 0.398 | 1 | – |
| 1 | off | 4 | 1.000 | 1 | – |
