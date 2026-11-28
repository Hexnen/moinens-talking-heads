#!/bin/bash
D=$(dirname "$0")
while read -r n v s m t; do
  [ -z "$n" ] && continue
  case "$n" in \#*) continue;; esac
  echo "== $n $v $s $m $t $(date +%T)"
  "$D/trial.sh" "$n" "$v" "$s" "$m" $t
done < "$1"
echo BATCH-DONE $(date +%T)
