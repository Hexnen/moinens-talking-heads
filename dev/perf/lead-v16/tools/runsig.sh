#!/bin/bash
# runsig.sh <tag> <on|off>: the look signature (sig.js) of every variant, one fresh headful GM Chrome each, lead-v16 fixes on/off -> ../sig/<tag>-<variant>.json
cd "$(dirname "$0")"; source ids.sh; mkdir -p ../sig
PRE="localStorage.removeItem('mth.leadV16')"; [ "$2" = off ] && PRE="localStorage.setItem('mth.leadV16','off')"
for v in cut-in drop smash page collage super press; do
  (echo "window.__VAR='$v'; window.__ACTOR='$ACTOR';"; cat sig.js) > sig-run.js
  timeout 200 node ev.mjs http://127.0.0.11:30001 $GMID sig-run.js --settle 1000 --headful --pre "$PRE" > ../sig/$1-$v.json 2>&1
  echo "$v $(wc -c < ../sig/$1-$v.json)"
done
