import fs from "node:fs";
import { Run } from "../public/engine.js";
const dir = process.argv[2] || "public/archive/4";
const j = JSON.parse(fs.readFileSync(dir + "/journal.json"));
const models = [
  JSON.parse(fs.readFileSync("public/" + j.model + ".json")),
  JSON.parse(fs.readFileSync(dir + "/candidate.json")),
];
const cases = [
  ["Center", [[72, 40, 16]]],
  ["North edge", [[73, 13, 16]]],
  ["Small center", [[76, 44, 8]]],
  [
    "Two sides",
    [
      [61, 39, 16],
      [83, 39, 16],
    ],
  ],
  [
    "Cross",
    [
      [70, 35, 16],
      [74, 49, 16],
      [62, 41, 16],
      [85, 41, 16],
    ],
  ],
  ["Corner", [[55, 24, 16]]],
  [
    "Sweep",
    [
      [56, 40, 16],
      [72, 40, 16],
      [88, 40, 16],
    ],
  ],
  [
    "Core removal",
    Array.from({ length: 9 }, (_, k) => [
      56 + (k % 3) * 16,
      24 + Math.floor(k / 3) * 16,
      16,
    ]),
  ],
];
const rows = cases.map(([name, rects]) => ({
  name,
  events: rects.map(([x, y, size], i) => ({
    seq: i + 1,
    x,
    y,
    size,
    step: 350 + i * 12,
  })),
  results: [],
}));
for (const m of models) {
  const seed = new Run(m).advance([], 349);
  for (const trial of rows) {
    const r = new Run(m);
    r.restore({ step: 349, cursor: 0, hits: [], history: [] }, seed.s);
    const v = r.advance(trial.events, trial.events.at(-1).step + 500);
    trial.results.push({
      step: v.step,
      live: v.live,
      hits: v.hits.length,
      healed: v.recovered,
    });
  }
}
console.table(rows.map((t) => [t.name, ...t.results.map((r) => r.live)]));
fs.writeFileSync(dir + "/stress.json", JSON.stringify(rows));
