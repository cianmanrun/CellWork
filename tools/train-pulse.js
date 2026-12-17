// Reproducible full-network training. Targets are an excitable-medium teacher, not image frames.
import fs from "node:fs";
import {
  hash,
  run,
  N,
  features,
  Colony,
  digest,
  validate,
} from "../public/engine.js";
let state = 394151;
const random = () =>
  (state = (Math.imul(1664525, state) + 1013904223) >>> 0) / 4294967296;
const read = (id) => JSON.parse(fs.readFileSync("public/" + id + ".json"));
const manifest = read("models");
let parent = read("cw2"),
  sourceDigest,
  version = "cw3",
  records = manifest.trainEvents;
const inputs = [];
if (process.argv[2]) {
  const g = JSON.parse(fs.readFileSync(process.argv[2]));
  if (!/^cw[0-9]+$/.test(g.model)) throw Error("Unknown parent");
  parent = read(g.model);
  validate(g.events, g.step);
  const r = run(parent, g.events, g.step);
  if (
    g.sha !== (await hash(JSON.stringify(parent))) ||
    g.digest !== (await digest(parent, g.events, r.step, r.s)) ||
    r.step !== g.step ||
    !r.hits.length
  )
    throw Error("Invalid parent journal");
  sourceDigest = g.digest;
  version = process.argv[3];
  if (
    !/^cw[1-9][0-9]*$/.test(version) ||
    fs.existsSync("public/" + version + ".json")
  )
    throw Error("Provide a new version ID");
  records = g.events;
}
const rows = [];
function example(n, r, f, d, bonus) {
  const cost =
    (5.2 +
      1.3 * (1 - n) +
      Math.max(0, r - 0.38) * 6 +
      Math.max(0, r - 0.57) * 305 +
      1.7 * f -
      2.1 * bonus) /
    16;
  const drive =
    Math.min(1.3, 3.8 * f) - 0.45 - 2.7 * d - 0.17 * r + 0.08 * bonus;
  rows.push([n, r, f, d, 1, cost, drive]);
}
for (let i = 0; i < 3600; i++)
  example(
    Math.floor(random() * 9) / 8,
    Math.floor(random() * 16) / 16,
    Math.floor(random() * 5) / 4,
    Math.floor(random() * 9) / 8,
    0,
  );
for (const e of records.slice(-12)) {
  const r = run(parent, records.slice(0, e.seq), e.step);
  if (!r.live) continue;
  const c = new Colony(parent, r.s);
  inputs.push({ step: e.step, seq: e.seq, state: await hash(r.s) });
  for (let i = 0; i < N; i++) {
    if (r.s[i]) continue;
    const x = i % 160,
      y = Math.floor(i / 160);
    if (x < e.x || x >= e.x + e.size || y < e.y || y >= e.y + e.size) continue;
    const { n } = features(r.s, i);
    if (n)
      for (let k = 0; k < 8; k++)
        example(
          n / 8,
          (c.env[i] >> 4) / 16,
          Math.floor(random() * 5) / 4,
          0,
          1,
        );
  }
}
if (!inputs.length) throw Error("No surviving injury state");
const weights = Array.from({ length: 12 }, () =>
  Array.from({ length: 7 }, () => random() - 0.45),
);
const output = [0, 0],
  h = new Float64Array(12);
let loss;
for (let epoch = 0; epoch < 115; epoch++) {
  loss = 0;
  const lr = 0.007 / (1 + epoch * 0.045);
  for (let i = 0; i < rows.length; i++) {
    const j = i + Math.floor(random() * (rows.length - i));
    const row = rows[j];
    rows[j] = rows[i];
    rows[i] = row;
    let a = output[0],
      b = output[1];
    for (let u = 0; u < 12; u++) {
      const w = weights[u];
      h[u] = Math.max(
        0,
        row[0] * w[0] + row[1] * w[1] + row[2] * w[2] + row[3] * w[3] + w[4],
      );
      a += h[u] * w[5];
      b += h[u] * w[6];
    }
    const da = a - row[5],
      db = b - row[6];
    loss += da * da + db * db;
    for (let u = 0; u < 12; u++) {
      if (h[u] <= 0) continue;
      const w = weights[u],
        dh = da * w[5] + db * w[6];
      for (let k = 0; k < 5; k++) w[k] -= lr * dh * row[k];
      w[5] -= lr * h[u] * da;
      w[6] -= lr * h[u] * db;
    }
    output[0] -= lr * da;
    output[1] -= lr * db;
  }
}
if (process.argv[2] && (!inputs.length || rows.length === 3600))
  throw Error("No surviving wound boundaries in parent record");
const quantize = (x) => Math.round(x * 1024);
const model = {
  version,
  parent: await hash(JSON.stringify(parent)),
  rule: "excitable-v1",
  origin: 7760,
  seed: 2379,
  width: 160,
  height: 96,
  meristem: parent.shape ? parent.meristem : 233,
  ...(parent.shape ? { shape: parent.shape } : {}),
  units: weights.map((w) => w.map(quantize)),
  output: output.map(quantize),
  trainingRows: rows.length,
};
const raw = JSON.stringify(model);
const entry = {
  id: version,
  sha: await hash(raw),
  bytes: raw.length,
  parent: parent.version,
  inputs,
  sourceDigest,
  loss: loss / rows.length,
  training: records.map(({ x, y, size, step, seq }) => ({
    x,
    y,
    size,
    step,
    seq,
  })),
};
manifest.models = manifest.models.filter((m) => m.id !== version).concat(entry);
fs.writeFileSync("public/" + version + ".json", raw);
fs.writeFileSync("public/models.json", JSON.stringify(manifest, null, 2));
console.log(version, entry.sha, entry.loss, rows.length);
