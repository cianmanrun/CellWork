import { Run, validate, digest, hash } from "./engine.js";
const cache = new Map();
onmessage = async ({ data: p }) => {
  try {
    const { model, events, step, skip = 0 } = p;
    validate(events, Math.max(step, events.at(-1)?.step || 0));
    const key =
      (p.scope || "") + model.version + "-" + skip + (p.fast ? "-live" : "");
    let entry = cache.get(key);
    // Refresh recency so historical records cannot evict an active run.
    if (entry) {
      cache.delete(key);
      cache.set(key, entry);
    }
    if (
      !entry ||
      (p.fast && !!p.snapshot) ||
      entry.run.c.step > step ||
      JSON.stringify(events.slice(0, entry.run.cursor)) !== entry.prefix ||
      events[entry.run.cursor]?.step < entry.run.c.step
    ) {
      if (p.fast && !p.snapshot && step > 120) throw Error("checkpoint needed");
      entry = { run: new Run(model) };
      if (
        p.fast &&
        p.snapshot &&
        !skip &&
        p.snapshot.step <= step &&
        p.snapshot.cursor <= events.length
      ) {
        entry.run.restore(
          p.snapshot,
          Uint8Array.from(atob(p.snapshot.bytes), (a) => a.charCodeAt(0)),
        );
      }
      if (cache.size >= 8) cache.delete(cache.keys().next().value);
      cache.set(key, entry);
    }
    if (p.fast && !p.snapshot && step - entry.run.c.step > 120)
      throw Error("checkpoint needed");
    const sample = (r) => ({
      ...r,
      s: r.s.slice(),
      hits: r.hits.map(({ cells, seq, end, step }) => ({
        seq,
        end,
        step,
        removed: cells.length,
        filled: cells.filter((i) => r.s[i]).length,
      })),
    });
    // Keep short gaps between polls as actual model steps, never tween pixels.
    const frames = [];
    if (
      p.fast &&
      model.rule === "excitable-v1" &&
      !p.snapshot &&
      step - entry.run.c.step <= 72
    ) {
      for (let i = entry.run.c.step + 1; i < step && entry.run.c.live; i++) {
        const frame = sample(entry.run.advance(events, i, skip));
        // Only the verified head needs the full plot history.
        delete frame.history;
        frames.push(frame);
      }
    }
    if (p.progress) {
      while (entry.run.c.live && entry.run.c.step + 512 < step) {
        entry.run.advance(events, entry.run.c.step + 512, skip);
        postMessage({ id: p.id, progress: entry.run.c.step });
      }
    }
    const r = entry.run.advance(events, step, skip);
    entry.prefix = JSON.stringify(events.slice(0, entry.run.cursor));
    const result = { ...sample(r), frames };
    if (p.verify) {
      result.digest = await digest(model, events, r.step, result.s);
      result.stateHash = await hash(result.s);
    }
    postMessage({ id: p.id, result });
  } catch (e) {
    postMessage({ id: p.id, error: e.message });
  }
};
