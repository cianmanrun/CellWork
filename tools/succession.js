import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
import {
  Run,
  W,
  N,
  validate,
  hash,
  digest,
  indices,
  conductance,
} from "../public/engine.js";
import { fileURLToPath } from "node:url";

const read = (name) => JSON.parse(fs.readFileSync(name, "utf8"));
const fingerprint = (obj) => hash(JSON.stringify(obj));
const countSources = (s, threshold) =>
  s.subarray(0, N).reduce((n, p) => n + (p >= threshold), 0);

// Samples come only from erased cells with a surviving neighbor. The target is
// higher local transport where the wound has lost a high-energy cell.
function sample(m, run, e, prior, rows) {
  const a = run.c.s;
  for (const i of indices(e)) {
    if (!prior[i]) continue;
    let n = 0,
      peak = 0,
      wave = 0,
      stress = 0,
      dx = 0,
      dy = 0;
    for (let y = -1; y <= 1; y++)
      for (let x = -1; x <= 1; x++) {
        const k = i + y * W + x;
        if (
          !(x || y) ||
          (i % W) + x < 0 ||
          (i % W) + x >= W ||
          k < 0 ||
          k >= N ||
          !a[k]
        )
          continue;
        n++;
        peak = Math.max(peak, a[k] - (x && y ? 2 : 0));
        wave += a[k + N];
        stress += a[k + 4 * N];
        dx += x * a[k];
        dy += y * a[k];
      }
    if (!n) continue;
    const values = [
      n,
      run.c.env[i],
      peak,
      ...[wave, stress, dx, dy].map((v) => Math.round(v / n)),
    ];
    const baseline = conductance(m.repair, ...values) / 256;
    rows.push({
      x: [n / 8, ...values.slice(1).map((v) => v / 256), 1],
      y: Math.min(0.99, baseline + ((0.18 * prior[i]) / 255) * (1 - baseline)),
    });
  }
}
function fineTune(parent, rows) {
  const units = parent.repair.units.map((u) => u.map((v) => v / 1024));
  let bias = parent.repair.bias / 1024;
  const losses = [];
  for (let epoch = 0; epoch < 24; epoch++) {
    let loss = 0;
    for (const { x, y } of rows) {
      const h = units.map((u) =>
        Math.max(
          0,
          x.reduce((z, a, i) => z + a * u[i], 0),
        ),
      );
      const err = h.reduce((z, v, i) => z + v * units[i][8], bias) - y;
      loss += err ** 2;
      const d = (err * 0.002) / (1 + epoch * 0.1);
      for (let i = 0; i < units.length; i++) {
        if (!h[i]) continue;
        const u = units[i];
        for (let j = 0; j < x.length; j++) u[j] -= d * u[8] * x[j];
        u[8] -= d * h[i];
      }
      bias -= d;
    }
    losses.push(loss / rows.length);
  }
  const q = (v) => Math.round(v * 1024);
  return {
    losses,
    repair: { units: units.map((u) => u.map(q)), bias: q(bias) },
  };
}
export async function analyze(g, parent) {
  assert(
    g.reason === "extinct" &&
      g.live === 0 &&
      g.step === g.stop &&
      g.count === g.events.length,
  );
  assert(
    parent.repair &&
      g.model === parent.version &&
      (await fingerprint(parent)) === g.sha,
  );
  validate(g.events, g.step);
  const run = new Run(parent),
    rows = [],
    inputs = [],
    trials = [],
    changes = [];
  const effective = g.events.filter((e) => e.removed > 0);
  const start = Math.max(
    0,
    Math.min(effective.at(-1)?.step ?? g.step, g.step) - 1,
  );
  const checkpoint = Math.max(start, g.step - 420);
  let before,
    lowestPeak = parent.meristem;
  const tests = new Set([g.events.at(-1)?.seq, effective.at(-1)?.seq]);
  const describe = (r) => ({ step: r.step, live: r.live, healed: r.recovered });
  function replayTo(step) {
    if (!before && run.c.step <= checkpoint && step >= checkpoint) {
      before = run.advance(g.events, checkpoint).s.slice();
    }
    return run.advance(g.events, step);
  }
  for (let i = 0; i < g.events.length; ) {
    const e = g.events[i];
    assert(e.generation === (g.config.wireGeneration ?? g.id));
    let end = i + 1;
    while (g.events[end]?.step === e.step) end++;
    const group = g.events.slice(i, end);
    const prior = replayTo(Math.max(0, e.step - 1));
    for (const c of group.filter((x) => tests.has(x.seq))) {
      const branch = new Run(parent);
      branch.restore(
        { step: prior.step, cursor: i, history: [], hits: [] },
        prior.s,
      );
      const alt = branch.advance(g.events, g.step, c.seq);
      trials.push({
        skip: c.seq,
        step: alt.step,
        live: alt.live,
        stateHash: await hash(alt.s),
      });
    }
    const temp = new Run(parent);
    temp.restore(
      { step: prior.step, cursor: 0, hits: [], history: [] },
      prior.s,
    );
    temp.advance([], e.step);
    for (const c of group) {
      const pre = temp.c.s.slice(),
        sources = countSources(pre, parent.meristem);
      const removed = indices(c).some(i=>pre[i]) ? temp.c.erase(indices(c)) : 0;
      assert.equal(removed, c.removed);
      const remaining = countSources(temp.c.s, parent.meristem);
      const peak = temp.c.s.subarray(0, N).reduce((a, b) => Math.max(a, b), 0);
      if (removed && peak && sources && !remaining)
        lowestPeak = Math.min(lowestPeak, peak);
      changes.push({ seq: c.seq, sources, remaining, peak, live: temp.c.live });
      if (removed) {
        const base = rows.length;
        sample(parent, temp, c, pre, rows);
        inputs.push({
          seq: c.seq,
          step: c.step,
          state: await hash(temp.c.s),
          rows: rows.length - base,
        });
      }
    }
    const observed = replayTo(e.step);
    assert.deepEqual(observed.s, temp.c.s);
    i = end;
  }
  const r = replayTo(g.step);
  assert.equal(r.step, g.step);
  assert.equal(r.live, 0);
  assert.equal(r.hits.length, g.damage);
  assert.equal(r.recovered, g.recovered);
  assert.equal(await hash(r.s), g.stateHash);
  assert.equal(await digest(parent, g.events, r.step, r.s), g.digest);
  const report = {
    format: "cellwork/extinction/1",
    id: g.id,
    parent: g.sha,
    source: g.digest,
    step: g.step,
    changes,
    trials,
    inputs,
    rows: rows.length,
    checkpoint,
    checkpointHash: await hash(before),
    outcome: describe(r),
  };
  if (!rows.length) return { report, before };
  const { losses, repair } = fineTune(parent, rows);
  // Retain a small reserve if all self-sustaining cells were lost together.
  // Bound changes to prevent selecting a trivial all-source model.
  const meristem = Math.max(
    parent.meristem - 24,
    Math.min(
      parent.meristem,
      lowestPeak - (lowestPeak < parent.meristem ? 2 : 0),
    ),
  );
  const candidate = {
    ...parent,
    version: "cw" + (Number(parent.version.slice(2)) + 1),
    parent: g.sha,
    meristem,
    repair,
    trainingRows: rows.length,
  };
  report.fit = {
    epochs: losses.length,
    losses,
    priorThreshold: parent.meristem,
    threshold: meristem,
  };
  candidate.trainingLog = await fingerprint(report);
  const child = new Run(candidate);
  const result = child.advance(g.events, g.step);
  report.candidate = {
    ...describe(result),
    hash: await fingerprint(candidate),
    stateHash: await hash(result.s),
    version: candidate.version,
  };
  return { report, before, candidate };
}
export async function build(file, root) {
  const g = read(file);
  assert(
    Number.isSafeInteger(g.id) && g.id > 0 && /^cw[1-9][0-9]*$/.test(g.model),
  );
  assert(g.network === "mainnet-beta" && g.synced);
  const parent = read("public/" + g.model + ".json");
  assert(
    read("public/models.json").models.some(
      (m) => m.id === g.model && m.sha === g.sha,
    ),
  );
  const { report, before, candidate } = await analyze(g, parent);
  const folder = path.join(root, String(g.id));
  fs.mkdirSync(folder, { recursive: true });
  for (const [name, value] of Object.entries({
    "journal.json": g,
    "report.json": report,
    "candidate.json": candidate,
  })) {
    if (value) fs.writeFileSync(path.join(folder, name), JSON.stringify(value));
  }
  fs.writeFileSync(path.join(folder, "checkpoint.bin"), before);
  console.log(
    "Verified",
    g.digest,
    report.trials,
    report.candidate,
    report.rows,
    report.changes.slice(-3),
  );
}
if (process.argv[1] === fileURLToPath(import.meta.url))
  await build(process.argv[2], process.argv[3] || "public/archive");
