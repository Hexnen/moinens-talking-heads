// Node tests of TH code that goes through moinen-sync (scripts/th-sync.mjs). Import this FIRST (before any TH script):
//   import "./sync-stub.mjs";
// It swaps only the Foundry glue of the vendored copy (scripts/shared/sync/index.mjs) for dev/sync-stub-runtime.mjs: the
// real role (S2) and rpc (S3) code of the copy runs, over a node io that reads the test's mocked `game` lazily, with a fake
// page election (S1) the test steers:
//   globalThis.__acting        is this page the acting page of its user? (default true)
//   globalThis.__actingDelay   () => ms: answer acting() after a real setTimeout of that many ms (unset: answer at once)
//   globalThis.__tabsChanged() tell the page listeners that the set of pages changed (the old tab-leader stub's hook)
// The election itself is tested in dev/test-tab-leader.mjs (vendored PageElection) and in Data/dev-shared/moinen-sync/test.
import { register } from "node:module";

const runtime = new URL("./sync-stub-runtime.mjs", import.meta.url).href;
// only TH's own copy: another module's copy (moinens-ai-gen's scripts/sync/lib.mjs since its stage 5 imports createPage /
// createModule from its copy, which TH's expression tests load through ai-gen) keeps its real index.mjs
const own = new URL("../scripts/", import.meta.url).href;
register("data:text/javascript," + encodeURIComponent(`
const OWN = ${JSON.stringify(own)};
export async function resolve(spec, ctx, next) {
  if (/(^|\\/)shared\\/sync\\/index\\.mjs$/.test(spec) && ctx.parentURL && ctx.parentURL.startsWith(OWN) && !/\\/shared\\/sync\\//.test(ctx.parentURL))
    return { url: ${JSON.stringify(runtime)}, shortCircuit: true };
  return next(spec, ctx);
}`));
