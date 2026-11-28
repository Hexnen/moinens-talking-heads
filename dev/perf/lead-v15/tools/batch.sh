#!/bin/bash
# batch.sh <list>: lines "name variant seat [trace|-] [size] [len|-] [cpu|gpu]"
D=$(dirname "$0")
while read -r n v s t z l m; do
  [ -z "$n" ] && continue
  case "$n" in \#*) continue;; esac
  [ "$t" = "-" ] && t=""
  echo "== $n $v $s $t $z $l $(date +%T)"
  [ "$l" = "-" ] && l=""
  "$D/trial.sh" "$n" "$v" "$s" "$t" "${z:-1600x900}" "$l" "${m:-gpu}"
done < "$1"
echo BATCH-DONE $(date +%T)
