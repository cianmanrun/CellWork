import { Run, indices, validate, digest, hash } from "./engine.js";
import { region, pack } from "./clip.js";
import { unpack } from "./checkpoint.js";

export const horizon = 256;
export const delays = [2, 4, 8, 16, 32, 64, 128];

function restore(model, state, step) {
  const r = new Run(model);
  r.restore({ step, cursor: 0, hits: [], history: [] }, state);
  return r;
}
function frame(r, box, sites) {
  return {
    s: pack(r.c.s, box),
    filled: sites.reduce((n, i) => n + Number(!!r.c.s[i]), 0),
    population: r.c.live,
  };
}
function series(frames, sites, since) {
  let streak = 0,
    healed = null,
    total = 0;
  for (let t = 1; t <= horizon; t++) {
    const f = frames[t];
    total += f.filled;
    if (t >= since) {
      streak = sites > 0 && f.filled * 10 >= sites * 9 ? streak + 1 : 0;
      if (streak === 3 && healed === null) healed = t;
    }
  }
  return { total, healed, end: frames[horizon].filled };
}
export async function prepare(model, g, seq, seed) {
  validate(g.events, g.step);
  const e = g.events[seq - 1];
  if (!e || e.seq !== seq || !Number.isSafeInteger(e.removed) || e.removed < 0)
    throw Error("Invalid cut");
  const prefix = g.events.slice(0, seq - 1);
  let raw;
  if (seed) {
    raw = await unpack(seed, new Run(model).c.s.length);
  } else {
    if (e.step > 4096) throw Error("Missing checkpoint");
    const source = new Run(model);
    source.advance(prefix, e.step);
    if (source.c.step !== e.step) throw Error("Invalid start");
    raw = source.c.s;
  }
  const stamp = await digest(model, prefix, e.step, raw);
  if (seed && seed.stamp !== stamp) throw Error("Checkpoint mismatch");
  const r = restore(model, raw, e.step),
    box = region(e),
    area = indices(e),
    sites = area.filter((i) => raw[i]);
  if (!r.c.live || sites.length !== e.removed)
    throw Error("Erased mask mismatch");
  const cut = { step: e.step, x: e.x, y: e.y, size: e.size, seq: 1 };
  const states = new Map(),
    control = [];
  for (let t = 0; t <= horizon; t++) {
    r.advance([cut], e.step + t);
    if (t >= 1 && t <= 128 && delays.includes(t)) states.set(t, r.c.s.slice());
    control.push(frame(r, box, sites));
  }
  return {
    model,
    box,
    area,
    sites,
    states,
    control,
    base: series(control, sites.length, 0),
    stamp,
    cut,
  };
}
export function trial(ctx, delay, keep = true) {
  if (!delays.includes(delay)) throw Error("Invalid delay");
  const { box, model, states, control, cut, area, sites, base } = ctx;
  const raw = states.get(delay);
  const erased = area.reduce((n, i) => n + Number(!!raw[i]), 0);
  const r = restore(model, raw, cut.step + delay);
  const second = { ...cut, step: cut.step + delay };
  const branch = control.slice(0, delay);
  for (let t = delay; t <= horizon; t++) {
    r.advance([second], cut.step + t);
    branch.push(frame(r, box, sites));
  }
  const metrics = series(branch, sites.length, erased ? delay : 0);
  return {
    delay,
    erased,
    ...metrics,
    delta: metrics.total - base.total,
    ...(keep ? { branch } : {}),
  };
}
export async function summary(ctx, z) {
  const values = (a) => a.map((f) => f.filled);
  const body = {
    version: 1,
    checkpoint: ctx.stamp,
    cut: ctx.cut,
    originalSites: ctx.sites,
    delay: z.delay,
    erased: z.erased,
    control: values(ctx.control),
    repeat: values(z.branch),
  };
  return { ...body, sha256: await hash(JSON.stringify(body)) };
}
