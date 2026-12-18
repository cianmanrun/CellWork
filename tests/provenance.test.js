import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { verifyCut } from "../public/evidence.js";
import { model } from "../ledger.js";
import { digest, run } from "../public/engine.js";
import { checkProgram } from "../program.js";
import { decode } from "../public/wire.js";

const { run: g, receipt: r } = JSON.parse(readFileSync("tests/fixtures/devnet.json"));
const e = g.events[0];

test("Public Devnet evidence validates both signers, fee, exact region and five-step recovery", async () => {
  assert.equal(g.network, "devnet");
  assert.deepEqual(await verifyCut(g, e, r), { slot: 534256328, fee: 10000 });
  const m = model(g.model),
    result = run(m, g.events, g.step);
  assert.equal(await digest(m, g.events, result.step, result.s), g.digest);
  assert.equal(result.hits[0].cells.length, 64);
  assert.equal(result.hits[0].end - e.step, 5);
  for (const diff of [
    { x: 89 },
    { actor: g.config.sponsor },
    { step: 500 },
    { seq: 2 },
    { slot: 111 },
  ]) {
    await assert.rejects(verifyCut(g, { ...e, ...diff }, r));
  }
  for (const i of [1, 65, 130, 199]) {
    const bytes = Buffer.from(r.transaction[0], "base64");
    bytes[i] ^= 1;
    await assert.rejects(
      verifyCut(g, e, {
        ...r,
        transaction: [bytes.toString("base64"), "base64"],
      }),
    );
  }
  await assert.rejects(
    verifyCut(g, e, { ...r, meta: { ...r.meta, fee: 5000 } }),
  );
});

test("Reject an executable with a different image or nonzero padding", async () => {
  const program = g.config.program;
  const stub = Buffer.alloc(36);
  stub.writeUInt32LE(2);
  stub.set(decode(g.config.state), 4);
  const data = Buffer.alloc(45 + 640 + 8);
  data.writeUInt32LE(3);
  const read = async (_, address) => ({
    value: {
      owner: "BPFLoaderUpgradeab1e11111111111111111111111",
      executable: address === program,
      data: [(address === program ? stub : data).toString("base64"), "base64"],
    },
  });
  await assert.rejects(checkProgram(program, read), /bytecode mismatch/);
  data[data.length - 1] = 1;
  await assert.rejects(checkProgram(program, read), /bytecode mismatch/);
});
