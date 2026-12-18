import { test } from "node:test";
import assert from "node:assert/strict";
import { Run, W, H } from "../public/engine.js";
import { pack, region, statusFor, horizon } from "../public/clip.js";
import { excerpt } from "../public/wall-worker.js";
import { model } from "../ledger.js";

test("neighborhood retains all painted channels even at lattice edges", () => {
  const state = Uint8Array.from({ length: 5 * W * H }, (_, i) => i % 251);
  for (const e of [
    { x: 0, y: 0, size: 4 },
    { x: W - 16, y: H - 16, size: 16 },
    { x: 45, y: 38, size: 8 },
  ]) {
    const box = region(e),
      bytes = pack(state, box);
    assert.equal(bytes.length, 4320);
    for (let k = 0; k < 3; k++)
      for (let y = 0; y < 30; y++)
        for (let x = 0; x < 48; x++)
          assert.equal(
            bytes[k * 1440 + y * 48 + x],
            state[k * W * H + (box.y + y) * W + box.x + x],
          );
  }
});
test("CW1 retains a long recovery past +32 with no interpolated frames", async () => {
  const m = model("cw5"),
    r = new Run(m);
  const e = { seq: 1, x: 40, y: 12, size: 16, step: 500, removed: 65 };
  const g = { step: 700, events: [e], stop: null };
  const result = await excerpt(m, g, e);
  assert.equal(result.end, 659);
  assert.equal(result.frames.length, 161);
  assert.equal(statusFor(e, result, g), "Healed · 159 steps");
  assert.equal(result.frames[0].filled, 65);
  assert.equal(result.frames[1].filled, 0);
  assert.equal(result.ongoing, false);
  for (let n = 0; n <= 159; n++) {
    const state = r.advance(g.events, 500 + n);
    const frame = result.frames[n + 1];
    assert.equal(frame.step, 500 + n);
    assert.deepEqual(frame.s, pack(state.s, region(e)));
    assert.equal(
      frame.filled,
      state.hits[0].cells.filter((i) => state.s[i]).length,
    );
  }
  const open = await excerpt(m, { ...g, step: 532 }, e);
  assert.equal(open.ongoing, true);
  assert.equal(open.limited, false);
  assert.equal(statusFor(e, open, g), "Recovering");
  assert.equal(
    statusFor(e, { limited: true, end: null }, { ...g, stop: 2000 }),
    "Open at +" + horizon,
  );
});
