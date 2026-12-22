#!/usr/bin/env bash
# Copy a finished run into this folder, ready to commit.
#   ./collect.sh <run folder> <machine>/<family>       e.g. .../latest-ct thinkpad-x1/ct
# Leaves out raw.json and images, and replaces your home folder's path.
set -euo pipefail
cd "$(dirname "$0")"
[ $# = 2 ] || { sed -n 2,4p "$0"; exit 2; }
src=$(cd "$1" && pwd -P); dst=targets/$2
[ ! -e "$dst" ] || { echo "$dst exists: choose another name"; exit 1; }
mkdir -p "$dst"
( cd "$src" && find . -type f ! -name raw.json ! -name '*.png' ! -name '.start-*' -print0 | tar -c --null -T - ) | tar -x -C "$dst"
grep -rlF "$HOME" "$dst" | xargs -r sed -i "s#$HOME#/home/USER#g"
du -sh "$dst"
echo "Mentions of your user or host name (check each before committing):"
grep -rnIiwE "$(id -un)|$(uname -n)" "$dst" | cut -c1-160 | head || true
echo "Then: git add -f roadmap/experiments/real-gpu/$dst   (-f because the repository ignores *.log)"
