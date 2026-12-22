# Shared by run.sh, run-drawer.sh and run-ct.sh. Source it; do not run it.
HERE=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
# Checkouts, downloads and results go here, outside the repository.
BENCH_HOME=${BENCH_HOME:-$HOME/osdlabel-gpu-bench}
REPO=${OSDLABEL_REPO:-$(git -C "$HERE" rev-parse --show-toplevel)}
CHROME=${CHROME:-/usr/bin/google-chrome}
export CI=1 TURBO_TELEMETRY_DISABLED=1
mkdir -p "$BENCH_HOME/wt" "$BENCH_HOME/runs"

say() { echo "[$(date +%T)] $*"; }

# keep_awake "$@": re-run this script with the screen held on. Chrome stops
# painting on a blanked or locked screen.
keep_awake() {
  [ -z "${INHIBITED:-}" ] || return 0
  export INHIBITED=1
  if command -v kde-inhibit >/dev/null; then exec kde-inhibit --power --screenSaver "$0" "$@"
  elif command -v gnome-session-inhibit >/dev/null; then exec gnome-session-inhibit --inhibit idle "$0" "$@"
  else say "cannot hold the screen awake here: turn off blanking and locking yourself"; fi
}

# checkout <name> <ref to fetch> <commit>: a detached worktree in $BENCH_HOME/wt/<name>.
# One that is already there moves to <commit>; git refuses if that would lose edits.
checkout() {
  local d=$BENCH_HOME/wt/$1 want
  git -C "$REPO" rev-parse -q --verify "$3^{commit}" >/dev/null || git -C "$REPO" fetch -q origin "$2" || return 1
  want=$(git -C "$REPO" rev-parse -q --verify "$3^{commit}") || { say "no commit $3"; return 1; }
  if [ ! -d "$d" ]; then
    git -C "$REPO" worktree add --detach "$d" "$want" || return 1
  elif [ "$(git -C "$d" rev-parse HEAD)" != "$want" ]; then
    git -C "$d" checkout -q --detach "$want" || return 1
  fi
  say "$1 at $(git -C "$d" log -1 --format='%h %s')"
}

# new_run <family>: make the results folder $OUT and describe the machine in it.
new_run() {
  OUT=$BENCH_HOME/runs/$(date +%Y%m%d-%H%M%S)-$1; BAD=0
  mkdir -p "$OUT"; ln -sfn "$OUT" "$BENCH_HOME/runs/latest-$1"
  {
    date -Is
    echo "model: $(cat /sys/class/dmi/id/product_family 2>/dev/null)"
    echo "os: $(. /etc/os-release; echo "$PRETTY_NAME"), kernel $(uname -r), ${XDG_SESSION_TYPE:-unknown} session"
    echo "cpu: $(sed -n 's/^model name.*: //p' /proc/cpuinfo | head -1), $(nproc) threads, $(awk '/MemTotal/{printf "%.0f GiB", $2/1048576}' /proc/meminfo)"
    lspci | grep -E 'VGA|3D|Display' | sed 's/^/gpu: /'
    command -v nvidia-smi >/dev/null && echo "nvidia driver: $(nvidia-smi --query-gpu=driver_version --format=csv,noheader)"
    echo "render nodes: $(ls /dev/dri | grep -c renderD) (2 or more on a laptop means hybrid graphics)"
    for s in /sys/class/drm/card*-*/status; do
      [ "$(cat "$s")" = connected ] && echo "display: $(basename "$(dirname "$s")") $(head -1 "$(dirname "$s")/modes")"
    done
    echo "chrome: $("$CHROME" --version 2>/dev/null), node $(node --version)"
    echo "on mains power: $(cat /sys/class/power_supply/A*/online 2>/dev/null | head -1)"
    echo "load: $(cut -d' ' -f1-3 /proc/loadavg), cpu $(cpu_temp) C"
  } > "$OUT/env.txt"
  cat "$OUT/env.txt"
}

cpu_temp() {
  local z; z=$(grep -lE 'x86_pkg_temp|k10temp|cpu' /sys/class/thermal/thermal_zone*/type 2>/dev/null | head -1)
  [ -n "$z" ] && echo $(($(cat "${z%type}temp") / 1000)) || echo '?'
}

# GPU state in one line. SENSOR=nvidia reads nvidia-smi. Anything else leaves it
# alone: under hybrid graphics each call wakes the idle NVIDIA GPU.
sample() {
  if [ "${SENSOR:-}" = nvidia ]; then
    nvidia-smi --query-gpu=memory.used,utilization.gpu,clocks.gr,temperature.gpu --format=csv,noheader
  else
    local f; f=$(ls /sys/class/drm/card*/gt_act_freq_mhz 2>/dev/null | head -1)
    echo "$([ -n "$f" ] && cat "$f" || echo '?') MHz, cpu $(cpu_temp) C"
  fi
}

# run_one <name> <command...>: log to $OUT/<name>.log, sample the GPU, note the result.
run_one() {
  local n=$1 t=$SECONDS rc w; shift
  say "$n (before: $(sample))"
  ( while :; do echo "$(date +%T) $(sample)"; sleep 5; done ) > "$OUT/$n.sensors.txt" & w=$!
  "$@" > "$OUT/$n.log" 2>&1; rc=$?
  kill $w; wait $w 2>/dev/null
  printf '%s\t%s\t%ss\n' "$n" "$rc" "$((SECONDS - t))" | tee -a "$OUT/status.tsv"
  [ $rc = 0 ] || BAD=1
}
