// Distill an explicit local transport objective on both synthetic environments
// and wound-edge neighborhoods observed in an independently replayed journal.
import fs from "node:fs";
import {
  Run,
  W,
  N,
  indices,
  hash,
  digest,
  validate,
} from "../public/engine.js";
const read = (name) => JSON.parse(fs.readFileSync("public/" + name + ".json"));
const g = read("cw5-parent"),
  parent = read("cw3"),
  manifest = read("models");
if (g.sha !== (await hash(JSON.stringify(parent))) || g.network !== "community")
  throw Error("source");
validate(g.events, g.step);
let seed = 51749;
const random = () =>
  (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
const rows = [],
  inputs = [],
  epochs = [];
function add(x) {
  const [density, resistance, energy, wave, fatigue, h, v] = x;
  // Local energy transfer with anisotropic conductivity and a refractory response.
  const flow =
    0.48 +
    0.27 * density +
    0.18 * energy -
    0.82 * resistance +
    0.52 * wave -
    0.46 * fatigue +
    0.28 * h -
    0.19 * v +
    0.52 * Math.abs(h * v) +
    0.36 * Math.max(0, 0.35 - density);
  rows.push([x.concat(1), Math.max(0.035, Math.min(1, flow))]);
}
for (let j = 0; j < 5200; j++)
  add([
    random(),
    random(),
    random(),
    random(),
    random(),
    2 * random() - 1,
    2 * random() - 1,
  ]);
const a = new Run(parent);
for (const e of g.events.slice(0, 8)) {
  const r = a.advance(g.events, e.step);
  inputs.push({ step: e.step, seq: e.seq, state: await hash(r.s) });
  for (const i of indices(e)) {
    let n = 0,
      peak = 0,
      wave = 0,
      dx = 0,
      dy = 0;
    for (let y = -1; y <= 1; y++)
      for (let x = -1; x <= 1; x++) {
        const k = i + y * W + x,
          v = r.s[k];
        if (!v || !(x || y) || Math.abs((k % W) - (i % W)) > 1) continue;
        n++;
        wave += r.s[k + N];
        peak = Math.max(peak, v);
        dx += x * v;
        dy += y * v;
      }
    if (n)
      for (const stress of [0, 0.25, 0.5, 0.75])
        add([
          n / 8,
          a.c.env[i] / 256,
          peak / 256,
          wave / n / 256,
          stress,
          dx / n / 256,
          dy / n / 256,
        ]);
  }
}
const head = a.advance(g.events, g.step);
if (
  head.step !== g.step ||
  (await digest(parent, g.events, g.step, head.s)) !== g.digest
)
  throw Error("invalid journal");
const units = Array.from({ length: 12 }, () =>
  Array.from({ length: 9 }, () => random() - 0.47),
);
let bias = 0,
  loss = 0;
const hidden = new Float64Array(units.length);
for (let epoch = 0; epoch < 85; epoch++) {
  loss = 0;
  const lr = 0.012 / (1 + epoch * 0.05);
  for (let j = 0; j < rows.length; j++) {
    const k = j + Math.floor(random() * (rows.length - j));
    [rows[j], rows[k]] = [rows[k], rows[j]];
    const [x, y] = rows[j];
    let pred = bias;
    for (let u = 0; u < units.length; u++) {
      const w = units[u];
      let z = 0;
      for (let v = 0; v < 8; v++) z += x[v] * w[v];
      hidden[u] = Math.max(0, z);
      pred += hidden[u] * w[8];
    }
    const delta = pred - y;
    loss += delta * delta;
    for (let u = 0; u < units.length; u++) {
      if (hidden[u] <= 0) continue;
      const w = units[u],
        d = lr * delta * w[8];
      for (let v = 0; v < 8; v++) w[v] -= d * x[v];
      w[8] -= lr * delta * hidden[u];
    }
    bias -= lr * delta;
  }
  epochs.push({ epoch: epoch + 1, rate: lr, loss: loss / rows.length });
}
const quant = (x) => Math.round(x * 1024);
const model = {
  ...parent,
  version: "cw5",
  parent: g.sha,
  trainingRows: rows.length,
  repair: { units: units.map((u) => u.map(quant)), bias: quant(bias) },
};
const tests = [];
for (const source of g.events.slice(8)) {
  const pair = {
    seq: source.seq,
    x: source.x,
    y: source.y,
    size: source.size,
    step: 350,
    observed: 100,
  };
  for (const weights of [parent, model]) {
    const trial = new Run(weights);
    const cut = { ...pair, seq: 1 };
    const cells = indices(cut).filter((i) => trial.advance([], cut.step).s[i]);
    const trace = [];
    for (let t = 0; t <= pair.observed; t++) {
      const state = trial.advance([cut], cut.step + t);
      trace.push(cells.filter((i) => state.s[i]).length);
      if (!state.live || state.hits[0]?.end) break;
    }
    pair[weights.version] = {
      removed: cells.length,
      steps: trial.hits[0]?.end ? trial.hits[0].end - cut.step : null,
      trace,
    };
  }
  tests.push(pair);
}
const log = {
  format: "cellwork/training/1",
  id: "cw5",
  seed: 51749,
  parent: "cw3",
  parentHash: g.sha,
  sourceDigest: g.digest,
  generation: g.id,
  step: g.step,
  inputs,
  synthetic: 5200,
  boundaryRows: rows.length - 5200,
  epochs,
  tests,
};
const report = JSON.stringify(log);
model.trainingLog = await hash(report);
const raw = JSON.stringify(model);
if (
  read("inscriptions").cw5 &&
  read("models").models.find((m) => m.id === "cw5")?.sha !== (await hash(raw))
)
  throw Error("Cannot replace inscribed model");
fs.writeFileSync("public/cw5-training.json", report);

const entry = {
  id: "cw5",
  sha: await hash(raw),
  bytes: raw.length,
  parent: "cw3",
  inputs,
  sourceDigest: g.digest,
  loss: loss / rows.length,
  training: g.events
    .slice(0, 8)
    .map(({ seq, step, x, y, size }) => ({ seq, step, x, y, size })),
};
manifest.models = manifest.models.filter((m) => m.id !== "cw5").concat(entry);
fs.writeFileSync("public/cw5.json", raw);
fs.writeFileSync("public/models.json", JSON.stringify(manifest, null, 2));
console.log(entry.id, entry.sha, entry.loss, model.trainingRows);
