export const W = 160,
  H = 96,
  N = W * H;
export const count = (a) => a.reduce((n, v) => n + (v > 0 ? 1 : 0), 0);
export function valid(e) {
  return (
    Number.isInteger(e.x) &&
    Number.isInteger(e.y) &&
    e.x >= 0 &&
    e.y >= 0 &&
    [4, 8, 16].includes(e.size) &&
    e.x + e.size <= W &&
    e.y + e.size <= H
  );
}
export function indices({ x, y, size }) {
  const out = [];
  for (let j = y; j < y + size; j++)
    for (let i = x; i < x + size; i++) out.push(j * W + i);
  return out;
}
function mix(i) {
  i = Math.imul(i ^ (i >>> 16), 0x7feb352d);
  i = Math.imul(i ^ (i >>> 15), 0x846ca68b);
  return (i ^ (i >>> 16)) >>> 0;
}
// A stationary correlated resistance field. No cell receives a global position or clock.
function field(seed) {
  const a = new Uint8Array(N);
  for (let i = 0; i < N; i++) {
    const x = i % W,
      y = Math.floor(i / W);
    let v = 0;
    for (let j = -3; j <= 3; j++)
      for (let k = -3; k <= 3; k++) v += mix(seed + (y + j) * W + x + k) % 256;
    a[i] = Math.max(0, Math.min(255, Math.floor((v - 5700) / 6)));
  }
  return a;
}
export function features(state, i) {
  const x = i % W,
    y = Math.floor(i / W);
  let n = 0,
    axis = 0,
    diag = 0;
  for (let j = -1; j <= 1; j++)
    for (let k = -1; k <= 1; k++) {
      if (!(k || j) || x + k < 0 || x + k >= W || y + j < 0 || y + j >= H)
        continue;
      const v = state[i + j * W + k];
      if (v) n++;
      if (j && k) diag = Math.max(diag, v);
      else axis = Math.max(axis, v);
    }
  return { n, axis, diag };
}
// Quantized ReLU network predicts the cost of propagating a local signal.
export function predict(m, n, terrain, diagonal) {
  let total = m.bias * 65536;
  for (const [a, b, c, d, out] of m.weights)
    total +=
      Math.max(0, a * n * 32 + b * terrain + c * diagonal * 256 + d * 256) *
      out;
  return Math.max(1, Math.round(total / 16777216));
}
export class Colony {
  constructor(m, initial) {
    this.m = m;
    this.s = new Uint8Array(N);
    this.s[m.origin] = 255;
    if (initial) this.s.set(initial);
    this.next = new Uint8Array(N);
    this.env = field(m.seed);
    this.cost = new Int32Array(9 * 512);
    for (let n = 0; n <= 8; n++)
      for (let r = 0; r < 512; r++)
        this.cost[n * 512 + r] = predict(m, n, r % 256, r >> 8);
    this.step = 0;
    this.stable = false;
    this.live = count(this.s);
  }
  tick() {
    if (!this.live) return;
    this.step++;
    if (this.stable) return;
    const a = this.s,
      b = this.next;
    let changed = false;
    for (let i = 0; i < N; i++) {
      const x = i % W,
        L = x ? i - 1 : -999,
        R = x < W - 1 ? i + 1 : -999;
      const u = a[i - W] || 0,
        d = a[i + W] || 0,
        l = a[L] || 0,
        r = a[R] || 0;
      const ul = a[L - W] || 0,
        dl = a[L + W] || 0,
        ur = a[R - W] || 0,
        dr = a[R + W] || 0;
      const n =
        Number(!!u) +
        Number(!!d) +
        Number(!!l) +
        Number(!!r) +
        Number(!!ul) +
        Number(!!dl) +
        Number(!!ur) +
        Number(!!dr);
      let v = a[i];
      if (n) {
        const o = n * 512 + this.env[i];
        v = Math.max(
          v,
          Math.max(l, r, u, d) - this.cost[o],
          Math.max(ul, ur, dl, dr) - this.cost[o + 256],
        );
      }
      b[i] = v;
      if (v !== a[i]) {
        changed = true;
        if (!a[i]) this.live++;
      }
    }
    this.stable = !changed;
    this.s = b;
    this.next = a;
  }
  erase(ids) {
    let removed = 0;
    for (const i of ids)
      if (this.s[i]) {
        this.s[i] = 0;
        removed++;
      }
    this.live -= removed;
    this.stable = false;
    return removed;
  }
}
// Piecewise-constant population history keeps long fixed points cheap.
export class Run {
  constructor(model) {
    this.c = new Colony(model);
    this.hits = [];
    this.history = [];
    this.active = new Set();
    this.recovered = 0;
    this.cursor = 0;
  }
  advance(events, end, skip = 0) {
    const c = this.c;
    while (true) {
      while (events[this.cursor]?.step === c.step) {
        const e = events[this.cursor++];
        if (e.seq === skip) continue;
        const area = new Set(indices(e)),
          cells = [...area].filter((i) => c.s[i]);
        if (!cells.length) continue;
        for (const h of this.active)
          if (h.cells.some((i) => area.has(i))) {
            h.end = -1;
            this.active.delete(h);
          }
        c.erase(cells);
        const h = {
          cells,
          step: c.step,
          seq: e.seq,
          end: null,
          streak: 0,
          last: -1,
        };
        this.hits.push(h);
        this.active.add(h);
      }
      let observing = false;
      for (const h of this.active) {
        if (h.last !== c.step) {
          h.last = c.step;
          h.streak =
            h.cells.filter((i) => c.s[i]).length * 10 >= h.cells.length * 9
              ? h.streak + 1
              : 0;
          if (h.streak === 3) {
            this.recovered++;
            h.end = c.step;
            this.active.delete(h);
          }
        }
        if (h.streak) observing = true;
      }
      if (this.history.at(-1)?.[0] === c.step) this.history.pop();
      if (this.history.at(-1)?.[1] !== c.live)
        this.history.push([c.step, c.live]);
      if (c.step >= end || !c.live) break;
      if (c.stable && !observing)
        c.step = Math.min(end, events[this.cursor]?.step ?? end);
      else c.tick();
    }
    const start = this.hits[0]?.step ?? c.step;
    return {
      s: c.s,
      step: c.step,
      live: c.live,
      recovered: this.recovered,
      hits: this.hits,
      history: this.history,
      min: this.history.reduce(
        (n, [t, v]) => (t >= start ? Math.min(n, v) : n),
        c.live,
      ),
    };
  }
}
export function run(model, events = [], end = 0, skip = 0) {
  return new Run(model).advance(events, end, skip);
}
export function validate(events, end) {
  if (
    !Number.isSafeInteger(end) ||
    end < 0 ||
    !Array.isArray(events) ||
    events.length > 100000
  )
    throw Error("range");
  const ids = new Set();
  for (let i = 0; i < events.length; i++) {
    const e = events[i];
    if (
      !valid(e) ||
      e.seq !== i + 1 ||
      !Number.isSafeInteger(e.step) ||
      e.step < (events[i - 1]?.step ?? 0) ||
      e.step > end ||
      ids.has(e.id ?? i)
    )
      throw Error("sequence " + (i + 1));
    ids.add(e.id ?? i);
  }
}
export async function hash(data) {
  const b = typeof data === "string" ? new TextEncoder().encode(data) : data;
  return Array.from(
    new Uint8Array(await crypto.subtle.digest("SHA-256", b)),
    (v) => v.toString(16).padStart(2, "0"),
  ).join("");
}
export async function digest(m, events, step, s) {
  return hash(
    JSON.stringify([
      await hash(JSON.stringify(m)),
      events.filter((e) => e.step <= step),
      step,
      await hash(s),
    ]),
  );
}
