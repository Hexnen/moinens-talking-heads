#!/bin/bash
# usage: trial.sh <name> <gm|pl> <1080|1440> [trace]   fresh Chrome profile -> join -> 25 s settle -> run 1 (cold) + run 2 (warm)
# GM: api.logo.play (for everyone; the world's show queue is cleared first). Player: api.logo.preview (this seat only).
set -u
NAME=$1; SEAT=$2; RES=$3; TR=${4:-}
MOD=/c/Users/santa/AppData/Local/FoundryVTT/Data/modules/moinens-talking-heads
GMID=3dzfyqQ1n98OkCwE; PLID=XJbraxXKRMSwbvG5
if [ "$SEAT" = gm ]; then URL=http://127.0.0.11:30001; USER=$GMID; HERE=""; else URL=http://127.0.0.13:30001; USER=$PLID; HERE="--here"; fi
if [ "$RES" = 1440 ]; then SIZE="--size 2560x1440 --fullscreen"; else SIZE="--size 1936x1088"; fi
TRF=""; [ -n "$TR" ] && TRF="--trace"
CLEAR=""; [ "$SEAT" = gm ] && CLEAR="import('/modules/moinens-talking-heads/scripts/spectacle/player.mjs').then(P=>game.settings.set('moinens-talking-heads',P.SHOW_SETTING,{})).then(()=>"
CLOSE=""; [ "$SEAT" = gm ] && CLOSE=")"
EVAL="${CLEAR}game.settings.set('moinen-maps','framePacing','display')${CLOSE}.then(()=>JSON.stringify({pacing:game.settings.get('moinen-maps','framePacing'),logo:game.settings.get('moinens-talking-heads','logoIntroImage'),mode:game.settings.get('moinens-talking-heads','spectacleMode'),user:game.user.name,w:innerWidth,h:innerHeight,dpr:devicePixelRatio,gpuWarm:localStorage.getItem('mth.gpuWarm'),chrome:navigator.userAgent.match(/Chrome\/[\d.]+/)?.[0]}))"
OUT=dev/perf/logo-v3/$NAME
mkdir -p $MOD/$OUT
cd $MOD
node dev/perf/logo-v3/tools/run.mjs --module perf-logo.mjs --variants logo --runs ${RUNS:-2} ${XTRA:-} --settle 25000 --url $URL --user $USER $HERE $SIZE $TRF --gpu --gesture --out $OUT --eval "$EVAL" > $OUT/trial.log 2>&1
tail -4 $OUT/trial.log | cut -c1-400
