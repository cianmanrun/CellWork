import { horizon, pack, region } from "./clip.js";
import { Run, digest, indices, validate } from "./engine.js";

// These checkpoints accelerate viewing only. Verify always starts at the seed.
async function unpack(seed, length) {
  const packed = Uint8Array.from(atob(seed.data), (c) => c.charCodeAt(0));
  const reader = new Blob([packed])
    .stream()
    .pipeThrough(new DecompressionStream("gzip"))
    .getReader();
  let n = 0;
  const bytes = new Uint8Array(length);
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (n + value.length > length) {
      await reader.cancel();
      throw Error("oversize");
    }
    bytes.set(value, n);
    n += value.length;
  }
  if (n !== length) throw Error("length");
  return bytes;
}

export async function excerpt(model, g, e, start, follow = false) {
  const r = new Run(model);
  const prefix = g.events.slice(0, e.seq - 1);
  if (start && typeof DecompressionStream !== "undefined") {
    const raw = await unpack(start, r.c.s.length);
    if ((await digest(model, prefix, e.step, raw)) !== start.stamp)
      throw Error("stamp");
    r.restore({ step: e.step, cursor: e.seq - 1, hits: [], history: [] }, raw);
  } else r.advance(prefix, e.step);
  const cells = indices(e).filter((i) => r.c.s[i]);
  if (r.c.step !== e.step || !r.c.live || cells.length !== e.removed)
    throw Error("mismatch");
  const frames = [],
    box = region(e);
  function take() {
    frames.push({
      s: pack(r.c.s, box),
      step: r.c.step,
      filled: cells.filter((i) => r.c.s[i]).length,
    });
  }
  take();
  // Preserve the exact immediate effect even if a second cut shares the same step.
  r.advance(g.events.slice(0, e.seq), e.step);
  take();
  r.advance(g.events, e.step);
  const h = r.hits.find((hit) => hit.seq === e.seq);
  let end = h?.end ?? null;
  while (
    h &&
    end === null &&
    r.c.live &&
    r.c.step < Math.min(g.step, e.step + horizon)
  ) {
    r.advance(g.events, r.c.step + 1);
    take();
    end = h.end;
  }
  // Optional observation after confirmed healing. Do not attribute a later
  // intervention to this wound. No frame beyond the journal is extrapolated.
  let nextCut = false;
  if (follow && end > 0) {
    const next = g.events[r.cursor];
    const limit = Math.min(g.step, end + 128, next ? next.step - 1 : Infinity);
    nextCut = !!next && next.step <= Math.min(g.step, end + 128);
    while (r.c.live && r.c.step < limit) {
      r.advance(g.events, r.c.step + 1);
      take();
    }
  }
  return {
    nextCut,
    frames,
    end,
    limited: !!h && end === null && !!r.c.live && r.c.step < g.step,
    ongoing:
      !!h &&
      end === null &&
      !!r.c.live &&
      g.stop === null &&
      r.c.step < e.step + horizon,
  };
}
if (typeof self !== "undefined")
  self.onmessage = async ({ data: { model, g, seqs, seeds, follow } }) => {
    validate(g.events, g.step);
    for (const seq of seqs) {
      try {
        const result = await excerpt(
          model,
          g,
          g.events[seq - 1],
          seeds[seq],
          follow,
        );
        postMessage(
          { seq, ...result },
          result.frames.map((f) => f.s.buffer),
        );
      } catch {
        postMessage({ seq, error: true });
      }
    }
  };
