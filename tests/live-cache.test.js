import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Run, hash, digest } from "../public/engine.js";

test("Reading an older generation cannot evict the live CW1 cursor", async () => {
  // Run the production UI and worker in one isolated test process. Clone both
  // messages so snapshots and hit lists have the browser's copy semantics.
  globalThis.document = {
    documentElement: { hasAttribute: () => false },
    querySelector: () => null,
  };
  globalThis.location = new URL("https://example.invalid/");
  globalThis.onmessage = null;
  await import("../public/worker.js");
  globalThis.Worker = class {
    constructor() {
      globalThis.postMessage = (data) =>
        this.onmessage({ data: structuredClone(data) });
    }
    postMessage(data) {
      globalThis.onmessage({ data: structuredClone(data) });
    }
  };
  const { checked } = await import("../public/ui.js");
  const m = JSON.parse(readFileSync("public/cw5.json"));
  const sha = await hash(JSON.stringify(m));
  const make = async (id, step, withSnapshot) => {
    const a = new Run(m),
      v = a.advance([], step);
    const g = {
      id,
      step,
      model: m.version,
      sha,
      network: "sandbox",
      config: {},
      count: 0,
      events: [],
      recovered: 0,
      damage: 0,
      live: v.live,
      stateHash: await hash(v.s),
      digest: await digest(m, [], step, v.s),
    };
    if (withSnapshot)
      g.snapshot = {
        step,
        cursor: 0,
        hits: [],
        history: v.history,
        bytes: Buffer.from(v.s).toString("base64"),
      };
    return g;
  };
  const view = async (...args) => checked(await make(...args), m, true);
  await view(5, 305, true);
  await view(4, 156, true);
  const next = await view(5, 308, false);
  assert.deepEqual(
    next.frames.map((f) => f.step),
    [306, 307],
  );
  await assert.rejects(view(5, 499, false), /checkpoint needed/);
  assert.equal((await view(5, 501, true)).step, 501);
  assert.equal((await view(5, 503, false)).frames[0].step, 502);
  await assert.rejects(view(6, 504, false), /checkpoint needed/);
  const bad = await make(6, 508, true);
  bad.stateHash = "invalid";
  await assert.rejects(checked(bad, m, true), /hash/);
});
