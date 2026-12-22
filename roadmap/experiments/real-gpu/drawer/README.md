# Canvas or WebGL on a whole-slide image, December 22, 2026

OpenSeadragon's canvas drawer against its stock WebGL drawer, on the same machine and browser as [the first run](../README.md). On the NVIDIA GPU the two are close: WebGL draws a typical frame 5-12% faster once tiles are cached, and has more slow frames while tiles load. On the laptop's Intel graphics canvas is clearly faster: WebGL takes about 40% longer per frame.

## Runs

Bench: `claude/bench-drawer` c4e2522. Slide: CAMELYON16 `normal_108.tif` (CC0, md5 3714c9bb0d83aa0702aa48526dc340c1), 45,056 x 35,840 px, converted with the bench's `fetch-data --from`. Each run is 36 page loads: two drawers, 1, 4 and 9 cells, overlay on and off, three repetitions. None failed.

| Folder                      | Settings                                                                  | Time   |
| --------------------------- | ------------------------------------------------------------------------- | ------ |
| `drawer-nvidia`             | 1600x900, capped at 60 fps                                                | 1053 s |
| `drawer-nvidia-uncapped`    | 1600x900, uncapped                                                        | 793 s  |
| `drawer-nvidia-uncapped-4k` | 1920x1080 at device pixel ratio 2, uncapped                               | 1198 s |
| `drawer-intel-uncapped`     | Intel UHD Graphics (TGL GT1), 1600x900, uncapped                          | 787 s  |
| `drawer-intel-uncapped-4k`  | Intel UHD Graphics (TGL GT1), 1920x1080 at device pixel ratio 2, uncapped | 1600 s |

The Intel runs came after switching the laptop's BIOS to hybrid graphics. Each folder has `summary.md` (start here), `results.json`, the log and samples of GPU memory (NVIDIA) or clock and CPU temperature (Intel). `aggregate.py` computes the averages below. `raw.json` and the screenshots were left out for size.

To run these again, see [RUNBOOK.md](../RUNBOOK.md).

## Results

WebGL frame time divided by canvas, paired by repetition: the geometric mean over every gesture, cell count and overlay setting. Below 1 means WebGL is faster.

| Run               | Cached, median | Cached, p95 | Loading, median | Loading, p95 |
| ----------------- | -------------- | ----------- | --------------- | ------------ |
| NVIDIA, 1600x900  | 0.88           | 0.87        | 0.87            | 1.46         |
| NVIDIA, 4K pixels | 0.95           | 0.96        | 0.93            | 1.36         |
| Intel, 1600x900   | 1.40           | 1.33        | 1.37            | 2.87         |
| Intel, 4K pixels  | 1.42           | 1.37        | 1.50            | 2.24         |

Frames over 16.7 ms while tiles load for the first time:

| Run               | Canvas        | WebGL          |
| ----------------- | ------------- | -------------- |
| NVIDIA, capped    | 1 of 3,493    | 8 of 3,491     |
| NVIDIA, 1600x900  | 15 of 36,337  | 171 of 34,789  |
| NVIDIA, 4K pixels | 160 of 11,071 | 543 of 8,815   |
| Intel, 1600x900   | 26 of 33,155  | 477 of 16,337  |
| Intel, 4K pixels  | 401 of 7,652  | 1,115 of 3,811 |

- On Intel at 4K pixels with 9 cells and the overlay on, neither drawer stays under 16.7 ms with tiles cached: median frames are 16.3-20.6 ms on canvas and 20.1-24.5 ms on WebGL.
- On NVIDIA with tiles cached and the cap on, each drawer dropped 29 of about 10,800 frames. Nearly all were in one case: 9 cells, overlay on, `pan-magnified`.
- The annotation overlay costs a lot, on both GPUs. With tiles cached, turning it on multiplies the median frame time by 1.3 at 1 cell and about 2 at 4 and 9 cells (1.3, 1.7 and 1.8 at 4K) on NVIDIA. That averages both drawers. On Intel it is 1.3 to 2.1, depending on drawer, size and cells.
- The two drawers' screenshots match: at most 0.12% of pixels differ by more than 16 levels on NVIDIA, and 0.27% on Intel.

## Limits

- One laptop, so one GPU of each kind.
- The CPU reached 100 C in both Intel runs, so clocks may have been held back. The drawers alternate within each repetition, which spreads that over both.
- On Intel at 4K pixels with 4 cells, canvas frame times are uneven (p95 up to three times the median), so the median ratios there may overstate the gap. The p95 ratios are smaller.
- With hybrid graphics on, `--gpu nvidia` did not select the NVIDIA GPU at this commit (`results/gpu-probe-hybrid.log`); later commits of the bench fix that. The NVIDIA runs used discrete mode.
- The 4K run has the pixel count of a 4K panel, but the display is not one.
- The summary averages hide large swings between gestures. The 4-cell results with the overlay on vary most.
- All cells move together here. In osdlabel only the active one does.

Home directory paths were replaced with `/home/USER`. Nothing else in the results was edited.
