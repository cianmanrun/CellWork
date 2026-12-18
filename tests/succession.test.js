import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Run, hash } from "../public/engine.js";
import { ranks } from "../public/attribution.js";
import { transactionMessage } from "../sponsorship.js";
import { message } from "../public/wire.js";
import { proveSuccessor } from "../public/succession-proof.js";
const read = (p) => JSON.parse(readFileSync("public/" + p));
const j = read("archive/4/journal.json"),
  r = read("archive/4/report.json");
test("First extinction, exact checkpoint, control and unreleased candidate", async () => {
  const model = read("cw5.json"),
    bytes = readFileSync("public/archive/4/checkpoint.bin");
  assert.equal(await hash(bytes), r.checkpointHash);
  assert.equal(j.digest, r.source);
  for (const skip of [0, 8, 9]) {
    const a = new Run(model);
    a.restore(
      {
        step: r.checkpoint,
        cursor: j.events.filter((e) => e.step <= r.checkpoint).length,
        hits: [],
        history: [],
      },
      Uint8Array.from(bytes),
    );
    const v = a.advance(j.events, j.step, skip);
    assert.equal(v.live, skip === 8 ? 4008 : 0);
    if (!skip) assert.equal(await hash(v.s), j.stateHash);
  }
  const { candidate, ...training } = r;
  const trial = read("archive/4/candidate.json");
  assert.equal(trial.trainingLog, await hash(JSON.stringify(training)));
  assert.equal(candidate.hash, await hash(JSON.stringify(trial)));
  assert.deepEqual(
    [0, 1].map(
      (i) =>
        read("archive/4/stress.json").filter((row) => row.results[i].live > 0)
          .length,
    ),
    [4, 4],
  );
});
test("Wire uses public generation while journal uses ledger id", async () => {
  const g = {
    ...j,
    id: 5,
    config: { ...j.config, wireGeneration: 2, instance: 5 },
  };
  const p = { ...j.events[0], blockhash: j.config.state, generation: 5 };
  assert.deepEqual(
    transactionMessage(g, p),
    message({ ...g.config, ...p, generation: 2 }),
  );
  assert.notDeepEqual(transactionMessage(j, p), transactionMessage(g, p));
  await assert.rejects(proveSuccessor(g));
});
test("Research erases do not count as participants", () => {
  const g = { config: { researchActor: "research" } };
  assert.deepEqual(
    ranks(
      [
        { actor: "research", removed: 5 },
        { actor: "user", removed: 2 },
      ],
      new Map(),
      g,
    ).map((x) => x.address),
    ["user"],
  );
});
