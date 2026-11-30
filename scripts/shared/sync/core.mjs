// Assembly without Foundry globals: the same code runs in Foundry (index.mjs + foundry-io.mjs) and in node (test/sim.mjs).
//   const page = createPage(io, {channel})                 one per page (S1), on the carrier module's socket
//   const S = createModule({io, page, ns: "my-module"})    one per module: {page, role, rpc, bus, trace}
//   const S = createSync({io, ns, channel})                both at once (node tests, a page with one module)
import { createPage } from "./page.mjs";
import { createRoles } from "./role.mjs";
import { createRpc } from "./rpc.mjs";
import { createBus } from "./bus.mjs";
import { VERSION } from "./version.mjs";

export { createPage };

export function createModule({ io, page, ns, channel = `module.${ns}`, tickMs } = {}) {
  if ( typeof ns !== "string" || !ns ) throw new Error("moinen-sync: createModule needs the module id (ns)");
  const role = createRoles({ io, page, tickMs });
  const rpc = createRpc({ io, page, roles: role, ns });
  const bus = createBus({ io, page, channel });
  return { version: VERSION, ns, page, role, rpc, bus, trace: io.trace ?? null };
}

export function createSync({ io, ns, channel = `module.${ns}`, pageChannel = channel, settleMs, pingMs, watchMs, tickMs } = {}) {
  const page = createPage(io, { channel: pageChannel, settleMs, pingMs, watchMs });
  return createModule({ io, page, ns, channel, tickMs });
}
