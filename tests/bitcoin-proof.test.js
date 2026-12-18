import { test } from "node:test";
import assert from "node:assert/strict";
import { hash } from "../public/engine.js";
import { checkReveal } from "../public/bitcoin-proof.js";

test("Bitcoin source check requires confirmation, one canonical envelope and matching bytes", async () => {
  const model = Buffer.from(JSON.stringify({ data: "a".repeat(523) }));
  const prefix =
    "20" +
    "ab".repeat(32) +
    "ac0063036f72640101106170706c69636174696f6e2f6a736f6e00";
  const code =
    prefix +
    "4d0802" +
    model.subarray(0, 520).toString("hex") +
    (model.length - 520).toString(16).padStart(2, "0") +
    model.subarray(520).toString("hex") +
    "68";
  const tx = {
    txid: "a".repeat(64),
    status: { confirmed: true, block_height: 42, block_hash: "1".repeat(64) },
    vin: [{ vout: 0, witness: ["0".repeat(128), code, "c0" + "0".repeat(64)] }],
    vout: [{ value: 10000 }],
  };
  const ref = {
    id: tx.txid + "i0",
    sha: await hash(model),
    bytes: model.length,
  };
  assert.deepEqual(Buffer.from((await checkReveal(ref, tx)).payload), model);
  await assert.rejects(
    checkReveal(ref, { ...tx, status: { confirmed: false } }),
  );
  await assert.rejects(checkReveal({ ...ref, sha: "f".repeat(64) }, tx));
  tx.vin[0].witness[1] = code.replace("4d0802", "4d0902");
  await assert.rejects(checkReveal(ref, tx));
});
