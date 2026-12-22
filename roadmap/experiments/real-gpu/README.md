# Real-GPU benchmark run, December 22, 2026

The raw output behind question 16 in [roadmap.md](../../roadmap.md): the five proof-of-concept benchmarks, run on real hardware instead of SwiftShader. All five exited 0.

Two later runs from the same day have their own folders: larger CT volumes in [ct/](ct/README.md), and canvas against WebGL on a whole-slide image in [drawer/](drawer/README.md).

To run any of this again, see [RUNBOOK.md](RUNBOOK.md).

## Machine

NVIDIA RTX A2000 Laptop GPU (driver 595.112.13), Intel i9-11950H (16 threads), Linux 7.3.10, Google Chrome 159.0.8154.112, headed, on a 60 Hz display. Chrome's WebGL renderer was checked before the run (`results/env.txt`). The benchmarks ran one at a time.

## Files

| Benchmark                                    | Branch and commit                   | Time        | Results                             |
| -------------------------------------------- | ----------------------------------- | ----------- | ----------------------------------- |
| Pixel pipeline (drawer, windowing, contexts) | `claude/poc-pixel-pipeline` d2d7cb7 | 318 s       | `results/pixel-pipeline.{json,log}` |
| Frame axis (stacks, cine)                    | `claude/poc-frame-axis` 275c43c     | 1550 s      | `results/frame-axis.{json,log}`     |
| Volume (MPR, Niivue)                         | `claude/poc-volume` 1689530         | 401 s       | `results/volume.{json,log}`         |
| SAM                                          | `claude/poc-sam` 39579b8            | 786 s       | `results/sam.{json,log}`            |
| SAM on WebGPU, repeated                      | `claude/poc-sam` 39579b8            | under 3 min | `results/sam-webgpu-repeated.json`  |
| Video (H2 only)                              | `claude/poc-video` 0616a9a          | 1099 s      | `results/video.{json,log}`          |

Each log ends with that benchmark's summary tables. `run.sh` prepares and runs the five benchmarks, and the extra SAM run (`sam-webgpu.mjs`).

## Read these before using the numbers

- **"SwiftShader" labels are wrong here.** Several table headings and JSON notes hard-code that word. This run used the NVIDIA GPU.
- **60 fps means at least 60.** The display caps it, so equal frame rates do not show equal headroom.
- **Use `sam-webgpu-repeated.json` for WebGPU timings.** `sam.json` has 0 or 1 repeats for them, and its encoder figures are first calls. The extra run has 10 encodes and 20 decodes.
- **The int8 speed suite did not run.** Its tables in `sam.log` are empty because the `sympy` Python package was missing, so one model was not built. `run.sh prepare` now builds it, but the suite has not been rerun.
- **WebGL errors in `pixel-pipeline.log` come with the context tests,** which open more than Chrome's 16 contexts on purpose.
- **One laptop GPU only.** The iPad is not covered; it needs the profile in #262.

Home directory paths were replaced with `/home/USER`. Nothing else in the results was edited.
