#!/usr/bin/env bash
# Repeats the Niivue step alone to see whether the slow whole-body rotation is repeatable and depends on size or content.
O=$1; C=/usr/bin/google-chrome
one(){ n=$1; shift; ( while :; do echo "$(date +%T) $(nvidia-smi --query-gpu=memory.used,utilization.gpu,clocks.gr,pcie.link.gen.current --format=csv,noheader)"; sleep 1; done ) > $O/$n.gpu.txt & w=$!
 node scripts/run.mjs --headed --chromium $C --only niivue "$@" --out $O/$n.json > $O/$n.log 2>&1; echo "$n exit $?"; kill $w; grep -E '^(rotate|GL alloc|overlay acc)' $O/$n.log; echo "peak: $(cut -d' ' -f2 $O/$n.gpu.txt | sort -n | tail -1) MiB"; }
one phantom-400 --dims 512x512x400
one phantom-700 --dims 512x512x700
one phantom-975 --dims 512x512x975
one wholebody-repeat --volume data/wholebody-512x512x975.nii.gz
