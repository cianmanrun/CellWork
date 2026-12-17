import { model } from "../ledger.js";
import { Run } from "../public/engine.js";
const start = performance.now();
const r = new Run(model("cw1")),
  log = [],
  times = [];
for (let i = 1; i <= 1000; i++) {
  if (i % 20 === 0)
    log.push({ seq: log.length + 1, step: i, x: 72, y: 40, size: 16 });
  const a = performance.now();
  r.advance(log, i);
  times.push(performance.now() - a);
}
const elapsed = performance.now() - start;
console.log(
  JSON.stringify({
    node: process.version,
    steps: r.c.step,
    strokes: log.length,
    elapsedMs: elapsed,
    p95Ms: times.sort((a, b) => a - b)[949],
    rssMiB: process.memoryUsage().rss / 1048576,
    heapMiB: process.memoryUsage().heapUsed / 1048576,
  }),
);
