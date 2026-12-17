import test from "node:test";
import assert from "node:assert/strict";
import {
  run,
  Run,
  validate,
  hash,
  digest,
  valid,
  Colony,
} from "../public/engine.js";
import { model, Ledger, database, create } from "../ledger.js";
import {
  encode,
  decode,
  unpack,
  message,
  verifySigned,
} from "../public/wire.js";
import { sync, genesis } from "../rpc.js";
const m = model("cw1"),
  e = { seq: 1, step: 55, x: 72, y: 40, size: 16 };
test("seed, growth, erasure and measured recovery", () => {
  assert.equal(run(m).live, 1);
  const before = run(m, [], 55),
    after = run(m, [e], 55),
    later = run(m, [e], 100);
  assert.equal(before.live, 3225);
  assert.equal(after.live + after.hits[0].cells.length, before.live);
  assert.equal(later.hits[0].end, 63);
  assert.equal(run(m, [e], 100, 1).live, before.live);
  assert.equal(
    run(m, [e, { ...e, x: 76, step: 58, seq: 2 }], 100).hits[0].end,
    -1,
  );
  assert.ok(run(model("cw2"), [], 60).live > 1);
  assert.notEqual(run({ ...m, bias: 50000 }, [], 55).live, before.live);
});
test("extinction is final, even after a billion requested steps", () => {
  const dead = run(m, [{ ...e, step: 0 }], 1e9);
  assert.equal(dead.live, 0);
  assert.equal(dead.step, 0);
  const stable = run(m, [], 1e9);
  assert.ok(stable.history.length < 100);
  assert.equal(stable.step, 1e9);
});
test("random-access replay equals incremental replay with simultaneous events", async () => {
  const a = new Run(m),
    events = [e, { ...e, x: 84, seq: 2 }, { ...e, step: 56, seq: 3 }];
  for (let step = 0; step <= 70; step++) a.advance(events, step);
  const r = run(m, events, 70);
  assert.deepEqual(a.c.s, r.s);
  assert.notEqual(
    await digest(m, events, 70, r.s),
    await digest(m, [e], 70, r.s),
  );
  assert.throws(() => validate([events[1]], 70));
  assert.throws(() => validate([e], 12));
  assert.ok(!valid({ ...e, x: 155 }));
});
function ledger(open = 0) {
  const db = database(":memory:");
  create(db, 1, "cw1", "sandbox", { open });
  return new Ledger(db, db.prepare("SELECT * FROM generations").get());
}
test("SQLite deduplication, restart and corruption detection", () => {
  const a = ledger(),
    p = { ...e, id: crypto.randomUUID(), step: 0, generation: 1 };
  assert.deepEqual(a.stroke(p), a.stroke(p));
  assert.equal(a.events.length, 1);
  assert.equal(a.result.live, 0);
  const row = a.db.prepare("SELECT * FROM generations").get();
  const b = new Ledger(a.db, row);
  assert.equal(a.digest(), b.digest());
  assert.equal(b.result.live, 0);
  a.db.exec("UPDATE events SET body=json_set(body,'$.x',1)");
  assert.throws(() => new Ledger(a.db, row));
  assert.throws(() => ledger(20).stroke(p));
});
test("reject stale or invalid submissions", () => {
  const a = ledger();
  a.apply([], 300);
  for (const p of [
    { step: 0 },
    { step: 300, generation: 2 },
    { step: 300, seq: 4 },
    { step: 301 },
  ])
    assert.throws(() =>
      a.stroke({ ...e, id: crypto.randomUUID(), generation: 1, ...p }),
    );
  assert.equal(a.events.length, 0);
});
test("wallet message binds the exact reviewed operation", async () => {
  const pair = await crypto.subtle.generateKey("Ed25519", true, [
    "sign",
    "verify",
  ]);
  const actor = encode(
    new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey)),
  );
  const msg = message({
    ...e,
    program: actor,
    state: actor,
    actor,
    generation: 1,
    blockhash: actor,
  });
  const sig = new Uint8Array(
    await crypto.subtle.sign("Ed25519", pair.privateKey, msg),
  );
  const wire = Uint8Array.of(1, ...sig, ...msg);
  assert.equal(await verifySigned(wire, msg, actor), encode(sig));
  assert.equal(decode(actor).length, 32);
  assert.equal(unpack(encode(msg.slice(-24))).x, 72);
  wire[80] ^= 1;
  await assert.rejects(verifySigned(wire, msg, actor));
});
test("finalized indexer sorts, handles gaps and wrong network", async () => {
  const state = encode(new Uint8Array(32)),
    program = encode(new Uint8Array(32).fill(1));
  const g = {
    network: "devnet",
    config: { program, state, origin: 100 },
    id: 1,
  };
  const fixture = async (method, id) => {
    if (method === "getGenesisHash") return genesis.devnet;
    if (method === "getAccountInfo")
      return {
        context: { slot: 105 },
        value: {
          owner: program,
          data: [
            Buffer.from(new BigUint64Array([1n, 2n]).buffer).toString("base64"),
          ],
        },
      };
    if (method === "getSignaturesForAddress")
      return [2, 1].map((n) => ({ slot: 101 + n, signature: String(n) }));
    const data = encode(
      message({
        ...e,
        program,
        state,
        actor: state,
        blockhash: state,
        generation: 1,
        seq: +id,
      }).slice(-24),
    );
    return {
      slot: 101 + Number(id),
      meta: {},
      transaction: {
        message: {
          accountKeys: [state, program],
          instructions: [{ accounts: [0, 0], programIdIndex: 1, data }],
        },
      },
    };
  };
  const out = await sync(g, [], fixture);
  assert.deepEqual(
    out.added.map((e) => e.step),
    [3, 4],
  );
  await assert.rejects(
    sync(g, [], () => ""),
    /network/,
  );
  await assert.rejects(
    sync(g, [], (a, b) =>
      a === "getSignaturesForAddress" ? [] : fixture(a, b),
    ),
    /gap/,
  );
});
