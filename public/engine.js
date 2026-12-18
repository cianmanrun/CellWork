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
// CW3. Three planar bytes: resource, excitation, refractory debt.
// Perception is local. Each entry is the exact Q10 output of a dense 4 → 12 → 2 ReLU MLP.
export function neural(m, n, resistance, excited, debt) {
  const x = [n * 128, resistance * 64, excited * 256, debt * 128];
  let cost = m.output[0] * 1024,
    drive = m.output[1] * 1024;
  for (const [a, b, c, d, bias, w, v] of m.units) {
    const h = Math.max(
      0,
      x[0] * a + x[1] * b + x[2] * c + x[3] * d + 1024 * bias,
    );
    cost += (h * w) / 1024;
    drive += (h * v) / 1024;
  }
  return [
    Math.max(2, Math.round((cost * 16) / 1048576)),
    Math.round((drive * 128) / 1048576),
  ];
}
const tables = new WeakMap();
function compile(m) {
  if (tables.has(m)) return tables.get(m);
  const lut = new Int16Array(9 * 16 * 5 * 9 * 2);
  for (let n = 0; n <= 8; n++)
    for (let r = 0; r < 16; r++)
      for (let f = 0; f <= 4; f++)
        for (let d = 0; d <= 8; d++) {
          lut.set(neural(m, n, r, f, d), (((n * 16 + r) * 5 + f) * 9 + d) * 2);
        }
  tables.set(m, lut);
  return lut;
}
// Relative displacement travels through live neighbors. No global position,
// target raster, external clock or forced regrowth is supplied to the rule.
function fitMargins(shape) {
  const table = [];
  for (let x = 0; x <= 128; x++) {
    const values = shape.margins[0].slice();
    for (let i = 0; i < shape.knots.length; i++) {
      const h = Math.max(0, x - shape.knots[i]);
      for (let j = 0; j < 2; j++) values[j] += h * shape.margins[i + 1][j];
    }
    table.push(values);
  }
  return table;
}
// The frontier integrates contributions from living neighbors. The learned
// conductance reads energy, directional gradients, wave, density, stress and substrate.
export function conductance(net, n, terrain, energy, wave, stress, dx, dy) {
  let v = net.bias * 1024;
  for (let j = 0; j < net.units.length; j++) {
    const u = net.units[j];
    const h = Math.max(
      0,
      u[0] * n * 128 +
        u[1] * terrain * 4 +
        u[2] * energy * 4 +
        u[3] * wave * 4 +
        u[4] * stress * 4 +
        u[5] * dx * 4 +
        u[6] * dy * 4 +
        u[7] * 1024,
    );
    v += (u[8] * h) / 1024;
  }
  return Math.max(0, Math.min(255, Math.round(v / 4096)));
}
function pulse(c) {
  const a = c.s,
    b = c.next,
    env = c.env,
    lut = c.lut;
  if (c.m.repair) b.fill(0, 3 * N);
  let live = 0,
    changed = 0,
    firing = 0,
    births = 0,
    losses = 0;
  for (let i = 0; i < N; i++) {
    const x = i % W;
    const left = x ? i - 1 : -N * 4,
      right = x < W - 1 ? i + 1 : -N * 4;
    let wave = 0,
      burden = 0;
    const repair = c.m.repair;
    let n = 0,
      excited = 0,
      peak = 0,
      dx = 0,
      dy = 0;
    for (let k = -1; k <= 1; k++) {
      const offset = k * W;
      for (let j = -1; j <= 1; j++) {
        if (!(k || j)) continue;
        const id = (j === 0 ? i : j < 0 ? left : right) + offset;
        if (id < 0 || id >= N || !a[id]) continue;
        n++;
        if (repair && !a[i]) {
          wave += a[id + N];
          burden += a[id + 4 * N];
          dx += j * a[id];
          dy += k * a[id];
        }
        if (a[id + N] >= 205) excited++;
        const v = a[id] - (k && j ? 2 : 0);
        if (v > peak) {
          peak = v;
          if (c.margins) {
            dx = a[id + 3 * N] - j;
            dy = a[id + 4 * N] - k;
          }
        }
      }
    }
    const p = a[i],
      signal = a[i + N],
      debt = a[i + N * 2];
    let energy = 0,
      nextSignal = 0,
      nextDebt = 0;
    if (n || p) {
      const terrain = env[i] >> 4;
      const idx =
        (((n * 16 + terrain) * 5 + Math.min(4, excited)) * 9 +
          Math.min(8, debt >> 5)) *
        2;
      const source = p >= c.m.meristem;
      // A differentiated core retains the seed's high potential. All other cells turn over.
      const upkeep = 1 + (signal > 145 ? 3 : 0);
      energy = Math.max(
        0,
        source ? p : p - upkeep,
        peak - lut[idx] - (signal > 145 ? 4 : 0),
      );
      if (c.margins) {
        if (p) {
          dx = a[i + 3 * N];
          dy = a[i + 4 * N];
        }
        const [upper, lower] = c.margins[Math.min(128, Math.abs(dx - 128))];
        const y = (dy - 128) * 1024;
        const margin = Math.min(y - upper, lower - y);
        const drain = Math.max(0, Math.round(-margin / 4));
        energy = Math.max(
          0,
          source ? p : p - upkeep,
          peak -
            Math.max(2, Math.round(lut[idx] * 0.47)) -
            (signal > 145 ? 2 : 0) -
            drain,
        );
      }
      if (repair) {
        if (!p && energy) {
          const incoming = conductance(
            repair,
            n,
            env[i],
            peak,
            Math.round(wave / n),
            Math.round(burden / n),
            Math.round(dx / n),
            Math.round(dy / n),
          );
          const reserve = a[i + 3 * N] + incoming;
          if (reserve < 255) {
            b[i + 3 * N] = reserve;
            energy = 0;
          } else {
            b[i + 3 * N] = 0;
            b[i + 4 * N] = Math.min(255, Math.round(burden / n) + 58);
          }
        } else if (p && energy) {
          // Newly exposed tissue spends energy on neighbors that are trying to grow.
          let demand = 0;
          if (n < 8)
            for (let y = -1; y <= 1; y++)
              for (let x0 = -1; x0 <= 1; x0++) {
                const j = i + y * W + x0;
                if (
                  j >= 0 &&
                  j < N &&
                  x + x0 >= 0 &&
                  x + x0 < W &&
                  a[j + 3 * N]
                )
                  demand++;
              }
          const stress = Math.max(
            0,
            Math.min(255, a[i + 4 * N] - 3 + demand * 5),
          );
          if (!source && stress > 90)
            energy = Math.max(0, energy - Math.floor(stress / 40));
          b[i + 4 * N] = energy ? stress : 0;
        }
      }
      if (energy > 0) {
        const drive = lut[idx + 1];
        const fire =
          (!debt && source && env[i] < 120) ||
          (drive > 0 && debt < 64) ||
          (!p && excited > 0);
        nextSignal = fire ? 255 : Math.max(0, signal - 23);
        nextDebt = fire ? 255 : Math.max(0, debt - 9 - (terrain % 6));
        if (nextSignal >= 205) firing++;
      }
    }
    if (
      energy !== p ||
      signal !== nextSignal ||
      debt !== nextDebt ||
      (repair &&
        (a[i + 3 * N] !== b[i + 3 * N] || a[i + 4 * N] !== b[i + 4 * N]))
    )
      changed++;
    if (energy) {
      live++;
      if (!p) births++;
    } else if (p) losses++;
    if (c.margins) {
      b[i + 3 * N] = energy ? dx : 0;
      b[i + 4 * N] = energy ? dy : 0;
    }
    b[i] = energy;
    b[i + N] = nextSignal;
    b[i + 2 * N] = nextDebt;
  }
  c.live = live;
  c.changed = changed;
  c.firing = firing;
  c.births = births;
  c.losses = losses;
  c.s = b;
  c.next = a;
  c.stable = changed === 0;
}

export class Colony {
  constructor(m, initial) {
    this.m = m;
    this.changed = 0;
    this.births = 0;
    this.losses = 0;
    this.firing = 0;
    this.pulsed = m.rule === "excitable-v1";
    this.margins = m.shape ? fitMargins(m.shape) : null;
    this.s = new Uint8Array(
      this.margins || m.repair ? 5 * N : this.pulsed ? 3 * N : N,
    );
    if (this.margins) this.s[3 * N + m.origin] = this.s[4 * N + m.origin] = 128;
    this.s[m.origin] = 255;
    if (this.pulsed) {
      this.s[N + m.origin] = 255;
      this.s[2 * N + m.origin] = 255;
    }
    if (initial) this.s.set(initial);
    this.next = new Uint8Array(this.s.length);
    this.env = field(m.seed);
    if (this.pulsed) this.lut = compile(m);
    else {
      this.cost = new Int32Array(9 * 512);
      for (let n = 0; n <= 8; n++)
        for (let r = 0; r < 512; r++)
          this.cost[n * 512 + r] = predict(m, n, r % 256, r >> 8);
    }
    this.step = 0;
    this.stable = false;
    this.live = count(this.s.subarray(0, N));
  }
  tick() {
    if (!this.live) return;
    this.step++;
    if (this.stable) return;
    if (this.pulsed) return pulse(this);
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
    if (this.m.repair) {
      // The exposed rim retains damage in living tissue. Full erasure leaves no seed.
      for (const i of ids) {
        if (!this.s[i]) continue;
        const x = i % W;
        for (let y = -1; y <= 1; y++)
          for (let j = -1; j <= 1; j++) {
            const k = i + y * W + j;
            if (k >= 0 && k < N && x + j >= 0 && x + j < W && this.s[k])
              this.s[k + 4 * N] = Math.min(255, this.s[k + 4 * N] + 24);
          }
      }
      for (const i of ids) this.s[i + 3 * N] = this.s[i + 4 * N] = 0;
    }
    for (const i of ids)
      if (this.s[i]) {
        this.s[i] = 0;
        if (this.pulsed) this.s[i + N] = this.s[i + 2 * N] = 0;
        if (this.margins) this.s[i + 3 * N] = this.s[i + 4 * N] = 0;
        removed++;
      }
    this.live -= removed;
    if (this.pulsed)
      this.firing = this.s
        .subarray(N, N * 2)
        .reduce((k, v) => k + Number(v >= 205), 0);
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
  restore(snapshot, bytes) {
    if (
      this.c.s.length !== bytes.length ||
      !Number.isSafeInteger(snapshot.step) ||
      snapshot.step < 0
    )
      throw Error("invalid checkpoint");
    this.c.s.set(bytes);
    this.c.live = count(bytes.subarray(0, N));
    this.c.step = snapshot.step;
    this.cursor = snapshot.cursor;
    this.hits = snapshot.hits;
    this.history = snapshot.history;
    this.active = new Set(this.hits.filter((h) => h.end === null));
    this.recovered = this.hits.filter((h) => h.end > 0).length;
    if (this.c.pulsed)
      this.c.firing = bytes
        .subarray(N, N * 2)
        .reduce((n, v) => n + Number(v >= 205), 0);
    this.c.changed = snapshot.changed || 0;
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
        c.erase(c.m.repair ? area : cells);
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
    // Downsample older graph points only. The journal and full state stay lossless.
    if (this.history.length > 4096) {
      const first = this.history.slice(0, -2048);
      const extrema = [];
      for (let i = 0; i < first.length; i += 4) {
        const span = first.slice(i, i + 4).sort((a, b) => a[1] - b[1]);
        extrema.push(...[span[0], span.at(-1)].sort((a, b) => a[0] - b[0]));
      }
      this.history = [...extrema, ...this.history.slice(-2048)];
    }
    const start = this.hits[0]?.step ?? c.step;
    return {
      s: c.s,
      changed: c.changed || 0,
      firing: c.firing || 0,
      births: c.births || 0,
      losses: c.losses || 0,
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
