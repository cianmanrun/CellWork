import { region } from "./clip.js";
// Index only positions occupied before this cut. Packed channel 0 is occupancy.
export function measure(e, frames) {
  const box = region(e),
    sites = [];
  for (let y = e.y; y < e.y + e.size; y++)
    for (let x = e.x; x < e.x + e.size; x++) {
      const offset = (y - box.y) * box.width + x - box.x;
      const erased = !!frames[0].s[offset];
      if (erased && frames[1].s[offset]) throw Error("impact mismatch");
      const changes = [];
      let alive = false;
      if (erased)
        for (let i = 1; i < frames.length; i++) {
          if (!!frames[i].s[offset] !== alive) {
            changes.push(i - 1);
            alive = !alive;
          }
        }
      sites.push({ x, y, offset, erased, first: changes[0] ?? null, changes });
    }
  const lost = sites.filter((s) => s.erased);
  if (lost.length !== e.removed) throw Error("mask mismatch");
  const steps = frames.slice(1).map((frame, n) => {
    if (frame.step !== e.step + n) throw Error("step mismatch");
    const filled = lost.reduce((k, s) => k + Number(!!frame.s[s.offset]), 0);
    if (filled !== frame.filled) throw Error("occupancy mismatch");
    return {
      n,
      filled,
      returned: lost.filter((s) => s.first !== null && s.first <= n).length,
    };
  });
  const times = lost
    .map((s) => s.first)
    .filter((x) => x !== null)
    .sort((a, b) => a - b);
  return {
    sites,
    steps,
    earliest: times[0] ?? null,
    latest: times.at(-1) ?? null,
    half: times[Math.ceil(e.removed / 2) - 1] ?? null,
    full: e.removed
      ? (steps.find((s) => s.filled === e.removed)?.n ?? null)
      : null,
  };
}
