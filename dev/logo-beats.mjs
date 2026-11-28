// Writes the logo intro's beat sheet (scripts/spectacle/logo-score.mjs BEATS) to dev/logo-intro/beats.json for the
// soundtrack mixer (dev/logo-mix.py). Run: node dev/logo-beats.mjs
import { writeFileSync } from "node:fs";
import { BEATS, LOGO_S } from "../scripts/spectacle/logo-score.mjs";
writeFileSync(new URL("./logo-intro/beats.json", import.meta.url), JSON.stringify({ length: LOGO_S, ...BEATS }, null, 1) + "\n");
console.log("beats.json written");
