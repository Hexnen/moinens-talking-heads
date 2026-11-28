#!/bin/bash
# runexp.sh <variant> <outfile> [n]
cd "$(dirname "$0")"
(echo "window.__VAR='$1'; window.__ACTOR='Actor.2Es7N8jMWxcTJfo4'; window.__N=${3:-2};"; cat exp.js) > exp-run.js
timeout 260 node ev.mjs http://127.0.0.11:30001 3dzfyqQ1n98OkCwE exp-run.js --settle 1000 --headful > "$2" 2>&1
node -e "const s=require('fs').readFileSync('$2','utf8');try{for(const r of JSON.parse(s))console.log(JSON.stringify(r))}catch{console.log(s.slice(0,800))}"
