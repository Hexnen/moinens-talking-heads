#!/bin/bash
# traced cold runs (the trace records run 1 only; perf-trace summary per frame over 9 ms, raw trace not kept)
D=$(cd "$(dirname "$0")" && pwd)
for t in "tr-g1440-1 gm 1440" "tr-p1440-1 pl 1440" "tr-g1440-2 gm 1440" "tr-g1080-1 gm 1080"; do echo "== $t"; bash $D/trial.sh $t trace; done
echo BATCH-DONE
