#!/usr/bin/env bash
# Larger CT volumes: 2D views, 3D view and 16-bit windowing. See RUNBOOK.md.
#   ./run-ct.sh prepare
#   ./run-ct.sh bench  [wholebody highres phantom-1600 pixel-highres]   default: all, about 27 minutes
#   ./run-ct.sh niivue                                      the 3D view at four sizes, about 5 minutes
# EXTRA adds bench options, such as --quick.
set -uo pipefail
. "$(dirname "$0")/bench-lib.sh"
V=$BENCH_HOME/wt/ct-volume/apps/poc-volume; P=$BENCH_HOME/wt/ct-pixel/apps/poc-pixel-pipeline
command -v nvidia-smi >/dev/null && SENSOR=${SENSOR:-nvidia}
vol() { local n=$1; shift; ( cd "$V" && node scripts/run.mjs --headed --chromium "$CHROME" "$@" ${EXTRA:-} --out "$OUT/$n.json" ); }
pix() { ( cd "$P" && node scripts/run.mjs --channel chrome --headed --only h2,h3 --ct "$V/data/highres-1024x1024x606.nii" ${EXTRA:-} --out "$OUT/ct-pixel-highres.json" ); }
cmd=${1:-}
case $cmd in
prepare)
  checkout ct-volume claude/poc-volume-ct 87a68695ccc2370c34e130ea87a5dcc9bdee581d &&
    checkout ct-pixel claude/poc-pixel-pipeline-ct 66d24f630413a06377a59a70a78b49c2503e9844 || exit 1
  ( cd "$BENCH_HOME/wt/ct-volume" && pnpm install --frozen-lockfile --config.strict-dep-builds=false &&
    pnpm exec turbo run build --filter='@osdlabel/poc-volume^...' && cd "$V" && pnpm fetch-data ) &&
    ( cd "$BENCH_HOME/wt/ct-pixel" && pnpm install --frozen-lockfile --config.strict-dep-builds=false &&
      pnpm exec turbo run build --filter='@osdlabel/poc-pixel-pipeline^...' ) ;;
bench)
  keep_awake "$@"; shift; new_run ct
  [ $# -gt 0 ] || set -- wholebody highres phantom-1600 pixel-highres
  for n in "$@"; do case $n in
    wholebody) run_one ct-wholebody vol ct-wholebody --volume data/wholebody-512x512x975.nii.gz ;;
    highres) run_one ct-highres vol ct-highres --volume data/highres-1024x1024x606.nii --only bench,mpr,solid ;;
    phantom-1600) run_one ct-phantom-1600 vol ct-phantom-1600 --dims 512x512x1600 --only bench,mpr,solid ;;
    pixel-highres) run_one ct-pixel-highres pix ;;
    *) say "unknown bench $n"; BAD=1 ;;
  esac; done
  say "done: $OUT"; exit $BAD ;;
niivue)
  keep_awake "$@"; new_run niivue
  for z in 400 700 975; do run_one phantom-$z vol phantom-$z --only niivue --dims 512x512x$z; done
  run_one wholebody vol wholebody --only niivue --volume data/wholebody-512x512x975.nii.gz
  grep -HE '^(rotate|GL alloc)' "$OUT"/*.log | sed "s#$OUT/##"
  say "done: $OUT"; exit $BAD ;;
*) sed -n 2,6p "$0"; exit 2 ;;
esac
