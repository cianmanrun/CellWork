import fs from "node:fs";
import { Colony, features, hash, run, N } from "../public/engine.js";
let rng = 139;
const rand = () =>
  (rng = (Math.imul(rng, 1664525) + 1013904223) >>> 0) / 4294967296;
const samples = [];
for (let i = 0; i < 4000; i++) {
  const n = 1 + Math.floor(rand() * 8),
    r = rand(),
    d = +(rand() > 0.5);
  samples.push([
    n / 8,
    r,
    d,
    6 +
      2 * d +
      Math.max(0, r - 0.56) * 730 +
      Math.max(0, r - 0.4) * 17 +
      2 * (1 - n / 8),
  ]);
}
function train(version, parent, damage) {
  const units = [
    [0, 1, 0, -0.56, 680],
    [0, 1, 0, -0.4, 10],
    [0, 0, 1, 0, 1],
    [-1, 0, 0, 1, 1],
    [0, 1, 0, 0, 0],
  ];
  let bias = 5;
  const data = samples.slice();
  for (const c of damage)
    for (let i = 0; i < N; i++) {
      if (c.s[i]) continue;
      const { n, axis, diag } = features(c.s, i);
      if (!n) continue;
      for (const d of [0, 1]) {
        const r = c.env[i] / 256;
        const target = Math.max(
          2,
          6 +
            2 * d +
            Math.max(0, r - 0.56) * 730 +
            Math.max(0, r - 0.4) * 17 +
            2 * (1 - n / 8) -
            2,
        );
        for (let k = 0; k < 12; k++) data.push([n / 8, r, d, target]);
      }
    }
  // Supervised fixed-basis MLP. Fit the readout using normalized batch gradient descent.
  for (let epoch = 0; epoch < 240; epoch++) {
    let err = 0;
    const grad = units.map(() => 0),
      norm = units.map(() => 0);
    for (const [x, y, z, t] of data) {
      const h = units.map(([a, b, c, d]) =>
        Math.max(0, a * x + b * y + c * z + d),
      );
      const delta = h.reduce((v, q, j) => v + q * units[j][4], bias) - t;
      err += delta;
      for (let i = 0; i < h.length; i++) {
        grad[i] += delta * h[i];
        norm[i] += h[i] * h[i];
      }
    }
    units.forEach((u, i) => (u[4] -= (0.19 * grad[i]) / (norm[i] + 1)));
    bias -= (0.19 * err) / data.length;
  }
  // Q8 input and output weights. Bias uses Q8 on a 256-scaled accumulator.
  const m = {
    version,
    parent,
    trainingRows: data.length,
    origin: 7760,
    seed: 2379,
    width: 160,
    height: 96,
    rule: "local-resistance-v1",
    bias: Math.round(bias * 256),
    weights: units.map((u) => u.map((v) => Math.round(v * 256))),
  };
  fs.writeFileSync("public/" + version + ".json", JSON.stringify(m));
  return m;
}
function sample(model, events) {
  const r = run(model, events, events.at(-1).step);
  if (!r.live) throw Error("Need living cells");
  return new Colony(model, r.s);
}
const first = train("cw1", null, []);
const trainEvents = [
  { seq: 1, step: 48, x: 72, y: 40, size: 16 },
  { seq: 2, step: 52, x: 87, y: 43, size: 8 },
];
const damage = [
  sample(first, trainEvents.slice(0, 1)),
  sample(first, trainEvents),
];
if (process.argv[2]) {
  const input = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
  if (
    input.model !== (await hash(JSON.stringify(first))) ||
    input.state.length !== N ||
    !input.state.some(Boolean) ||
    input.state.some((n) => !Number.isInteger(n) || n < 0 || n > 255)
  )
    throw Error("Invalid parent sample");
  damage.push(new Colony(first, input.state));
}
const second = train("cw2", await hash(JSON.stringify(first)), damage);
const models = [];
for (const model of [first, second]) {
  const state = run(model, [], 64);
  console.log(model.version, state.live, model.weights, model.bias);
  models.push({
    id: model.version,
    sha: await hash(JSON.stringify(model)),
    bytes: JSON.stringify(model).length,
  });
}
fs.writeFileSync(
  "public/models.json",
  JSON.stringify(
    {
      models: models.concat(
        (fs.existsSync("public/models.json")
          ? JSON.parse(fs.readFileSync("public/models.json")).models
          : []
        ).filter((m) => !["cw1", "cw2", "cw3"].includes(m.id)),
      ),
      trainEvents,
      holdout: [{ seq: 1, x: 88, y: 45, size: 8, step: 55 }],
      samples: await Promise.all(damage.map((c) => hash(c.s))),
    },
    null,
    2,
  ),
);
