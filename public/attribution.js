export const shortAddress = (a) => a.slice(0, 5) + "…" + a.slice(-5);
export function outcome(e, h, g) {
  if (
    g.reason === "extinct" &&
    e.seq === g.count &&
    e.removed > 0 &&
    e.step === g.stop
  )
    return "Final blow";
  if (h?.end === -1) return "Interrupted";
  if (h?.end > 0) return "Healed · " + (h.end - e.step) + " steps";
  if (!e.removed) return "No damage";
  if (g.stop !== null) return "Unhealed";
  return "Recovering";
}
export function ranks(events, hits, g) {
  const map = new Map();
  for (const e of events) {
    if (!e.actor || e.actor === g.config?.researchActor) continue;
    const a = map.get(e.actor) ?? {
      address: e.actor,
      cuts: 0,
      total: 0,
      peak: 0,
      longest: 0,
      final: 0,
    };
    const h = hits.get(e.seq);
    a.cuts++;
    a.total += e.removed;
    a.peak = Math.max(a.peak, e.removed);
    if (h?.end > 0) a.longest = Math.max(a.longest, h.end - e.step);
    if (outcome(e, h, g) === "Final blow") a.final++;
    map.set(e.actor, a);
  }
  return [...map.values()].sort(
    (a, b) =>
      b.total - a.total ||
      b.peak - a.peak ||
      a.address.localeCompare(b.address),
  );
}
