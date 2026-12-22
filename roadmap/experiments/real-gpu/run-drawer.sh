#!/usr/bin/env bash
# Canvas against WebGL drawer on a whole-slide image. See RUNBOOK.md.
#   ./run-drawer.sh prepare
#   ./run-drawer.sh probe  nvidia|intel        which GPU does Chrome get? (seconds)
#   ./run-drawer.sh bench  nvidia|intel        40-51 minutes
#   ./run-drawer.sh tables <run folder>        the averages in drawer/README.md
# DRAWER_REF picks another commit of the bench; EXTRA adds bench options.
set -uo pipefail
. "$(dirname "$0")/bench-lib.sh"
D=$BENCH_HOME/wt/drawer
db() { ( cd "$D" && pnpm --filter @osdlabel/bench-drawer bench "$@" ${EXTRA:-} ); }
cmd=${1:-}; gpu=${2:-}
case $cmd in probe | bench) [[ $gpu =~ ^(nvidia|intel)$ ]] || cmd= ;; esac
case $cmd in
prepare)
  checkout drawer claude/bench-drawer "${DRAWER_REF:-origin/claude/bench-drawer}" || exit 1
  cd "$D" && pnpm install --frozen-lockfile &&
    pnpm exec turbo build --filter='@osdlabel/bench-drawer^...' &&
    pnpm --filter @osdlabel/bench-drawer fetch-data ;;
probe) db --probe --gpu "$gpu" && db --probe --gpu "$gpu" --uncapped ;;
bench)
  keep_awake "$@"
  db --probe --gpu "$gpu" || { say "Chrome is not on the $gpu GPU: stopping"; exit 3; }
  SENSOR=$gpu; new_run "drawer-$gpu"
  [ "$gpu" = nvidia ] && run_one drawer-nvidia db --gpu nvidia --out "$OUT/drawer-nvidia"
  run_one "drawer-$gpu-uncapped" db --gpu "$gpu" --uncapped --out "$OUT/drawer-$gpu-uncapped"
  run_one "drawer-$gpu-uncapped-4k" db --gpu "$gpu" --uncapped --dpr 2 --window 1920x1080 --out "$OUT/drawer-$gpu-uncapped-4k"
  python3 "$HERE/drawer/aggregate.py" "$OUT"/*/results.json | tee "$OUT/averages.txt"
  say "done: $OUT"; exit $BAD ;;
tables) python3 "$HERE/drawer/aggregate.py" "${2:?run folder}"/*/results.json ;;
*) sed -n 2,7p "$0"; exit 2 ;;
esac
