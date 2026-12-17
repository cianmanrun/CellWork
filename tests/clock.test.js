import test from "node:test";
import assert from "node:assert/strict";
import { COMMUNITY_TICK, elapsed, stepAt } from "../public/clock.js";

test("community clock preserves historical steps and speeds up without jumping", () => {
  const config = { tick: COMMUNITY_TICK, legacySteps: 2781 };
  assert.equal(elapsed(config, 2000), 1000000);
  assert.equal(elapsed(config, 2782), 2781 * 500 + 65);
  for (const step of [0, 1, 930, 2780, 2781, 2782, 1_000_000]) {
    const ms = elapsed(config, step);
    assert.equal(stepAt(config, ms), step);
    if (step) assert.equal(stepAt(config, ms - 1), step - 1);
  }
});
test("fixed-rate archives, active community and sandbox keep distinct clocks", () => {
  for (const tick of [500, 65, 250]) {
    assert.equal(elapsed({ tick }, 170), 170 * tick);
    assert.equal(stepAt({ tick }, 170 * tick), 170);
  }
});
