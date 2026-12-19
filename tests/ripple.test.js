import { test } from "node:test";
import assert from "node:assert/strict";
import { gzipSync } from "node:zlib";
import { model } from "../ledger.js";
import { Run, W, N, digest, hash } from "../public/engine.js";
import {
  classify,
  trace,
  study,
  distance,
  matches,
  steps,
} from "../public/ripple-core.js";
const m = model("cw5"),
  e = { x: 40, y: 12, size: 16, seq: 1, step: 500, removed: 65 };
test("ripple measures distance to the whole square, including corners", () => {
  assert.equal(distance(40 + 12 * W, e), 0);
  assert.equal(distance(55 + 27 * W, e), 0);
  assert.equal(distance(56 + 28 * W, e), 1);
  assert.equal(distance(37 + 10 * W, e), 3);
  const a = new Uint8Array(5 * N),
    b = a.slice();
  assert.equal(classify(a, b, 0), 0);
  b[0] = 1;
  assert.equal(classify(a, b, 0), 4);
  assert.equal(classify(b, a, 0), 3);
  a[0] = 1;
  assert.equal(classify(a, b, 0), 1);
  b[N * 4] = 1;
  assert.equal(classify(a, b, 0), 2);
});
test("a missed cut leaves no false ripple", () => {
  const raw = new Run(m).c.s,
    empty = { ...e, x: 0, y: 0, step: 0, size: 4, removed: 0 },
    r = trace(m, raw, empty);
  assert.ok(r.first.every((t) => t === -1));
  assert.ok(r.series.every((s) => !s.outside && !s.visible && !s.unique));
  assert.throws(() => trace(m, raw, { ...empty, removed: 1 }));
});
test("ripple snapshots equal uninterrupted runs for all 257 frames and reject altered input or reports", async () => {
  const start = new Run(m);
  start.advance([], 500);
  const raw = start.c.s.slice(),
    seed = {
      data: gzipSync(raw).toString("base64"),
      stamp: await digest(m, [], 500, raw),
    },
    g = { events: [e], step: 820, id: 4, sha: await hash(JSON.stringify(m)) };
  const r = await study(m, g, 1, seed),
    a = new Run(m),
    b = new Run(m),
    seen = new Set();
  let reach = 0;
  assert.equal(r.series.length, steps + 1);
  for (let t = 0; t <= steps; t++) {
    a.advance([e], e.step + t);
    b.advance([], e.step + t);
    const x = a.c.s,
      y = b.c.s,
      s = r.series[t];
    let outside = 0,
      visible = 0;
    for (let i = 0; i < N; i++) {
      let diff = false;
      for (let j = i; j < x.length; j += N)
        if (x[j] !== y[j]) {
          diff = true;
          break;
        }
      const life = !!x[i] !== !!y[i];
      const d = distance(i, e);
      if (diff && d) {
        outside++;
        seen.add(i);
        reach = Math.max(reach, d);
        if (life) visible++;
      }
      if (
        r.frames[t * N + i] !==
        (life ? (x[i] ? 3 : 4) : diff ? 2 : Number(!!x[i]))
      )
        assert.fail("bad frame " + t + " at " + i);
    }
    assert.deepEqual(
      [s.outside, s.visible, s.plus + s.minus, s.unique, s.reach],
      [outside, visible, visible, seen.size, reach],
    );
  }
  assert.deepEqual(raw, start.c.s);
  const c = JSON.parse(JSON.stringify(r.report));
  assert.ok(matches(r, c));
  c.series[5].outside++;
  assert.ok(!matches(r, c));
  await assert.rejects(study(m, g, 1, { ...seed, stamp: "bad" }));
});
