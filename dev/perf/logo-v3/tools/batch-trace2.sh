#!/bin/bash
# every run traced (cold + 3 warm), to catch the rare single 12 ms frames
D=$(cd "$(dirname "$0")" && pwd)
export RUNS=4 XTRA=--trace-all
for t in "tra-g1440-1 gm 1440" "tra-g1080-1 gm 1080" "tra-g1440-2 gm 1440"; do echo "== $t"; bash $D/trial.sh $t trace; done
echo BATCH-DONE
