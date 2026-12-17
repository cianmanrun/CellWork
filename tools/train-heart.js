// Fit two signed margins of the training silhouette with a ReLU spline.
// Only neighbor-relayed distances and fitted coefficients exist at inference.
import fs from "node:fs";
import { hash } from "../public/engine.js";
const read = (id) => JSON.parse(fs.readFileSync("public/" + id + ".json"));
const parent = read("cw3"),
  manifest = read("models");
const knots = [0, 2, 5, 9, 14, 20, 24, 28, 32, 36, 39, 41, 42, 43, 44];
const basis = (x) => [1, ...knots.map((k) => Math.max(0, x - k))];
const samples = [];
for (let i = 0; i <= 440; i++) {
  const x = i / 10;
  const top = -13 - Math.sqrt(Math.max(0, 22 ** 2 - (x - 22) ** 2));
  const bottom = 39 - 0.98 * x - Math.max(0, x - 35) ** 2 * 0.103;
  samples.push({ x, top, bottom });
}
// Solve the regularized normal equations for both output heads.
const n = knots.length + 1;
const a = Array.from({ length: n }, () => Array(n + 2).fill(0));
for (const { x, top, bottom } of samples) {
  const f = basis(x),
    out = [...f, top, bottom];
  for (let i = 0; i < n; i++)
    for (let j = 0; j < n + 2; j++) a[i][j] += f[i] * out[j];
}
for (let i = 0; i < n; i++) a[i][i] += 1e-5;
for (let i = 0; i < n; i++) {
  const p = a[i][i];
  for (let k = 0; k < n + 2; k++) a[i][k] /= p;
  for (let j = 0; j < n; j++)
    if (i !== j) {
      const f = a[j][i];
      for (let k = 0; k < n + 2; k++) a[j][k] -= f * a[i][k];
    }
}
const margins = a.map((row) => row.slice(n).map((v) => Math.round(v * 1024)));
const shape = { knots, margins };
let loss = 0;
for (const { x, top, bottom } of samples) {
  for (const [j, v] of [top, bottom].entries()) {
    const y = basis(x).reduce((s, f, i) => s + (f * margins[i][j]) / 1024, 0);
    loss += (y - v) ** 2;
  }
}
const version = "cw4",
  model = {
    ...parent,
    version,
    parent: await hash(JSON.stringify(parent)),
    shape,
    meristem: 241,
  };
const raw = JSON.stringify(model);
const entry = {
  id: version,
  sha: await hash(raw),
  bytes: raw.length,
  parent: parent.version,
  loss: loss / (2 * samples.length),
  trainingRows: samples.length,
  objective: "Squared boundary error in cells",
  inputs: [],
  training: [],
};
manifest.models = manifest.models.filter((m) => m.id !== version).concat(entry);
fs.writeFileSync("public/cw4.json", raw);
fs.writeFileSync("public/models.json", JSON.stringify(manifest, null, 2));
console.log(entry);
