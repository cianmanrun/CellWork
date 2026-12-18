// Backfill pre-cut observation checkpoints for journals predating the wall.
import fs from "node:fs";
import { gzipSync } from "node:zlib";
import { Run, digest, validate, hash } from "../public/engine.js";
import { model } from "../ledger.js";
const g = JSON.parse(fs.readFileSync(process.argv[2]));
const m = model(g.model);
if ((await hash(JSON.stringify(m))) !== g.sha) throw Error("Model mismatch");
validate(g.events, g.step);
const a = new Run(m),
  seeds = {};
for (const e of g.events) {
  const prefix = g.events.slice(0, e.seq - 1);
  const r = a.advance(prefix, e.step);
  if (r.step !== e.step) throw Error("Invalid event step");
  seeds[e.seq] = {
    stamp: await digest(m, prefix, e.step, r.s),
    data: gzipSync(r.s).toString("base64"),
  };
  console.log("Rebuilt", g.id, e.seq, e.step);
}
const head = a.advance(g.events, g.step);
if ((await digest(m, g.events, g.step, head.s)) !== g.digest)
  throw Error("Head mismatch");
fs.writeFileSync(
  "public/wall-" + g.id + ".json",
  JSON.stringify({ sha: g.sha, started: g.started, seeds }) + "\n",
);
