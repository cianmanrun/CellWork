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

test("Relay accepts only the approved erase, both signatures and the exact release", async (t) => {
  const { execFileSync } = await import("node:child_process");
  const { createHash } = await import("node:crypto");
  const fs = await import("node:fs");
  const { pathToFileURL } = await import("node:url");
  const dir = fs.mkdtempSync("test-relay-");
  t.after(() => fs.rmSync(dir, { force: true, recursive: true }));
  execFileSync(process.execPath, ["tools/stage.js", dir]);
  const lib = await import(pathToFileURL(dir + "/relay.js"));
  const auth = randomBytes(32).toString("hex");
  delete process.env.CELLWORK_FEE_KEY;
  process.env.CELLWORK_RELAY_HASH = createHash("sha256")
    .update(auth)
    .digest("hex");
  assert.equal(lib.authorized("Bearer " + auth), true);
  assert.equal(lib.authorized("Bearer " + auth + "a"), false);
  assert.equal(lib.authorized("Bearer " + "0".repeat(64)), false);
  assert.equal(lib.authorized(undefined), false);
  const ticket = await prepareSponsored(g, r, p, payer.secret, call);
  const plan = { generation: g.id, ...g.config },
    body = { request: ticket.request, wire: ticket.encoded };
  assert.equal((await lib.validatedSubmission(plan, p, body)).sig, ticket.sig);
  for (const pos of [0, 1, 65, 129, 170]) {
    const wire = Buffer.from(ticket.encoded, "base64");
    wire[pos] ^= 1;
    await assert.rejects(
      lib.validatedSubmission(plan, p, {
        ...body,
        wire: wire.toString("base64"),
      }),
    );
  }
  await assert.rejects(
    lib.validatedSubmission({ ...plan, generation: 8 }, p, body),
  );
  await assert.rejects(lib.validatedSubmission(plan, { ...p, seq: 2 }, body));
  await assert.rejects(
    lib.validatedSubmission(plan, p, { ...body, request: ticket.sig }),
  );

  const { PGlite } = await import("@electric-sql/pglite");
  const { init } = await import("../hosted/schema.js");
  const db = new PGlite();
  t.after(() => db.close());
  const sql = (client) => {
    const q = async (parts, ...params) =>
      (
        await client.query(
          parts.reduce((a, b, i) => a + "$" + i + b),
          params,
        )
      ).rows;
    q.begin = (fn) => db.transaction((t) => fn(sql(t)));
    return q;
  };
  const q = sql(db);
  await init(q, "baseline");
  const now = Date.now();
  await q`insert into cellwork.runs(id,sha,started,summary) values (3,'cw5',${now},${JSON.stringify({ count: 0 })})`;
  await q`insert into cellwork.sponsored values (${ticket.request},null,10000,${p.actor},'example',${now},3,1)`;
  await q`insert into cellwork.relay(request,job,created) values (${ticket.request},${JSON.stringify(p)},${now})`;
  process.env.CELLWORK_SPONSOR_LIMIT = "20000";
  assert.equal(await lib.available(q, 3, Date.now()), false);
  const { resolveReceipt } = await import(pathToFileURL(dir + "/chain.js"));
  const saved = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = saved;
  });
  globalThis.fetch = async (_, { body }) => {
    assert.equal(JSON.parse(body).method, "getBlockHeight");
    return Response.json({ result: 100 });
  };
  const stage = async (request) =>
    (await resolveReceipt(q, undefined, request)).data.stage;
  assert.equal(await stage(ticket.sig), "not_received");
  assert.equal(await stage(ticket.request), "queued");
  assert.deepEqual((await lib.relay(q, plan, { operation: "next" })).job, p);
  assert.equal(await stage(ticket.request), "checking");
  assert.equal(await lib.available(q, 3, Date.now()), true);
  assert.equal(await lib.available(q, 3, Date.now() + 21000), false);
  assert.equal(await lib.available(q, 3, Date.now() + 46000), false);
  process.env.CELLWORK_SPONSOR_LIMIT = "10000";
  assert.equal(await lib.available(q, 3, Date.now()), false);
  const prior = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = prior;
  });
  globalThis.fetch = async (url, { body }) => {
    const packet = JSON.parse(body);
    assert.equal(packet.method, "sendTransaction");
    assert.equal(packet.params[0], ticket.encoded);
    return Response.json({ result: ticket.sig });
  };
  assert.equal(
    (await lib.relay(q, plan, { operation: "submit", ...body })).sig,
    ticket.sig,
  );
  assert.equal((await lib.relay(q, plan, { operation: "next" })).job, null);
  assert.equal(
    (await q`select sig from cellwork.sponsored`)[0].sig,
    ticket.sig,
  );
});
