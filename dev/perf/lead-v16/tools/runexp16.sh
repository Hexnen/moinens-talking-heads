#!/bin/bash
# runexp16.sh <outfile> <n> <variant...>: ${EXP:-exp16.js} in one fresh headful GM Chrome
cd "$(dirname "$0")"; source ids.sh; OUT=$1; N=$2; shift 2
VARS=$(printf "'%s'," "$@")
(echo "window.__VARS=[${VARS%,}]; window.__ACTOR='$ACTOR'; window.__N=$N;"; cat ${EXP:-exp16.js}) > exp16-run.js
timeout 900 node ev.mjs http://127.0.0.11:30001 $GMID exp16-run.js --settle 1000 --headful > "$OUT" 2>&1
node -e "const s=require('fs').readFileSync('$OUT','utf8');try{for(const r of JSON.parse(s))console.log(JSON.stringify(r))}catch{console.log(s.slice(0,800))}"
