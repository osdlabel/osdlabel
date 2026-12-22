# Canvas or WebGL on a whole-slide image, December 22, 2026

OpenSeadragon's canvas drawer against its stock WebGL drawer, on the same machine and browser as [the first run](../README.md). The two are close on this GPU. WebGL draws a typical frame 5-12% faster once tiles are cached, and has more slow frames while tiles load.

## Runs

Bench: `claude/bench-drawer` c4e2522. Slide: CAMELYON16 `normal_108.tif` (CC0, md5 3714c9bb0d83aa0702aa48526dc340c1), 45,056 x 35,840 px, converted with the bench's `fetch-data --from`. Each run is 36 page loads: two drawers, 1, 4 and 9 cells, overlay on and off, three repetitions. None failed.

| Folder                      | Settings                                    | Time   |
| --------------------------- | ------------------------------------------- | ------ |
| `drawer-nvidia`             | 1600x900, capped at 60 fps                  | 1053 s |
| `drawer-nvidia-uncapped`    | 1600x900, uncapped                          | 793 s  |
| `drawer-nvidia-uncapped-4k` | 1920x1080 at device pixel ratio 2, uncapped | 1198 s |

Each folder has `summary.md` (start here), `results.json`, the log and GPU memory samples. `raw.json` and the screenshots were left out for size.

## Results

WebGL frame time divided by canvas, paired by repetition: the geometric mean over every gesture, cell count and overlay setting. Below 1 means WebGL is faster.

| Run                 | Cached, median | Cached, p95 | Loading, median | Loading, p95 |
| ------------------- | -------------- | ----------- | --------------- | ------------ |
| Uncapped, 1600x900  | 0.88           | 0.87        | 0.87            | 1.46         |
| Uncapped, 4K pixels | 0.95           | 0.96        | 0.93            | 1.36         |

Frames over 16.7 ms while tiles load for the first time:

| Run                 | Canvas        | WebGL         |
| ------------------- | ------------- | ------------- |
| Capped              | 1 of 3,493    | 8 of 3,491    |
| Uncapped, 1600x900  | 15 of 36,337  | 171 of 34,789 |
| Uncapped, 4K pixels | 160 of 11,071 | 543 of 8,815  |

- With tiles cached and the cap on, each drawer dropped 29 of about 10,800 frames. Nearly all were in one case: 9 cells, overlay on, `pan-magnified`.
- The annotation overlay costs more than the choice of drawer. With tiles cached, turning it on multiplies the median frame time by 1.3 at 1 cell and about 2 at 4 and 9 cells (1.3, 1.7 and 1.8 at 4K). That averages both drawers.
- The two drawers' screenshots match: at most 0.12% of pixels differ by more than 16 levels.

## Limits

- One strong laptop GPU. The Intel runs were not done, because the machine exposes no Intel GPU.
- The 4K run has the pixel count of a 4K panel, but the display is not one.
- The summary averages hide large swings between gestures. The 4-cell results with the overlay on vary most.
- All cells move together here. In osdlabel only the active one does.

Home directory paths were replaced with `/home/USER`. Nothing else in the results was edited.
