#!/bin/bash
# usage: trial.sh <name> <variant> <gm|pl> <on|off> [trace]   server restart -> fresh profile -> 1 cold run
set -u
NAME=$1; VAR=$2; SEAT=$3; MODE=$4; TR=${5:-}
MF=/c/Users/santa/AppData/Local/FoundryVTT/Data/modules/moinen-pixel-vfx/dev/multi-foundry.ps1
MOD=/c/Users/santa/AppData/Local/FoundryVTT/Data/modules/moinens-talking-heads
D=$(cd "$(dirname "$0")" && pwd); source $D/ids.sh
powershell -NoProfile -File $MF stopone 1 -agent lead-letr-m >/dev/null 2>&1
for i in $(seq 1 20); do curl -s -m 2 http://127.0.0.11:30001/api/status >/dev/null || break; sleep 1; done
sleep 2
rm -rf /c/Users/santa/AppData/Local/FoundryVTT-1/Config/options.json.lock
powershell -NoProfile -File $MF start 1 -agent lead-letr-m >/dev/null 2>&1
up=0; for i in $(seq 1 90); do s=$(curl -s -m 3 http://127.0.0.11:30001/api/status || true); echo "$s" | grep -q '"active":true' && { up=1; break; }; sleep 2; done
[ $up = 1 ] || { echo "SERVER NOT UP"; exit 1; }
sleep 4
if [ "$SEAT" = gm ]; then URL=http://127.0.0.11:30001; USER=$GMID; HERE=""; else URL=http://127.0.0.13:30001; USER=$PLID; HERE="--here"; fi
if [ "$MODE" = off ]; then PRE="localStorage.setItem('mth.standWarm','off'); 'off'"; else PRE="localStorage.removeItem('mth.standWarm'); 'on'"; fi
TRF=""; [ -n "$TR" ] && TRF="--trace"
OUT=$MOD/dev/perf/lead-letr/$NAME
mkdir -p $OUT
cd $MOD
node dev/perf-intro-run.mjs --url $URL --user $USER --actor $ACTOR --out dev/perf/lead-letr/$NAME --variants $VAR --runs 1 --settle 25000 $HERE $TRF --pre "$PRE" \
  --eval "game.settings.set('moinen-maps','framePacing','display').then(()=>import('/modules/moinens-talking-heads/dev/perf/lead-letr/probe.mjs?v='+Date.now())).then(m=>m.probe()).then(r=>JSON.stringify(r))" > $OUT/trial.log 2>&1
tail -3 $OUT/trial.log | cut -c1-300
# the world's show queue lives on table time = server uptime: a restart would make this trial's show look "future" (a phantom) for the next
cd $D; timeout 150 node ev.mjs http://127.0.0.11:30001 $GMID clear.js --settle 1000 > $OUT/clear.log 2>&1
