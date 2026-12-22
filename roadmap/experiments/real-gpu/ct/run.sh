#!/usr/bin/env bash
# Second round: whole-slide drawer bench (NVIDIA) and larger real CT volumes, one at a time.
#   ./run2.sh probe | ./run2.sh bench [drawer] [drawer-intel] [ct]
set -uo pipefail
B=$(cd "$(dirname "$0")" && pwd); C=/usr/bin/google-chrome
if [ "${1:-}" = bench ] && [ -z "${INHIBITED:-}" ]; then INHIBITED=1 exec kde-inhibit --power --screenSaver "$0" "$@"; fi
export CI=1 TURBO_TELEMETRY_DISABLED=1
# Intel runs must not poll nvidia-smi: it keeps waking the idle NVIDIA GPU.
mem() { if [ -n "${INTEL:-}" ]; then echo "$(cat /sys/class/drm/card1/gt_act_freq_mhz) MHz, $(($(cat $(grep -l x86_pkg_temp /sys/class/thermal/thermal_zone*/type | head -1 | sed s/type/temp/)) / 1000)) C"; return; fi
  nvidia-smi --query-gpu=memory.used,memory.total,temperature.gpu --format=csv,noheader; }
D="$B/wt/drawer"; V="$B/wt/ct-volume/apps/poc-volume"; P="$B/wt/ct-pixel/apps/poc-pixel-pipeline"
db() { ( cd "$D" && pnpm --filter @osdlabel/bench-drawer bench "$@" ); }
case ${1:-} in
probe) for g in nvidia intel; do echo "== $g"; db --probe --gpu $g; echo "exit $?"; done; exit ;;
bench) shift ;;
*) sed -n 2,3p "$0"; exit 2 ;;
esac
O="$B/runs/$(date +%Y%m%d-%H%M%S)-round2"; mkdir -p "$O"; ln -sfn "$O" "$B/runs/latest2"
{ date -Is; uname -r; lspci | grep -E "VGA|3D"; nvidia-smi --query-gpu=name,driver_version --format=csv,noheader; } > "$O/env.txt"
bad=0
run() { # name command...
  local n=$1 t=$SECONDS rc m; shift; m=$(mem)
  echo "[$(date +%T)] $n (gpu before: $m, load $(cut -d' ' -f1 /proc/loadavg))"
  ( while :; do echo "$(date +%T) $(mem)"; sleep 5; done ) > "$O/$n.gpu-mem.txt" & local w=$!
  "$@" > "$O/$n.log" 2>&1; rc=$?; kill $w; wait $w 2>/dev/null
  printf '%s\t%s\t%ss\tgpu before %s\n' "$n" "$rc" "$((SECONDS - t))" "$m" | tee -a "$O/status.tsv"
  [ $rc = 0 ] || bad=1
}
vol() { local n=$1; shift; ( cd "$V" && node scripts/run.mjs --headed --chromium $C "$@" --out "$O/$n.json" ); }
pix() { ( cd "$P" && node scripts/run.mjs --channel chrome --headed --only h2,h3 --ct "$V/data/highres-1024x1024x606.nii" --out "$O/ct-pixel-highres.json" ); }
for s in "${@:-drawer ct}"; do for part in $s; do case $part in
drawer)
  Z=$D/apps/bench-drawer/data/normal_108/normal_108.dzi
  run drawer-nvidia              db --gpu nvidia --dzi "$Z" --out "$O/drawer-nvidia"
  run drawer-nvidia-uncapped     db --gpu nvidia --uncapped --dzi "$Z" --out "$O/drawer-nvidia-uncapped"
  run drawer-nvidia-uncapped-4k  db --gpu nvidia --uncapped --dpr 2 --window 1920x1080 --dzi "$Z" --out "$O/drawer-nvidia-uncapped-4k" ;;
drawer-intel)
  Z=$D/apps/bench-drawer/data/normal_108/normal_108.dzi; INTEL=1
  run drawer-intel-uncapped      db --gpu intel --uncapped --dzi "$Z" --out "$O/drawer-intel-uncapped"
  run drawer-intel-uncapped-4k   db --gpu intel --uncapped --dpr 2 --window 1920x1080 --dzi "$Z" --out "$O/drawer-intel-uncapped-4k" ;;
ct)
  run ct-wholebody    vol ct-wholebody --volume data/wholebody-512x512x975.nii.gz
  run ct-highres      vol ct-highres --volume data/highres-1024x1024x606.nii --only bench,mpr,solid
  run ct-phantom-1600 vol ct-phantom-1600 --dims 512x512x1600 --only bench,mpr,solid
  run ct-pixel-highres pix ;;
esac; done; done
echo "done: $O"; exit $bad
