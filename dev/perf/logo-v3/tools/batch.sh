#!/bin/bash
# the measured batch: seats and sizes interleaved, one client at a time
D=$(cd "$(dirname "$0")" && pwd)
for t in "g1080-2 gm 1080" "p1080-1 pl 1080" "g1440-1 gm 1440" "p1440-1 pl 1440" "g1080-3 gm 1080" "p1080-2 pl 1080" "g1440-2 gm 1440" "p1440-2 pl 1440" "p1080-3 pl 1080"; do
  echo "== $t"; bash $D/trial.sh $t
done
echo BATCH-DONE
