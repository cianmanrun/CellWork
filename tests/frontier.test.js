import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Run, run, hash, indices, digest } from "../public/engine.js";
import { run as v1 } from "../public/engine-v1.js";
import { model, create, database, Ledger } from "../ledger.js";
import { manifestText } from "../anchor.js";
const m = model("cw5"),
  base = model("cw3");
test("Frozen parent release and optional CW5 growth channels", async () => {
  const raw = readFileSync("public/cw5-training.json");
  assert.equal(await hash(raw), m.trainingLog);
  const log = JSON.parse(raw);
  assert.equal(log.epochs.length, 85);
  assert.equal(log.inputs.length, 8);
  assert.equal(log.synthetic + log.boundaryRows, m.trainingRows);
  assert.equal(log.parentHash, m.parent);
  assert.equal(
    log.sourceDigest,
    JSON.parse(readFileSync("public/cw5-parent.json")).digest,
  );
  const events = [{ seq: 1, x: 93, y: 46, size: 8, step: 117 }];
  assert.equal(
    await hash(v1(base, events, 250).s),
    await hash(run(base, events, 250).s),
  );
  assert.ok(
    manifestText("cw3", 1, "local").includes(
      await hash(readFileSync("public/engine-v1.js")),
    ),
  );
  assert.ok(
    manifestText("cw5", 1, "local").includes(
      await hash(readFileSync("public/engine.js")),
    ),
  );
});
test("Five equal interior cuts no longer share a propagation pattern", () => {
  const a = new Run(m),
    b = new Run(base);
  const outcomes = (weights) => {
    const state = (weights === m ? a : b).advance([], 350),
      traces = [];
    for (const [x, y] of [
      [87, 57],
      [98, 44],
      [67, 39],
      [80, 50],
      [65, 52],
    ]) {
      const c = new Run(weights),
        e = { x, y, size: 8, step: 350, seq: 1 };
      c.restore({ cursor: 0, step: 350, hits: [], history: [] }, state.s);
      const trace = [];
      for (let i = 0; i < 32; i++) {
        const s = c.advance([e], 350 + i),
          h = s.hits[0];
        assert.equal(h.cells.length, 64);
        trace.push(h.cells.filter((j) => s.s[j]).length);
        if (h.end !== null) break;
      }
      traces.push(trace.join(","));
    }
    return new Set(traces).size;
  };
  assert.equal(outcomes(base), 1);
  assert.equal(outcomes(m), 5);
});
test("Full erasure, five-plane checkpoint resume and interrupted healing", async () => {
  const db = database(":memory:");
  create(db, 1, "cw5", "sandbox", { tick: 1000 });
  const open = () =>
    new Ledger(db, db.prepare("select * from generations").get());
  const ledger = open();
  const e = {
    x: 98,
    y: 44,
    size: 8,
    step: 350,
    seq: 1,
    generation: 1,
    id: "one",
  };
  ledger.apply([e], 353);
  const restored = open();
  assert.equal(await hash(restored.result.s), await hash(ledger.result.s));
  assert.equal(restored.result.s.length, 76800);
  const next = { ...e, x: 97, step: 354, seq: 2, id: "two" };
  restored.apply([next], 400);
  assert.equal(restored.result.hits[0].end, -1);
  const replay = run(m, [e, next], 400);
  assert.equal(await hash(replay.s), await hash(restored.result.s));
  const killed = run(m, [{ ...e, step: 0, x: 80, y: 48 }], 150);
  assert.equal(killed.live, 0);
  assert.equal(killed.step, 0);
  assert.equal(killed.s.some(Boolean), false);
  db.close();
});
