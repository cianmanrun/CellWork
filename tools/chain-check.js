// Audit against an independent operator-provided archive RPC, never a URL inside the journal.
import "./verify.js";
import { readFileSync } from "node:fs";
import { verifyAnchor } from "../anchor.js";
import { sync } from "../rpc.js";
import { run, digest } from "../public/engine.js";
import { model } from "../ledger.js";
const g = JSON.parse(readFileSync(process.argv[2]));
await verifyAnchor(g);
const { added, step } = await sync(g, []);
const independent = added.filter((e) => e.step <= g.step);
if (step < g.step || independent.length < g.events.length)
  throw Error("RPC behind record");
const log = independent.map((e) => ({ ...e, removed: 0 }));
const weights = model(g.model);
const actual = run(weights, log, g.step);
for (const hit of actual.hits) log[hit.seq - 1].removed = hit.cells.length;
if (!actual.live && actual.hits.at(-1)?.step === actual.step)
  log.splice(actual.hits.at(-1).seq);
if (JSON.stringify(log) !== JSON.stringify(g.events))
  throw Error("Event fields differ from finalized transactions");
if (
  actual.step !== g.step ||
  (await digest(weights, log, g.step, actual.s)) !== g.digest
)
  throw Error("RPC replay mismatch");
console.log(
  "Matched finalized initialization, ordered program instructions and replay at step",
  g.step,
);
