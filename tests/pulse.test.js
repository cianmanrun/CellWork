import { test } from "node:test";
import assert from "node:assert/strict";
import { Colony, run, indices, hash, N } from "../public/engine.js";
import { create, model, database, Ledger } from "../ledger.js";
const m = model("cw3"),
  cut = (size = 16) => ({
    x: 80 - size / 2,
    y: 48 - size / 2,
    size,
    seq: 1,
    step: 100,
  });
test("CW3: three-channel recurrent dynamics persist without external noise", async () => {
  const a = new Colony(m);
  assert.equal(a.s.length, 3 * N);
  const observations = new Set();
  for (let i = 0; i < 1000; i++) {
    a.tick();
    if (i > 150) {
      assert.ok(a.changed > 0 && a.firing > 0);
      if (i % 20 === 0) observations.add(await hash(a.s));
    }
  }
  assert.equal(observations.size, 42);
  const before = a.live;
  a.erase(indices(cut(8)));
  assert.ok(before > a.live);
  for (const id of indices(cut(8)))
    for (let j = 0; j < 3; j++) assert.equal(a.s[id + j * N], 0);
});
test("a wound can recover locally before irreversible systemic collapse", () => {
  const small = run(m, [cut(8)], 400),
    large = run(m, [cut()], 400);
  assert.equal(small.hits[0].end, 105);
  assert.ok(small.live > 0);
  assert.equal(large.hits[0].end, 108);
  assert.equal(large.live, 0);
  assert.equal(large.step, 252);
  assert.deepEqual(run(m, [cut()], 400, 1).s, run(m, [], 400).s);
});
test("no further erasures needed to seal an extinct generation", () => {
  const db = database(":memory:");
  create(db, 1, "cw3");
  const read = () =>
    new Ledger(db, db.prepare("SELECT * FROM generations WHERE id=1").get());
  const a = read();
  a.apply([{ ...cut(), generation: 1, id: "study" }], 100);
  a.apply([], 400);
  assert.equal(a.g.stop, 252);
  assert.equal(read().result.live, 0);
  create(db, 2, "cw3");
});
test("restart at a cached step including open wounds and corrupt-cache fallback", () => {
  const db = database(":memory:");
  create(db, 1, "cw3");
  const read = () =>
    new Ledger(db, db.prepare("SELECT * FROM generations").get());
  const a = read(),
    e = { ...cut(8), id: "a", generation: 1, step: 287 };
  a.apply([e], 288);
  const b = read();
  assert.equal(b.savedAt, 288);
  a.apply([], 310);
  b.apply([], 310);
  assert.equal(a.digest(), b.digest());
  assert.equal(b.result.recovered, 1);
  db.exec("UPDATE resume_state SET data='broken'");
  const c = read();
  assert.equal(c.savedAt, 0);
  c.apply([], 310);
  assert.equal(c.digest(), a.digest());
});
