#!/usr/bin/env bash
# Runs osdlabel's Q16 real-GPU benchmarks (roadmap/README.md, "Rerunning the
# benchmarks on a real GPU"), one at a time, in headed Google Chrome.
#   ./run.sh prepare            worktrees, installs, builds, models, source video
#   ./run.sh bench [name...]    default: pixel-pipeline frame-axis volume sam video
#   ./run.sh sam-webgpu         SAM on WebGPU with enough repeats (after prepare)
# Results: $BENCH_HOME/runs/<stamp>-first/<name>.{json,log}, plus status.tsv and
# env.txt. See RUNBOOK.md.
set -uo pipefail
. "$(dirname "$0")/bench-lib.sh"
B=$BENCH_HOME
declare -A COMMIT=(
  [pixel-pipeline]=d2d7cb7afdff4e88787310ac435d5cb0d9ab1d4c
  [frame-axis]=275c43c03305da9242608f0a478e3b8c1b653557
  [volume]=16895306f7fbe82bded7af1080ba2aad12ee1cb6
  [sam]=39579b8e44d03b7dd6aa45c988c15b9df76faf45
  [video]=0616a9a841e1be8577dc51925021d3150608c752
)
ALL=(pixel-pipeline frame-axis volume sam video)
export PATH="$B/tools/bin:$PATH" POC_PYTHON="$B/tools/bin/python3"
wt() { echo "$B/wt/$1"; }

prepare() {
  local fail=0
  if [ ! -x "$B/tools/bin/ffmpeg" ]; then
    python3 -m venv "$B/tools" &&
      "$B/tools/bin/pip" -q install numpy imageio-ffmpeg &&
      ln -sf "$("$B/tools/bin/python3" -c 'import imageio_ffmpeg as i; print(i.get_ffmpeg_exe())')" "$B/tools/bin/ffmpeg" || fail=1
  fi
  # Optional: the SAM bench's low-res decoder and int8 variants.
  "$B/tools/bin/pip" -q install onnx onnxruntime sympy || say "no onnx: SAM uses the full decoder, no int8 rows"
  for n in "${ALL[@]}"; do
    local d; d=$(wt "$n")
    say "prepare $n"
    checkout "$n" "claude/poc-$n" "${COMMIT[$n]}" || { fail=1; continue; }
    ( cd "$d" && pnpm install --frozen-lockfile --config.strict-dep-builds=false &&
      case $n in
        pixel-pipeline) pnpm exec turbo run build --filter=@osdlabel/poc-pixel-pipeline^... --filter=@osdlabel/dev^... ;;
        frame-axis)     pnpm exec turbo run build --filter='./packages/*' ;;
        *)              pnpm exec turbo run build --filter="@osdlabel/poc-$n^..." ;;
      esac &&
      case $n in
        sam)   pnpm --filter @osdlabel/poc-sam fetch-models ;;
        video) python3 apps/poc-video/scripts/gen-videos.py --only h264-1080p-60-g60-bf ;;
      esac ) > "$B/prepare-$n.log" 2>&1 && say "ok $n" || { say "FAILED $n (prepare-$n.log)"; fail=1; }
  done
  return $fail
}

gpu_check() {
  cat > "$(wt pixel-pipeline)/apps/poc-pixel-pipeline/.gpu-check.mjs" <<'JS'
import { chromium } from 'playwright';
const b = await chromium.launch({ executablePath: process.argv[2], headless: false, args: ['--no-sandbox', '--enable-unsafe-webgpu'] });
const p = await b.newPage();
await p.goto('chrome://version');
const r = await p.evaluate(async () => {
  const gl = document.createElement('canvas').getContext('webgl2');
  const e = gl?.getExtension('WEBGL_debug_renderer_info');
  let n = 0; const t0 = performance.now();
  await new Promise((d) => { const f = () => (performance.now() - t0 > 2000 ? d() : (n++, requestAnimationFrame(f))); requestAnimationFrame(f); });
  return { webgl: e ? gl.getParameter(e.UNMASKED_RENDERER_WEBGL) : null, rafFps: +(n / 2).toFixed(1) };
});
console.log(JSON.stringify({ chrome: b.version(), ...r }));
await b.close();
process.exit(!r.webgl || /swiftshader|llvmpipe|software/i.test(r.webgl) ? 3 : 0);
JS
  ( cd "$(wt pixel-pipeline)/apps/poc-pixel-pipeline" && node .gpu-check.mjs "$CHROME"; r=$?; rm -f .gpu-check.mjs; exit $r )
}

bench() {
  local names=("$@"); [ ${#names[@]} -gt 0 ] || names=("${ALL[@]}")
  new_run first; local out=$OUT
  gpu_check | tee -a "$out/env.txt"; [ "${PIPESTATUS[0]}" = 0 ] || { say "no hardware WebGL in headed Chrome: stopping"; exit 3; }
  local bad=0
  for n in "${names[@]}"; do
    local a="$(wt "$n")/apps/poc-$n" j="$out/$n.json" t0=$SECONDS rc
    say "bench $n (load $(cut -d' ' -f1 /proc/loadavg))"; touch "$out/.start-$n"
    ( cd "$a" && case $n in
        pixel-pipeline) node scripts/run.mjs --channel chrome --headed --out "$j" ;;
        frame-axis)     node scripts/bench.mjs --headed --channel chrome --out "$out/frame-axis" && cp "$out/frame-axis/results.json" "$j" ;;
        volume)         node scripts/run.mjs --headed --chromium "$CHROME" --out "$j" ;;
        sam)            node scripts/bench.mjs --chromium "$CHROME" --headed --webgpu-models mobile_sam,sam2_tiny_real --out "$j" ;;
        video)          node scripts/bench.mjs --only h2 --chromium "$CHROME" --headed &&
                        cp "$(find results -name 'run-*.json' -newer "$out/.start-$n" | sort | tail -1)" "$j" ;;
      esac ) > "$out/$n.log" 2>&1; rc=$?
    printf '%s\t%s\t%ss\n' "$n" "$rc" "$((SECONDS - t0))" | tee -a "$out/status.tsv"
    [ $rc = 0 ] || bad=1
  done
  say "done: $out"; return $bad
}

cmd=${1:-}; shift || true
case $cmd in
  prepare) prepare ;;
  bench) keep_awake bench "$@"; bench "$@" ;;
  sam-webgpu)
    keep_awake sam-webgpu; new_run sam-webgpu
    CHROME=$CHROME run_one sam-webgpu-repeated node "$HERE/sam-webgpu.mjs" "$(wt sam)/apps/poc-sam" "$OUT/sam-webgpu-repeated.json"
    exit $BAD ;;
  *) sed -n 2,9p "$0"; exit 2 ;;
esac
