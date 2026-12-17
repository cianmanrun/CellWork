import fs from "node:fs";
import { run, validate, digest, hash, Colony } from "../public/engine.js";
import { model } from "../ledger.js";
const g = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
const m = model(g.model);
validate(g.events, g.step);
if (
  g.sha !== (await hash(JSON.stringify(m))) ||
  (g.weights && JSON.stringify(g.weights) !== JSON.stringify(m)) ||
  g.count !== g.events.length
)
  throw Error("model or count mismatch");
const r = run(m, g.events, g.step);
const actual = await digest(m, g.events, r.step, r.s);
console.log({
  model: g.sha,
  seed: await hash(new Colony(m).s),
  step: r.step,
  expected: g.digest,
  actual,
});
if (
  r.step !== g.step ||
  actual !== g.digest ||
  g.stateHash !== (await hash(r.s)) ||
  r.live !== g.live ||
  r.hits.length !== g.damage ||
  r.recovered !== g.recovered ||
  g.events.some(
    (e) =>
      (r.hits.find((h) => h.seq === e.seq)?.cells.length || 0) !== e.removed,
  )
)
  throw Error("inconsistent record");
console.log("Exact local replay match. Chain provenance is separate.");
if (process.argv[3]) {
  const step = Number(process.argv[3]);
  if (!Number.isSafeInteger(step) || step < 0 || step > g.step)
    throw Error("invalid sample step");
  const sample = run(m, g.events, step);
  if (!sample.live) throw Error("sample before extinction");
  fs.mkdirSync("data", { recursive: true });
  fs.writeFileSync(
    "data/sample.json",
    JSON.stringify({
      model: g.sha,
      state: [...sample.s],
      step,
      source: g.digest,
    }),
  );
}
