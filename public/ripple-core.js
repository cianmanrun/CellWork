import { Run, N, W, H, validate, indices, valid, hash } from "./engine.js";
import { decodeCut } from "./atlas-core.js";
import { differsAt } from "./difference.js";

export const steps = 256;
export const categories = [
  "Both empty",
  "Both alive",
  "Same occupancy, different state",
  "Alive only with cut",
  "Alive only without cut",
];
export function distance(i, e) {
  const x = i % W,
    y = Math.floor(i / W);
  return Math.max(
    0,
    e.x - x,
    x - e.x - e.size + 1,
    e.y - y,
    y - e.y - e.size + 1,
  );
}
export function classify(a, b, i) {
  if (!!a[i] !== !!b[i]) return a[i] ? 3 : 4;
  return differsAt(a, b, i, N) ? 2 : Number(!!a[i]);
}
function restore(m, bytes, step) {
  const r = new Run(m);
  r.restore({ step, cursor: 0, hits: [], history: [] }, bytes);
  return r;
}
export function trace(model, raw, e, progress = () => {}) {
  if (
    !valid(e) ||
    !Number.isSafeInteger(e.step) ||
    e.step < 0 ||
    !Number.isSafeInteger(e.step + steps)
  )
    throw Error("Invalid event");
  const mask = indices(e).filter((i) => raw[i]);
  if (mask.length !== e.removed) throw Error("Mask mismatch");
  const a = restore(model, raw, e.step),
    b = restore(model, raw, e.step);
  const cuts = [{ x: e.x, y: e.y, step: e.step, size: e.size, seq: 1 }];
  const dist = Uint8Array.from({ length: N }, (_, i) => distance(i, e));
  const first = new Int16Array(N).fill(-1),
    firstLife = new Int16Array(N).fill(-1);
  const frames = new Uint8Array((steps + 1) * N);
  const series = [];
  let unique = 0,
    seenLife = 0,
    reach = 0,
    farthest = -1,
    peak = 0,
    peakLife = 0;
  for (let t = 0; t <= steps; t++) {
    a.advance(cuts, e.step + t);
    b.advance([], e.step + t);
    let outside = 0,
      visible = 0,
      inside = 0,
      plus = 0,
      minus = 0;
    for (let i = 0; i < N; i++) {
      const d = classify(a.c.s, b.c.s, i);
      frames[t * N + i] = d;
      if (d < 2) continue;
      if (first[i] < 0) {
        first[i] = t;
        if (dist[i]) unique++;
      }
      if (d >= 3 && firstLife[i] < 0) {
        firstLife[i] = t;
        if (dist[i]) seenLife++;
      }
      if (!dist[i]) {
        inside++;
        continue;
      }
      outside++;
      if (d >= 3) {
        visible++;
        if (d === 3) plus++;
        else minus++;
      }
      if (dist[i] > reach) {
        reach = dist[i];
        farthest = i;
      }
    }
    series.push({
      t,
      outside,
      visible,
      plus,
      minus,
      inside,
      unique,
      seenLife,
      reach,
      farthest,
      filled: mask.reduce((v, i) => v + Number(!!a.c.s[i]), 0),
    });
    if (outside > series[peak].outside) peak = t;
    if (visible > series[peakLife].visible) peakLife = t;
    if (t % 32 === 0) progress(t);
  }
  const end = a.hits[0]?.end;
  return {
    series,
    first,
    firstLife,
    frames,
    peak,
    peakLife,
    healed: end == null ? null : end - e.step,
  };
}
export async function study(model, g, seq, seed, progress) {
  validate(g.events, g.step);
  const { raw, stamp } = await decodeCut(model, g, seq, seed);
  const e = g.events[seq - 1],
    out = trace(model, raw, e, progress);
  const source = {
    run: g.id,
    seq,
    step: e.step,
    x: e.x,
    y: e.y,
    size: e.size,
    removed: e.removed,
    tx: e.tx || null,
    model: g.sha,
    checkpoint: stamp,
  };
  const data = {
    version: 1,
    study: "cellwork-ripple",
    source,
    width: W,
    height: H,
    steps,
    healed: out.healed,
    peak: out.peak,
    peakLife: out.peakLife,
    series: out.series,
    frameHash: await hash(out.frames),
  };
  const report = { ...data, sha256: await hash(JSON.stringify(data)) };
  return { ...out, report };
}
export function matches(result, candidate) {
  if (!candidate || typeof candidate !== "object") return false;
  return JSON.stringify(candidate) === JSON.stringify(result.report);
}
