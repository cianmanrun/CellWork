import { test } from "node:test";
import assert from "node:assert/strict";
import { measure } from "../public/return-times.js";
import { model } from "../ledger.js";
import { excerpt } from "../public/wall-worker.js";

test("first returns are cumulative, occupancy is reversible and initially empty sites are excluded", () => {
  const e = { x: 0, y: 0, size: 4, step: 30, removed: 2 };
  const frames = [
    [1, 1, 0],
    [0, 0, 1],
    [4, 0, 1],
    [0, 3, 1],
    [1, 1, 0],
  ].map((row, i) => ({
    step: 30 + Math.max(i - 1, 0),
    filled: row.slice(0, 2).filter(Boolean).length,
    s: Uint8Array.from(row),
  }));
  const a = measure(e, frames);
  assert.deepEqual(a.sites[0].changes, [1, 2, 3]);
  assert.deepEqual(a.steps[2], { n: 2, filled: 1, returned: 2 });
  assert.equal(a.sites[2].erased, false);
  assert.equal(a.half, 1);
  assert.equal(a.full, 3);
  assert.throws(() => measure({ ...e, removed: 3 }, frames), /mask/);
  frames[2].filled = 0;
  assert.throws(() => measure(e, frames), /occupancy/);
});
test("no damage never reports a complete recovery", () => {
  const e = { x: 0, y: 0, size: 4, step: 0, removed: 0 };
  const f = { s: new Uint8Array(1440), step: 0, filled: 0 };
  const a = measure(e, [f, f]);
  assert.equal(a.full, null);
  assert.equal(a.earliest, null);
  assert.equal(a.half, null);
});
test("CW1 follow-up preserves the healing step, honors the next intervention, tape end and observation cap", async () => {
  const e = { seq: 1, x: 40, y: 12, size: 16, step: 500, removed: 65 };
  const m = model("cw5");
  for (const [step, next, limit] of [
    [900, 0, 787],
    [900, 666, 665],
    [667, 0, 667],
  ]) {
    const g = {
      step,
      events: next ? [e, { ...e, step: next, seq: 2 }] : [e],
      stop: null,
    };
    const z = await excerpt(m, g, e, undefined, true);
    assert.equal(z.end, 659);
    assert.equal(z.frames.at(-1).step, limit);
    assert.equal(z.nextCut, !!next);
    const a = measure(e, z.frames);
    assert.equal(a.steps.length, limit - e.step + 1);
    assert.ok(a.steps.every((t) => t.filled <= t.returned && t.returned <= 65));
  }
});
