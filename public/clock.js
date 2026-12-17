// A speed change must never reinterpret earlier event times.
export const COMMUNITY_TICK = 65;
export const LEGACY_TICK = 500;
export function elapsed(config, step) {
  const old = Math.min(step, config.legacySteps ?? 0);
  return old * LEGACY_TICK + (step - old) * config.tick;
}
export function stepAt(config, ms) {
  const old = config.legacySteps ?? 0;
  if (ms < old * LEGACY_TICK) return Math.max(0, Math.floor(ms / LEGACY_TICK));
  return old + Math.floor((ms - old * LEGACY_TICK) / config.tick);
}
