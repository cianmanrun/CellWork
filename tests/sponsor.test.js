import test from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync, sign, randomBytes, verify } from "node:crypto";
import { encode, decode, verifyPartial } from "../public/wire.js";
import {
  transactionMessage,
  prepareSponsored,
  broadcast,
} from "../sponsorship.js";
import { genesis } from "../rpc.js";
import { model } from "../ledger.js";
import { run } from "../public/engine.js";
function key() {
  const { privateKey, publicKey } = generateKeyPairSync("ed25519");
  const pub = publicKey.export({ format: "der", type: "spki" }).subarray(-32),
    seed = privateKey.export({ format: "der", type: "pkcs8" }).subarray(-32);
  return {
    privateKey,
    publicKey,
    address: encode(pub),
    secret: encode([...seed, ...pub]),
  };
}
const actor = key(),
  payer = key();
const address = () => encode(randomBytes(32));
const g = {
  network: "mainnet-beta",
  id: 3,
  stop: null,
  synced: true,
  count: 0,
  config: {
    sponsor: payer.address,
    program: address(),
    state: address(),
    open: 48,
  },
};
const r = run(model("cw3"), [], 90);
const p = {
  generation: 3,
  actor: actor.address,
  seq: 1,
  x: 76,
  y: 44,
  size: 8,
  step: 90,
  blockhash: address(),
};
const msg = transactionMessage(g, p);
const raw = Buffer.concat([
  Buffer.of(2),
  Buffer.alloc(64),
  sign(null, msg, actor.privateKey),
  msg,
]);
p.raw = raw.toString("base64");
const call = async (name) =>
  ({
    getGenesisHash: genesis[g.network],
    getFeeForMessage: { value: 10000 },
    getBalance: { value: 150000000 },
    simulateTransaction: { value: { err: null } },
  })[name];
test("Sponsored cut binds the actor, the only writable state and the fee payer", async () => {
  const ticket = await prepareSponsored(g, r, p, payer.secret, call);
  const wire = Buffer.from(ticket.encoded, "base64");
  assert.deepEqual([...wire.slice(129, 133)], [2, 1, 1, 4]);
  assert.deepEqual([...wire.slice(-30, -24)], [1, 3, 2, 2, 1, 24]);
  assert.equal(ticket.request, await verifyPartial(raw, msg, p.actor));
  assert.ok(verify(null, msg, payer.publicKey, decode(ticket.sig)));
  assert.equal(
    (
      await broadcast(ticket, async (name, data) => {
        assert.equal(name, "sendTransaction");
        assert.equal(data, ticket.encoded);
        return ticket.sig;
      })
    ).sig,
    ticket.sig,
  );
});
test("No funding for substitutions, replay, wrong network, hidden instructions, depleted balance or failed simulations", async () => {
  for (const diff of [
    { seq: 2 },
    { generation: 4 },
    { x: 77 },
    { size: 16 },
    { actor: address() },
    { blockhash: address() },
    { raw: Buffer.concat([raw, Buffer.of(1)]).toString("base64") },
  ]) {
    await assert.rejects(
      prepareSponsored(g, r, { ...p, ...diff }, payer.secret, call),
    );
  }
  for (const [method, value] of Object.entries({
    getGenesisHash: "other",
    getFeeForMessage: { value: 11000 },
    getBalance: { value: 10000000 },
    simulateTransaction: { value: { err: "failed" } },
  })) {
    await assert.rejects(
      prepareSponsored(g, r, p, payer.secret, async (x) =>
        x === method ? value : call(x),
      ),
    );
  }
  await assert.rejects(prepareSponsored(g, r, p, actor.secret, call));
  await assert.rejects(
    prepareSponsored({ ...g, stop: 90 }, r, p, payer.secret, call),
  );
});
