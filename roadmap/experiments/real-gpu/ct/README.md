# Larger CT volumes on a real GPU, December 22, 2026

Real CT volumes and a 1,600-slice phantom, on the same machine and browser as [the first run](../README.md). The runs went one at a time.

## Runs

| Run                | Data                                             | Branch and commit                      | Exit | Time  |
| ------------------ | ------------------------------------------------ | -------------------------------------- | ---- | ----- |
| `ct-wholebody`     | ENHANCE.PET 1.6k case 1215, 512x512x975, 488 MiB | `claude/poc-volume-ct` 87a6869         | 0    | 489 s |
| `ct-highres`       | CPTAC-LUAD C3N-03765, 1024x1024x606, 1,212 MiB   | `claude/poc-volume-ct` 87a6869         | 1    | 457 s |
| `ct-phantom-1600`  | Phantom, 512x512x1600, 800 MiB                   | `claude/poc-volume-ct` 87a6869         | 1    | 501 s |
| `ct-pixel-highres` | Middle slice of the CPTAC-LUAD volume            | `claude/poc-pixel-pipeline-ct` 66d24f6 | 0    | 186 s |

Both real volumes are CC BY 4.0. The CPTAC-LUAD citation is doi:10.7937/k9/tcia.2018.pat12tbs; `fetch-data` records the citation for each. The images themselves are not in this folder.

Both exit codes of 1 come from one step, `bench webgl2 r32f`: the GPU refused the 32-bit float volume texture (2,424 and 1,600 MiB) with GL error 0x502. Every other step passed.

To run these again, see [RUNBOOK.md](../RUNBOOK.md).

`results/niivue-check/` is an extra run, not in the instructions. It repeats only the 3D step at four sizes, to test the slow whole-body rotation. `*.gpu-mem.txt` and `*.gpu.txt` sample `nvidia-smi` during each run, for the whole system. About 530 MiB was in use before each run.

## Frame rates by size

Canvas drawer, 18 annotations, median of three runs. The first column is the first run's phantom.

| Movement                        | 512x512x400 | 512x512x975 | 1024x1024x606 | 512x512x1600 |
| ------------------------------- | ----------- | ----------- | ------------- | ------------ |
| Axial scroll, one thread        | 60          | 60          | 60            | 60           |
| Sagittal scroll, one thread     | 60          | 60          | 47.4          | 39.1         |
| Sagittal scroll, workers        | 60          | 60          | 60            | 59.5         |
| Linked crosshair, one thread    | 60          | 50.0        | 27.5          | 26.5         |
| Linked crosshair, sagittal copy | 60          | 60          | 35.8          | 34.3         |
| Linked crosshair, workers       | 60          | 60          | 60            | 46.5         |
| Oblique rotation, one thread    | 60          | 60          | 60            | 60           |

The 3D view (Niivue), rotating:

| Volume                    | fps        | Allocated by the page | Added GPU memory, approx. |
| ------------------------- | ---------- | --------------------- | ------------------------- |
| Phantom, 400 slices       | 59.0       | 602 MiB               | 590 MiB                   |
| Phantom, 700 slices       | 9.7        | 1,052 MiB             | 330 MiB                   |
| Phantom, 975 slices       | 8.4        | 1,464 MiB             | 470 MiB                   |
| Whole-body CT, 975 slices | 3.1, twice | 1,464 MiB             | 470 MiB                   |

The same step on the laptop's Intel graphics (UHD, TGL GT1), in hybrid mode. This was a short run, with 30 frames per size instead of 120:

| Volume                    | Intel fps | NVIDIA fps |
| ------------------------- | --------- | ---------- |
| Phantom, 400 slices       | 59.4      | 59.0       |
| Phantom, 700 slices       | 59.4      | 9.7        |
| Phantom, 975 slices       | 59.4      | 8.4        |
| Whole-body CT, 975 slices | 20.6      | 3.1        |

The weaker GPU being faster fits the memory explanation below, because Intel graphics use system memory for everything. The results are in `results/niivue-check-intel/`.

## Read these before using the numbers

- **"SwiftShader" labels are wrong here too.** The text is hard-coded; these runs used the NVIDIA GPU.
- **The cause of the slow 3D view is an inference.** From 700 slices up, the memory added on the GPU matches the 16-bit volume alone. The RGBA texture Niivue also makes (700 to 975 MiB) does not appear there, so it is probably in system memory. That would explain the sudden drop. It was not tested directly.
- **WebGL errors around `solid.html` come with the 20-cell test,** which goes past Chrome's 16 contexts. The first run has the same ones.
- **The pixel comparison differs more on real data.** See "VOI drawer vs a stock OSD drawer" in `ct-pixel-highres.log`. Nobody has looked into why.

The whole-slide drawer runs are in [drawer/](../drawer/README.md). `results/drawer-gpu-probe.log` has their GPU probes, including the failed Intel one.

Home directory paths were replaced with `/home/USER`. Nothing else in the results was edited.
