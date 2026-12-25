# Rerunning the real-GPU benchmarks

How to repeat every benchmark in this folder, on this machine or another. Three scripts cover them, and each has a `prepare` and a `bench` step:

| Script          | What it measures                                       | Time to run                               | Results so far              |
| --------------- | ------------------------------------------------------ | ----------------------------------------- | --------------------------- |
| `run-drawer.sh` | Canvas against WebGL on a whole-slide image            | NVIDIA about 70 min, Intel about 55 min   | [drawer/](drawer/README.md) |
| `run-ct.sh`     | Larger CT volumes: 2D views, 3D view, 16-bit windowing | 27 min, plus 5 min for `niivue`           | [ct/](ct/README.md)         |
| `run.sh`        | The five proof-of-concept benches                      | 69 min, plus under 3 min for `sam-webgpu` | [README.md](README.md)      |

Times are from the first machine, a ThinkPad P15 Gen 2i. The drawer ones are scaled up from its 51 and 40 minutes, because the bench now does 4 repetitions instead of 3.

## Before you start

- Linux with a desktop session, Google Chrome, git, pnpm, Python 3 and `lspci`. The benches run in a visible browser window.
- Node: the first runs used v26.12.1 throughout, although the proof-of-concept branches name v24.14.0.
- About 5 GB of disk. Checkouts, downloads and results go to `BENCH_HOME`, by default `~/osdlabel-gpu-bench`, never into the repository. The checkouts are git worktrees of the repository you run the scripts from.
- `CHROME` sets the browser path (default `/usr/bin/google-chrome`).
- Mains power, other programs closed, the Chrome windows left visible. The scripts hold the screen awake with `kde-inhibit` or `gnome-session-inhibit`. Without either, turn off blanking and locking yourself.
- Run one script at a time.

## Which GPU

| To measure | BIOS graphics setting             | Check                          |
| ---------- | --------------------------------- | ------------------------------ |
| NVIDIA     | Discrete, as in the first results | `./run-drawer.sh probe nvidia` |
| Intel      | Hybrid                            | `./run-drawer.sh probe intel`  |

On the ThinkPad the setting is under Config, Display, Graphics Device (F1 at startup). In discrete mode the system has no Intel GPU at all.

`run-drawer.sh` can also pick the NVIDIA GPU in hybrid mode, but frames then reach the laptop's screen through the Intel GPU. Do not compare that with the discrete-mode results.

`run.sh` and `run-ct.sh` do not pick a GPU: Chrome uses the primary one, which is Intel in hybrid mode. `run.sh` stops if Chrome has only software rendering. `run-ct.sh` does not check, so look for the `renderer` in its JSON.

## The commands

From this folder:

```bash
./run-drawer.sh prepare          # 312 MiB download
./run-drawer.sh bench nvidia     # capped, uncapped, uncapped at 4K pixels
./run-drawer.sh bench intel      # uncapped, uncapped at 4K pixels

./run-ct.sh prepare              # 1.45 GB download
./run-ct.sh bench                # or name some: wholebody highres phantom-1600 pixel-highres
./run-ct.sh niivue               # only the 3D view, at four sizes

./run.sh prepare                 # SAM models, a generated video, a private Python environment
./run.sh bench                   # or name some: pixel-pipeline frame-axis volume sam video
./run.sh sam-webgpu
```

Results land in `$BENCH_HOME/runs/<time>-<family>/`: one JSON file or folder and one log per bench, `status.tsv` with exit codes and times, `env.txt` describing the machine, and `*.sensors.txt` (not from `run.sh bench`) with GPU and temperature samples.

For a quick trial, shorten a run with `EXTRA`. Its numbers mean nothing:

```bash
EXTRA="--cells 1 --reps 1 --duration 300" ./run-drawer.sh bench intel
EXTRA=--quick ./run-ct.sh bench pixel-highres
```

## What each bench is

| Bench               | Branch                         | Commit measured | Time            |
| ------------------- | ------------------------------ | --------------- | --------------- |
| Drawer              | `claude/bench-drawer`          | c4e2522         | 13-27 min a run |
| CT volumes, 3D view | `claude/poc-volume-ct`         | 87a6869         | 8 min each      |
| CT windowing        | `claude/poc-pixel-pipeline-ct` | 66d24f6         | 3 min           |
| Pixel pipeline      | `claude/poc-pixel-pipeline`    | d2d7cb7         | 5 min           |
| Frame axis          | `claude/poc-frame-axis`        | 275c43c         | 26 min          |
| Volume              | `claude/poc-volume`            | 1689530         | 7 min           |
| SAM                 | `claude/poc-sam`               | 39579b8         | 13 min          |
| Video               | `claude/poc-video`             | 0616a9a         | 18 min          |

The scripts pin these commits, except for the drawer bench: `run-drawer.sh` pins 68847ff, the reviewed version (pull request #265). `prepare` moves an existing checkout to the pinned commit. `DRAWER_REF=<commit> ./run-drawer.sh prepare` picks another, which you must have fetched.

68847ff times the same gestures as c4e2522, but defaults to 4 repetitions so that each drawer goes first equally often. The results in `drawer/` have 3, so each drawer went first twice in some cases and once in others: treat their small differences, such as the 5-12% on NVIDIA, as provisional. c4e2522 itself expects another slide, so it also needs `fetch-data --from` and `--dzi`.

The proof-of-concept branches cannot merge to main. If one is deleted, its commit goes with it, so keep the branches.

## Data

| Data                       | Source                                                                                                                | Licence      | Checksum                                                                                    |
| -------------------------- | --------------------------------------------------------------------------------------------------------------------- | ------------ | ------------------------------------------------------------------------------------------- |
| Whole slide, 45056x35840   | [CAMELYON16 `normal_108.tif`](https://camelyon-dataset.s3.amazonaws.com/CAMELYON16/images/normal_108.tif)             | CC0          | md5 `3714c9bb0d83aa0702aa48526dc340c1`                                                      |
| Whole-body CT, 512x512x975 | [ENHANCE.PET 1.6k, case 1215](https://enhance-pet-1-6k.s3.us-west-2.amazonaws.com/imaging-data/images/CT/1215.nii.gz) | CC BY 4.0    | sha256 `9eacd22e37561ab279ef3bce359a03b30304a877c77e35601f467ba80c6f9821`                   |
| Lung CT, 1024x1024x606     | CPTAC-LUAD C3N-03765, NCI Imaging Data Commons, series `adcd177a-13a6-4874-b25f-cfadefd6c0e0`                         | CC BY 4.0    | sha256 `57fe5483eba8e29009bf0b06583c87616410eb6a03bf6f7e562640b5f9312e58`, after conversion |
| MobileSAM encoder          | npm `@geti-ui/smart-tools` 1.7.0                                                                                      | Apache-2.0   | md5 `d15a14845cd1d3fc5a56f73d89143aa4`                                                      |
| SAM ViT-H decoder          | same package                                                                                                          | Apache-2.0   | md5 `effffb7be8f54ea5077630a75e805456`                                                      |
| SAM 2 tiny encoder         | npm `@annotorious/plugin-segment-anything` 0.5.0                                                                      | BSD-3-Clause | md5 `dda7f658e514fc3d21d29754e193069e`                                                      |
| SAM 2 tiny decoder         | same package                                                                                                          | BSD-3-Clause | md5 `10443c578b4b5483fd0e051bf8dfc6c5`                                                      |
| EfficientSAM-Ti encoder    | GitHub `yformer/EfficientSAM`, `main`                                                                                 | Apache-2.0   | md5 `8ec5b12be7e0188d80cd0bb3833ec40b`                                                      |
| EfficientSAM-Ti decoder    | same repository                                                                                                       | Apache-2.0   | md5 `bd0d2eca4e41bf6559065a8df2eb8ab3`                                                      |

The slide and CT checksums are checked by the download scripts. The model ones are not: they record what the first run used. Everything else (phantoms, the mammogram, the video, the SAM scenes) is generated by the benches. The model licences are as stated in the bench's `fetch-models.mjs`.

Never commit the data.

## Averages for the drawer tables

`summary.md` in each drawer result has the full tables. The averages in [drawer/README.md](drawer/README.md) come from:

```bash
python3 drawer/aggregate.py drawer/results/*/results.json
./run-drawer.sh tables "$BENCH_HOME/runs/latest-drawer-intel"   # a new run
```

- `cached all` and `loading all` give the ratio table: WebGL frame time divided by canvas, paired by repetition, as a geometric mean over gestures, cell counts and overlay settings.
- The brackets after each drawer hold frames over 16.7 ms, frames over 33 ms and all frames: the slow-frame table.
- `overlay on/off` gives the overlay's cost by cell count. `both` averages the two drawers.

A page load that failed is left out, together with its partner.

## Adding a target

1. Run what you need. `env.txt` records the machine, OS, CPU, GPUs, NVIDIA driver, display, Chrome, Node, mains power, load and starting temperature.
2. Copy the run here:

   ```bash
   ./collect.sh "$BENCH_HOME/runs/latest-drawer-intel" <machine>/drawer-intel
   ```

   It goes to `targets/<machine>/<family>/`, without `raw.json` and images, and with your home folder's path replaced. It lists mentions of your user and host name to check: this repository is public. Use one machine name for all its runs, such as `thinkpad-x1-gen9`.

3. Add `targets/<machine>/README.md` with what the scripts cannot know:
   - the BIOS graphics setting (discrete or hybrid)
   - the display's refresh rate and scale, and whether it is the laptop's own
   - the Mesa version, for Intel or AMD
   - the thermal state: peak temperature in `*.sensors.txt`, power profile, whether clocks dropped
   - anything that failed or was skipped
4. Add a row below.
5. `git add -f` the folder: the repository ignores `*.log`.

| Target                                 | GPUs                                         | Runs                                                         | Where                                                                        |
| -------------------------------------- | -------------------------------------------- | ------------------------------------------------------------ | ---------------------------------------------------------------------------- |
| ThinkPad P15 Gen 2i, December 22, 2026 | NVIDIA RTX A2000 Laptop, Intel UHD (TGL GT1) | All                                                          | `results/`, `ct/results/`, `drawer/results/`: from before `targets/` existed |
| ThinkPad P15 Gen 2i, December 25, 2026 | Same, hybrid mode                            | Object cache on and off (#274); decoration bench calibration | [targets/thinkpad-p15-gen2i/](targets/thinkpad-p15-gen2i/README.md)          |

Compare ratios between machines (WebGL against canvas, workers against one thread) before absolute times. Compare absolute times only at the same window size, pixel ratio and display refresh rate.

These scripts do not cover tablets: they need desktop Linux.

## Known problems

- Tables and notes in the proof-of-concept logs say "SwiftShader". The text is hard-coded. Trust the reported renderer.
- `run-ct.sh bench` exits 1 on a GPU that refuses the 32-bit float volume texture. The first machine's NVIDIA GPU did, for `highres` and `phantom-1600`. The other steps still run, and the JSON lists the failure.
- The int8 SAM suite was skipped in the first run, for want of a Python package. `run.sh prepare` now builds its model, but the suite has not been rerun.
- `sam.json` has 0 or 1 repeats for WebGPU. Use `sam-webgpu` for those numbers.
- The 3D view can allocate 3.9 GiB on the GPU.
- The CPU of the first machine reached 100 C in the Intel drawer runs.
