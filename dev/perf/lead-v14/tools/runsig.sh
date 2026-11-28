#!/bin/bash
# runsig.sh <tag>: the look signature (sig.js) of every variant, one fresh GM Chrome each -> ../sig/<tag>-<variant>.json
cd "$(dirname "$0")"; mkdir -p ../sig
for v in cut-in drop smash page collage super press; do
  (echo "window.__VAR='$v'; window.__ACTOR='Actor.knhHuSIpHh1NpibN';"; cat sig.js) > sig-run.js
  timeout 200 node ev.mjs http://127.0.0.11:30001 3dzfyqQ1n98OkCwE sig-run.js --settle 1000 --headful > ../sig/$1-$v.json 2>&1
  echo "$v $(wc -c < ../sig/$1-$v.json)"
done
