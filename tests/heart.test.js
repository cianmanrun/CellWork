import test from "node:test";
import assert from "node:assert/strict";
import { model } from "../ledger.js";
import { Run, N, indices, hash } from "../public/engine.js";
const m = model("cw4");
test("CW4: displacement passes locally from one seed and clears with the wound", () => {
  const a = new Run(m);
  assert.equal(a.c.live, 1);
  const c = a.advance([], 1);
  assert.equal(c.s[m.origin + 1 + 3 * N], 129);
  assert.equal(c.s[m.origin + 1 + 4 * N], 128);
  assert.equal(c.s[m.origin + 2], 0);
  const cut = { seq: 1, x: 72, y: 40, size: 16, step: 100 };
  const r = a.advance([cut], 100);
  for (const i of indices(cut))
    for (let j = 0; j < 5; j++) assert.equal(r.s[i + j * N], 0);
  assert.equal(r.hits[0].cells.length, 256);
});
test("CW4: a local repair and an extinction can both be true", async () => {
  for (const size of [8, 16]) {
    const events = [
      { seq: 1, x: 80 - size / 2, y: 48 - size / 2, size, step: 100 },
    ];
    const a = new Run(m),
      b = new Run(m);
    const r = a.advance(events, 103);
    assert.ok(r.hits[0].cells.filter((i) => r.s[i]).length > 0);
    b.restore(structuredClone({ ...r, cursor: a.cursor }), r.s);
    const end = a.advance(events, 400);
    assert.equal(end.recovered, 1);
    assert.equal(end.live === 0, size === 16);
    assert.equal(await hash(end.s), await hash(b.advance(events, 400).s));
  }
});
