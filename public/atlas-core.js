import {
  W,
  H,
  N,
  Run,
  validate,
  indices,
  digest,
  hash,
  valid,
} from "./engine.js";
import { unpack } from "./checkpoint.js";
import { region, pack } from "./clip.js";

export const horizon = 256,
  limit = 64;
export async function decodeCut(model, g, seq, seed) {
  const e = g.events[seq - 1];
  if (!e || !seed || e.seq !== seq || !valid(e)) throw Error("No checkpoint");
  const raw = await unpack(seed, new Run(model).c.s.length);
  const stamp = await digest(model, g.events.slice(0, seq - 1), e.step, raw);
  if (stamp !== seed.stamp) throw Error("Checkpoint mismatch");
  const sites = indices(e).filter((i) => raw[i]);
  if (sites.length !== e.removed) throw Error("Mask mismatch");
  return { raw, sites, stamp };
}
export async function atlas(model, g, seeds, first, last) {
  validate(g.events, g.step);
  if (
    !Number.isInteger(first) ||
    !Number.isInteger(last) ||
    first < 1 ||
    last < first ||
    last > g.events.length ||
    last - first >= limit
  )
    throw Error("Invalid window");
  const rows = [];
  for (let seq = first; seq <= last; seq++) {
    const { sites, stamp } = await decodeCut(model, g, seq, seeds[seq]);
    const { step, x, y, size, removed, tx } = g.events[seq - 1];
    rows.push({ seq, step, x, y, size, removed, tx, sites, stamp });
  }
  return rows;
}
export function footprint(rows) {
  const hits = new Uint16Array(N);
  let distinct = 0,
    repeat = 0,
    total = 0,
    peak = 0;
  for (const r of rows)
    for (const i of r.sites) {
      const n = ++hits[i];
      total++;
      if (n === 1) distinct++;
      if (n === 2) repeat++;
      peak = Math.max(peak, n);
    }
  return { hits, distinct, repeat, total, peak };
}
// Choose without looking at the outcome. Distances compare top-left corners of equal squares.
export function match(raw, e) {
  if (!valid(e) || !e.removed) return null;
  const stride = W + 1,
    sums = new Uint16Array(stride * (H + 1)),
    k = e.size;
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const i = (y + 1) * stride + x + 1;
      sums[i] =
        sums[i - 1] +
        sums[i - stride] -
        sums[i - stride - 1] +
        Number(!!raw[y * W + x]);
    }
  let best = null,
    d = -1;
  for (let y = 0; y <= H - k; y++)
    for (let x = 0; x <= W - k; x++) {
      const dx = x - e.x,
        dy = y - e.y;
      if (Math.abs(dx) < k && Math.abs(dy) < k) continue;
      const a = y * stride + x,
        b = a + k * stride;
      if (sums[b + k] - sums[a + k] - sums[b] + sums[a] !== e.removed) continue;
      const dist = dx * dx + dy * dy;
      if (dist > d) {
        d = dist;
        best = { x, y };
      }
    }
  return best;
}
export function branch(model, raw, e, pos) {
  const cut = { step: e.step, seq: 1, size: e.size, x: pos.x, y: pos.y };
  if (!valid(cut)) throw Error("Invalid location");
  const sites = indices(cut).filter((i) => raw[i]);
  if (!sites.length) throw Error("Empty selection");
  const r = new Run(model),
    box = region(cut),
    frames = [],
    curve = [];
  r.restore({ step: e.step, cursor: 0, hits: [], history: [] }, raw);
  for (let t = 0; t <= horizon; t++) {
    r.advance([cut], e.step + t);
    frames.push(pack(r.c.s, box));
    curve.push(sites.reduce((n, i) => n + Number(!!r.c.s[i]), 0));
  }
  return {
    cut,
    box,
    removed: sites.length,
    frames,
    curve,
    healed: r.hits[0].end === null ? null : r.hits[0].end - e.step,
    extinct: r.c.live === 0,
  };
}
export async function receipt(modelHash, run, row, a, b) {
  const result = ({ cut, removed, curve, healed, extinct }) => ({
    x: cut.x,
    y: cut.y,
    removed,
    curve,
    healed,
    extinct,
  });
  const data = {
    version: 1,
    study: "cellwork-location",
    modelHash,
    run,
    seq: row.seq,
    tx: row.tx,
    checkpoint: row.stamp,
    step: row.step,
    size: row.size,
    horizon,
    original: result(a),
    moved: result(b),
  };
  return { ...data, sha256: await hash(JSON.stringify(data)) };
}
