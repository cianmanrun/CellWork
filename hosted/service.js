import {
  Run,
  indices,
  valid,
  hash,
  digest,
  validate,
} from "./runtime/engine.js";
import current from "./runtime/cw5.json" with { type: "json" };
import fs from "node:fs";
import manifest from "./runtime/models.json" with { type: "json" };
import { init, capture } from "./schema.js";
import {
  activate,
  operate,
  lookup,
  release,
  finishRequest,
  runningPlan,
  rotate,
} from "./chain.js";
import { relay } from "./relay.js";
import postgres from "postgres";
import {
  COMMUNITY_TICK,
  LEGACY_TICK,
  elapsed,
  stepAt,
} from "./runtime/clock.js";
const currentSha = await hash(JSON.stringify(current));
const registry = new Map();
for (const item of manifest.models) {
  if (!/^cw[1-9]\d*$/.test(item.id)) throw Error("Unexpected model name");
  const weights = JSON.parse(
    fs.readFileSync(new URL("./runtime/" + item.id + ".json", import.meta.url)),
  );
  if (
    (await hash(JSON.stringify(weights))) !== item.sha ||
    weights.version !== item.id
  )
    throw Error("Model checksum mismatch");
  registry.set(item.sha, weights);
}
const db = postgres(process.env.POSTGRES_URL, {
  prepare: false,
  max: 3,
  idle_timeout: 10,
  connect_timeout: 6,
  onnotice: () => {},
});
const tick = COMMUNITY_TICK,
  open = 48;
let ready;
const issue = (status, error) => ({ status, data: { error } });
export const allowed = (p) =>
  p &&
  valid(p) &&
  Number.isSafeInteger(p.generation) &&
  p.generation > 0 &&
  Number.isSafeInteger(p.seq) &&
  p.seq > 0 &&
  Number.isSafeInteger(p.step) &&
  p.step >= 0 &&
  typeof p.id === "string" &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(
    p.id,
  );
const encode = (s) => Buffer.from(s).toString("base64");
export function snapshot(a, r) {
  return {
    step: r.step,
    changed: r.changed,
    cursor: a.cursor,
    hits: r.hits,
    history: r.history,
    bytes: encode(r.s),
  };
}
export async function connect() {
  ready ??= init(db, currentSha).catch((e) => {
    ready = null;
    throw e;
  });
  await ready;
  return db;
}
export async function processRun({
  route,
  id,
  resume,
  from,
  cut,
  client,
  selection,
  signature,
  request,
}) {
  await connect();
  if (route === "relay") {
    const base = release();
    if (selection.operation === "rotate")
      return { data: await rotate(db, base, selection) };
    if (!base || selection.operation === "preflight")
      return { data: await relay(db, base, selection) };
    const [last] =
      await db`select summary from cellwork.runs order by id desc limit 1`;
    const current = runningPlan(base, last.summary);
    if (selection.operation === "status")
      return { data: { plan: current, summary: last.summary } };
    if (
      current.generation !== base.generation &&
      selection.generation !== current.generation
    )
      throw Error("stale session");
    return { data: await relay(db, current, selection) };
  }
  if (route === "wall") {
    if (!Number.isSafeInteger(from) || from < 1 || from > 100000)
      return issue(400, "Invalid page anchor");
    const rows =
      await db`select seq,stamp,data from cellwork.wall where generation=${id} and seq<=${from} and seq>${from - 16} order by seq desc`;
    return {
      data: Object.fromEntries(
        rows.map(({ seq, stamp, data }) => [seq, { stamp, data }]),
      ),
    };
  }
  const plan = release();
  const next = plan && manifest.models.find((m) => m.id === plan.model);
  if (plan && !next) throw Error("Unknown release");
  if (["receipt", "find"].includes(route))
    return lookup(db, route, signature, request);
  if (plan && cut) return issue(403, "Signed Solana transaction required");
  const result = await db.begin(async (tx) => {
    await tx`set local lock_timeout='5000ms'`;
    const [row] = id
      ? await tx`select * from cellwork.runs where id=${id} for update`
      : await tx`select * from cellwork.runs order by id desc limit 1 for update`;
    if (!row) return issue(404, "Generation not found");
    const sha = row.sha,
      model = registry.get(sha);
    if (!model) throw Error("Model mismatch");
    const [{ ms }] =
      await tx`select floor(extract(epoch from clock_timestamp())*1000)::bigint ms`;
    const now = Number(ms),
      started = Number(row.started);
    const journal =
      await tx`select payload from cellwork.events where generation=${row.id} order by seq`;
    const events = journal.map((e) => JSON.parse(e.payload));
    const a = new Run(model);
    if (row.checkpoint) {
      if ((await hash(row.checkpoint)) !== row.stamp)
        throw Error("Invalid checkpoint");
      const snap = JSON.parse(row.checkpoint);
      a.restore(snap, Buffer.from(snap.bytes, "base64"));
    }
    if (row.summary?.network === "mainnet-beta")
      return operate({
        tx,
        row,
        plan: runningPlan(plan, row.summary),
        next,
        route,
        selection,
        client,
        now,
        a,
        model,
        events,
        resume,
        from,
        snapshot,
      });
    if (route === "quote" || route === "send")
      return issue(409, "No Solana generation is active");
    const t0 = a.c.step;
    // Freeze the former clock up to the last old-rate step. Store the
    // boundary atomically alongside the checkpoint, including on a cold start.
    const upgrading =
      row.stop === null && row.summary?.config.tick === LEGACY_TICK;
    const legacySteps = upgrading
      ? Math.max(t0, Math.floor((now - started) / LEGACY_TICK))
      : (row.summary?.config.legacySteps ?? 0);
    const config =
      row.stop !== null ? row.summary.config : { tick, open, legacySteps };
    const target =
      row.stop === null
        ? Math.max(t0, stepAt(config, now - started))
        : Number(row.stop);
    validate(events, target);
    if (a.cursor !== events.length) throw Error("Sequence gap");
    let r = a.advance(events, Math.min(t0 + 2800, target));
    const synced = !r.live || r.step === target;
    let previous = row.previous;
    if (cut) {
      const existing = events.find((e) => e.id === cut.id);
      if (existing)
        return ["seq", "generation", "x", "y", "size"].every(
          (k) => existing[k] === cut[k],
        )
          ? { data: existing }
          : issue(409, "Duplicate ID");
      if (
        row.stop !== null ||
        !synced ||
        !r.live ||
        r.step < open ||
        cut.step > r.step ||
        elapsed(config, r.step) - elapsed(config, cut.step) > 20000 ||
        cut.seq !== events.length + 1
      )
        return issue(409, "Refresh the generation");
      if (now - Number(row.last_cut) < 900)
        return issue(429, "Please wait a moment between cuts");
      const removed = indices(cut).filter((i) => r.s[i]).length;
      if (!removed) return issue(409, "Choose living cells");
      if (events.length >= 3500)
        return issue(409, "Journal full. New cuts are paused.");
      const permitted =
        await tx`insert into cellwork.limits values (${client},${now + 5000}) on conflict (client) do update set until_ms=excluded.until_ms where cellwork.limits.until_ms<=${now} returning client`;
      if (!permitted.length)
        return issue(429, "Wait five seconds between cuts");
      await tx`delete from cellwork.limits where until_ms<${now}`;
      const { id, generation, seq, x, y, size } = cut;
      const e = { id, generation, seq, x, y, size, step: r.step, removed };
      await tx`insert into cellwork.events values(${generation},${seq},${id},${JSON.stringify(e)})`;
      await capture(
        tx,
        generation,
        seq,
        await digest(model, events, r.step, r.s),
        r.s,
      );
      previous = encode(r.s);
      events.push(e);
      r = a.advance(events, r.step);
    }
    // A change of model seals a living trial, never reporting a false extinction.
    // The latest-row lock covers both the final checkpoint and the next seed.
    const switching = route === "runs" && !id && plan && synced;
    const replacing =
      switching || (route === "runs" && !id && sha !== currentSha && synced);
    const stop = row.stop !== null || replacing || !r.live ? r.step : null;
    const meta = {
      id: row.id,
      model: model.version,
      sha,
      network: "community",
      config,
      started,
      step: r.step,
      live: r.live,
      damage: r.hits.length,
      recovered: r.recovered,
      count: events.length,
      stop,
      reason: stop === null ? null : r.live ? "closed" : "extinct",
      synced,
      last: now,
    };
    if (
      cut ||
      upgrading ||
      r.step - t0 >= 60 ||
      (stop !== null && row.stop === null) ||
      !row.checkpoint
    ) {
      const raw = JSON.stringify(snapshot(a, r));
      await tx`update cellwork.runs set checkpoint=${raw},stamp=${await hash(raw)},previous=${previous},summary=${tx.json(meta)},stop=${stop},last_cut=${cut ? now : Number(row.last_cut)} where id=${row.id}`;
    }
    if (cut) return { data: events.at(-1) };
    if (route === "health") return { data: meta };
    if (route === "runs") {
      const old =
        await tx`select summary from cellwork.runs where id<${row.id} order by id desc`;
      const list = [meta, ...old.map((r) => r.summary)];
      if (switching) {
        const fresh = await activate(tx, row.id, plan, next.sha, next.id);
        return { data: [fresh, ...list] };
      }
      if (
        replacing ||
        (stop !== null && now >= started + elapsed(config, stop) + 60000)
      ) {
        const next = row.id + 1;
        await tx`insert into cellwork.runs(id,sha,started) values (${next},${currentSha},${now}) on conflict do nothing`;
        list.unshift({
          ...meta,
          id: next,
          config: { tick, open, legacySteps: 0 },
          model: current.version,
          sha: currentSha,
          stop: null,
          reason: null,
          started: now,
          step: 0,
          live: 1,
          damage: 0,
          recovered: 0,
          count: 0,
        });
      }
      return { data: list };
    }
    const update = {
      ...meta,
      format: "cellwork/1",
      digest: await digest(model, events, r.step, r.s),
      stateHash: await hash(r.s),
      events: events.slice(from),
    };
    if (resume) update.snapshot = snapshot(a, r);
    if (previous && (resume || from < events.length)) update.before = previous;
    return { data: update };
  });
  return finishRequest(result);
}
