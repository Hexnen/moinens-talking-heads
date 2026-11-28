#!/bin/bash
# batch.sh <list>: lines "name variant seat [trace|-] [size] [len]"
D=$(dirname "$0")
while read -r n v s t z l; do
  [ -z "$n" ] && continue
  case "$n" in \#*) continue;; esac
  [ "$t" = "-" ] && t=""
  echo "== $n $v $s $t $z $l $(date +%T)"
  "$D/trial.sh" "$n" "$v" "$s" "$t" "${z:-1600x900}" "$l"
done < "$1"
echo BATCH-DONE $(date +%T)
