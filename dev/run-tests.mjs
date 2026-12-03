// TH's node test run: first the copy checks of the vendored dev-shared libraries (scripts/shared/sync/ and scripts/shared/color/
// must equal their MANIFEST.json: Data/dev-shared/moinen-sync/sync.mjs and moinen-color/sync.mjs --check), then every
// dev/test-*.mjs, one node process each. No network, no Foundry.
//   node dev/run-tests.mjs [filter]      (from the module folder; filter = part of a test file name)
//   node dev/run-tests.mjs --sync-only   only the copy checks
import { spawnSync } from "node:child_process";
import { readdirSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const mod = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const LIBS = ["moinen-sync", "moinen-color"];
const arg = process.argv[2] ?? "";
const failed = [];
const run = (label, args) => {
  const t0 = Date.now();
  const r = spawnSync(process.execPath, args, { cwd: mod, encoding: "utf8", timeout: 300000 });
  const out = `${r.stderr ?? ""}${r.stdout ?? ""}`.trim();
  const last = out.split(/\r?\n/).at(-1) ?? "";
  const ok = r.status === 0;
  if (!ok) failed.push(label);
  console.log(`${ok ? "ok  " : "FAIL"} ${label} (${((Date.now() - t0) / 1000).toFixed(1)} s) ${last}`);
  if (!ok) console.log(out.split(/\r?\n/).slice(-30).map((l) => `     ${l}`).join("\n"));
};

for (const lib of LIBS) {
  const tool = path.resolve(mod, `../../dev-shared/${lib}/sync.mjs`);
  if (existsSync(tool)) run(`${lib} copy check`, [tool, "--check", "."]);
  else { console.log(`FAIL ${lib} copy check: ${tool} not found`); failed.push(`${lib} copy check`); }
}

if (arg !== "--sync-only") {
  const files = readdirSync(path.join(mod, "dev")).filter((f) => /^test-.*\.mjs$/.test(f) && f.includes(arg)).sort();
  for (const f of files) run(f, [path.join("dev", f)]);
}
console.log(failed.length ? `\nFAILED: ${failed.join(", ")}` : "\nall passed");
process.exitCode = failed.length ? 1 : 0;
