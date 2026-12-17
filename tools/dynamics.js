import { Colony, run, N, hash } from "../public/engine.js";
import fs from "node:fs";
const model = JSON.parse(
  fs.readFileSync("public/" + (process.argv[2] || "cw3") + ".json"),
);
for (const i of [0, 1]) {
  const c = new Colony(model);
  let min = Infinity,
    max = 0,
    total = 0,
    n = 0,
    signals = 0;
  for (let step = 1; step <= 1000; step++) {
    c.tick();
    if (i && step === 100)
      c.erase(
        Array.from(
          { length: 256 },
          (_, k) => (40 + (k >> 4)) * 160 + 72 + (k % 16),
        ),
      );
    if (step > 150) {
      max = Math.max(max, c.live);
      min = Math.min(min, c.live);
      total += c.changed || 0;
      signals += c.firing || 0;
      n++;
    }
    if ([10, 40, 100, 200, 1000].includes(step))
      console.log(i, step, c.live, c.firing, c.changed, c.stable);
  }
  console.log({ min, max, changed: total / n, firing: signals / n });
}
