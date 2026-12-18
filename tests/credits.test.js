import test from "node:test";
import assert from "node:assert/strict";
import { outcome, ranks } from "../public/attribution.js";
test("Do not assign a death to an earlier wound or merge guests into one competitor", () => {
  const g = { reason: "extinct", stop: 80, count: 3 };
  const e = { seq: 3, step: 75, removed: 10, actor: "example" };
  const h = new Map([[1, { end: 55 }]]);
  assert.equal(outcome(e, null, g), "Unhealed");
  assert.equal(outcome({ ...e, step: 80 }, null, g), "Final blow");
  assert.equal(
    outcome({ ...e, step: 80 }, null, { ...g, reason: "closed" }),
    "Unhealed",
  );
  assert.deepEqual(
    ranks(
      [
        { seq: 1, step: 50, actor: e.actor, removed: 5 },
        { seq: 2, removed: 66 },
        e,
      ],
      h,
      g,
    ),
    [{ address: e.actor, cuts: 2, total: 15, peak: 10, longest: 5, final: 0 }],
  );
});
