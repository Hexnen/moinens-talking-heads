#!/bin/bash
# usage: trial.sh <name> <variant> <gm|pl> [trace] [size=1600x900] [len] [on|off]   (off = localStorage mth.leadV16=off on the join page: the lead-v16 fixes off, i.e. before)   fresh profile -> 1 cold play (server left running)
# ids.sh: GMID, PLID, ACTOR (setup.js prints the actor uuid). Raw traces go to the scratchpad ($SCR), summaries here.
set -u
NAME=$1; VAR=$2; SEAT=$3; TR=${4:-}; SIZE=${5:-1600x900}; LEN=${6:-}; MODE=${7:-on}
MOD=/c/Users/santa/AppData/Local/FoundryVTT/Data/modules/moinens-talking-heads
SCR=/c/Users/santa/AppData/Local/Temp/claude/48dc353776a1781e/157e03a1-c212-4488-af5f-a72ab212e5d0/scratchpad/v16
D=$(cd "$(dirname "$0")" && pwd); source $D/ids.sh
s=$(curl -s -m 3 http://127.0.0.11:30001/api/status || true); echo "$s" | grep -q '"active":true' || { echo "SERVER NOT UP"; exit 1; }
if [ "$SEAT" = gm ]; then URL=http://127.0.0.11:30001; USER=$GMID; HERE=""; else URL=http://127.0.0.13:30001; USER=$PLID; HERE="--here"; fi
OUT=$MOD/dev/perf/lead-v16/$NAME; mkdir -p $OUT
TRF=""; RAW=$OUT; [ "$TR" = trace ] && { TRF="--trace --cats disabled-by-default-skia.gpu"; RAW=$SCR/$NAME; mkdir -p $RAW; }
cd $D
if [ -n "$LEN" ]; then echo "await game.settings.set('moinens-talking-heads','introLength',$LEN); return game.settings.get('moinens-talking-heads','introLength');" > len.js; timeout 150 node ev.mjs http://127.0.0.11:30001 $GMID len.js --settle 1000 > $OUT/len.log 2>&1; fi
cd $MOD
FS=""; [ "$SIZE" = 2560x1440 ] && FS="--fullscreen"
PRE="localStorage.removeItem('mth.letrPaint'); localStorage.removeItem('mth.leadV16'); 'on'"; [ "$MODE" = off ] && PRE="localStorage.removeItem('mth.letrPaint'); localStorage.setItem('mth.leadV16','off'); 'off'"
node dev/perf-intro-run.mjs --url $URL --user $USER --actor $ACTOR --out $RAW --variants $VAR --runs 1 --settle 25000 --size $SIZE $FS $HERE $TRF --pre "$PRE" \
  --eval "game.settings.set('moinen-maps','framePacing','display').then(()=>import('/modules/moinens-talking-heads/dev/perf/lead-v16/probe.mjs?v='+Date.now())).then(m=>m.probe()).then(r=>JSON.stringify(r))" > $OUT/trial.log 2>&1
[ "$RAW" != "$OUT" ] && cp $RAW/$VAR.json $RAW/summary.json $OUT/ 2>/dev/null
tail -2 $OUT/trial.log | cut -c1-260
cd $D; timeout 150 node ev.mjs http://127.0.0.11:30001 $GMID clear.js --settle 1000 > $OUT/clear.log 2>&1
