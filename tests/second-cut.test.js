import { test } from "node:test";
import assert from "node:assert/strict";
import {
  prepare,
  trial,
  summary,
  delays,
  horizon,
} from "../public/second-cut.js";
import { model } from "../ledger.js";
import { Run, indices } from "../public/engine.js";
import { region, pack } from "../public/clip.js";
const m = model("cw5"),
  e = { seq: 1, x: 40, y: 12, size: 16, step: 500, removed: 65 };
const g = { events: [e], step: 820 };
test("a delayed intervention matches an uninterrupted run, including packed signals", async () => {
  const ctx = await prepare(m, g, 1);
  const z = trial(ctx, 32);
  const r = new Run(m);
  r.advance([], e.step);
  const mask = indices(e).filter((i) => r.c.s[i]);
  const events = [e, { ...e, seq: 2, step: e.step + 32 }];
  for (let t = 0; t <= horizon; t++) {
    r.advance(events, e.step + t);
    const f = z.branch[t];
    assert.deepEqual(f.s, pack(r.c.s, region(e)));
    assert.equal(f.filled, mask.filter((i) => r.c.s[i]).length);
    if (t < 32) assert.deepEqual(f, ctx.control[t]);
  }
  assert.equal(ctx.base.healed, 159);
  assert.equal(z.branch[32].filled, 0);
  assert.equal(
    z.erased,
    indices(e).filter((i) => ctx.states.get(32)[i]).length,
  );
  const a = await summary(ctx, z),
    b = await summary(ctx, trial(ctx, 32));
  assert.deepEqual(a, b);
  assert.equal(a.sha256.length, 64);
  assert.notEqual((await summary(ctx, trial(ctx, 8))).sha256, a.sha256);
});
test("sweep excludes future cuts and reproduces single-trial metrics", async () => {
  const ctx = await prepare(
    m,
    { ...g, events: [e, { ...e, seq: 2, step: 501 }] },
    1,
  );
  assert.equal(ctx.base.healed, 159);
  for (const delay of delays) {
    const z = trial(ctx, delay, false);
    assert.equal(z.delay, delay);
    assert.ok(!z.branch && z.total >= 0 && z.total <= horizon * 65);
    assert.equal(z.delta, z.total - ctx.base.total);
  }
  assert.throws(() => trial(ctx, 3));
});
test("reject altered masks, out-of-range cuts and invalid snapshots", async () => {
  await assert.rejects(
    prepare(m, { ...g, events: [{ ...e, removed: 55 }] }, 1),
    /mask/,
  );
  await assert.rejects(prepare(m, g, 2), /Invalid cut/);
  await assert.rejects(prepare(m, g, 1, { data: "bad!", stamp: "bad" }));
});
