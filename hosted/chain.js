import { remoteEnabled, available } from "./relay.js";
import { capture } from "./schema.js";
import { checkProgram } from "./program.js";
import { verifyAnchor } from "./anchor.js";
import { sync, quote, rpc } from "./rpc.js";
import {
  prepareSponsored,
  transactionMessage,
  broadcast,
  sponsorIdentity,
  checkSelection,
} from "./sponsorship.js";
import { hash, digest, indices, validate } from "./runtime/engine.js";
import { decode, pub, verifyPartial } from "./runtime/wire.js";
import { randomUUID } from "node:crypto";
const issue = (status, error) => ({ status, data: { error } });
// Preserve the original error string for older clients tracking pending receipts.
const denied = (code = "SPONSOR_UNAVAILABLE") => ({
  status: 409,
  data: { error: "Sponsorship unavailable", code },
});
export function release() {
  const raw = process.env.CELLWORK_CHAIN;
  if (!raw) return null;
  const { generation, origin, program, state, init, sponsor, model } =
    JSON.parse(raw);
  if (
    !Number.isSafeInteger(generation) ||
    generation < 1 ||
    !Number.isSafeInteger(origin) ||
    origin <= 0 ||
    decode(init).length !== 64 ||
    !/^https:\/\//.test(process.env.SOLANA_RPC || "")
  )
    throw Error("configuration");
  [state, program, sponsor].forEach(pub);
  if (new Set([program, state, sponsor]).size !== 3)
    throw Error("configuration");
  return { generation, origin, program, state, init, sponsor, model };
}
export async function activate(tx, previous, plan, sha, model) {
  const { generation: id, ...p } = plan;
  if (
    id !== previous + 1 ||
    (!remoteEnabled() &&
      sponsorIdentity(process.env.CELLWORK_FEE_KEY).address !== p.sponsor)
  )
    throw Error("generation or sponsor");
  const g = {
    id,
    sha,
    model,
    network: "mainnet-beta",
    config: { ...p, open: 48, tick: 400, instance: id },
    step: 0,
    live: 1,
    count: 0,
    damage: 0,
    recovered: 0,
    stop: null,
    reason: null,
    synced: false,
  };
  await verifyAnchor(g);
  if (p.wireGeneration) {
    const raw = await rpc("getTransaction", p.init, {
      encoding: "base64",
      commitment: "finalized",
      maxSupportedTransactionVersion: 0,
    });
    if (
      !raw?.meta ||
      raw.meta.err ||
      raw.slot !== p.origin ||
      raw.transaction[1] !== "base64"
    )
      throw Error("Missing proof");
    g.config.proof = raw.transaction[0];
    await proveSuccessor(g);
  }
  await sync(g, []);
  const time = await rpc("getBlockTime", p.origin);
  if (!Number.isSafeInteger(time) || time <= 0) throw Error("clock");
  g.started = time * 1000;
  await tx`insert into cellwork.runs(id,sha,started,summary) values(${id},${sha},${g.started},${tx.json(g)})`;
  return g;
}
export async function lookup(db, route, signature, request) {
  if (route === "find") {
    if (typeof signature !== "string" || signature.length > 128)
      return issue(400, "Invalid reference");
    const [hit] =
      await db`select generation as id,seq from cellwork.events where payload::jsonb->>'tx'=${signature} or payload::jsonb->>'id'=${signature} order by seq limit 1`;
    return hit ? { data: hit } : issue(404, "Record not found");
  }
  if (!release()) return issue(409, "No Solana generation is active");
  return resolveReceipt(db, signature, request);
}
export async function resolveReceipt(db, signature, request) {
  let stage;
  if (request) {
    if (typeof request !== "string" || decode(request).length !== 64)
      return issue(400, "Invalid reference");
    const [found] =
      await db`select s.sig, s.created, j.fetched from cellwork.sponsored s
        left join cellwork.relay j using(request) where s.request=${request}`;
    signature = found?.sig;
    stage = !found
      ? "not_received"
      : signature
        ? "signed"
        : found.fetched
          ? "checking"
          : "queued";
  }
  if (
    (!request || signature) &&
    (!signature || decode(signature).length !== 64)
  )
    return issue(400, "Invalid signature");
  const height = await rpc("getBlockHeight", { commitment: "finalized" });
  const value = signature
    ? (
        await rpc("getSignatureStatuses", [signature], {
          searchTransactionHistory: true,
        })
      ).value[0]
    : null;
  return {
    data: {
      height,
      sig: signature,
      stage,
      status: value?.err ? "failed" : value?.confirmationStatus || "unknown",
    },
  };
}
async function blocked(tx, g, p, client, now) {
  const limit = Number(process.env.CELLWORK_SPONSOR_LIMIT);
  if (!Number.isSafeInteger(limit) || limit < 10000) return denied();
  const [used] = await tx`select coalesce(sum(amount),0) as spend,
 count(*) filter(where (actor=${p.actor} or client=${client}) and created>${now - 10000}) as recent,
 count(*) filter(where generation=${g.id} and seq=${p.seq} and created>${now - 100000}) as inflight
 from cellwork.sponsored`;
  if (Number(used.spend) + 10000 > limit) return denied("BUDGET");
  if (Number(used.recent)) return denied("COOLDOWN");
  if (Number(used.inflight)) return denied("IN_FLIGHT");
}
async function reserve(tx, g, r, p, client, now) {
  const binary = await checkProgram(g.config.program, rpc, "confirmed");
  if (binary.slot > g.config.origin) throw Error("Program upgraded");
  if (remoteEnabled()) {
    const request = await verifyPartial(
      Buffer.from(p.raw, "base64"),
      transactionMessage(g, p),
      p.actor,
    );
    await tx`insert into cellwork.sponsored values (${request},null,10000,${p.actor},${client},${now},${g.id},${p.seq})`;
    await tx`delete from cellwork.relay where created<${now - 120000}`;
    await tx`insert into cellwork.relay(request,job,created) values (${request},${tx.json(p)},${now})`;
    return { data: { request, queued: true } };
  }
  const ticket = await prepareSponsored(g, r, p, process.env.CELLWORK_FEE_KEY);
  await tx`insert into cellwork.sponsored values (${ticket.request},${ticket.sig},${ticket.fee},${p.actor},${client},${now},${g.id},${p.seq})`;
  return { ticket };
}
// The receipt mapping is durable before a signed wire transaction leaves this process.
export async function finishRequest(result) {
  return result.ticket ? { data: await broadcast(result.ticket) } : result;
}
export async function operate({
  tx,
  row,
  plan,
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
}) {
  const g = row.summary;
  if (route === "stroke")
    return issue(403, "Signed Solana transaction required");
  const write = ["quote", "send"].includes(route);
  // Reconcile a repeated, valid user signature before doing any new work.
  // A client or gateway may replay a POST after losing the broadcast reply.
  if (route === "send") {
    let request;
    try {
      if (
        !selection ||
        selection.generation !== g.id ||
        typeof selection.raw !== "string" ||
        selection.raw.length > 700
      )
        return denied();
      request = await verifyPartial(
        Buffer.from(selection.raw, "base64"),
        transactionMessage(g, selection),
        selection.actor,
      );
    } catch {
      return denied();
    }
    const [sent] =
      await tx`select sig from cellwork.sponsored where request=${request} and generation=${g.id} and actor=${selection.actor} and seq=${selection.seq}`;
    if (sent) return { data: { sig: sent.sig, reconciled: true } };
  }
  if (a.cursor !== events.length || a.c.step !== g.step)
    throw Error("invalid checkpoint");
  let r = a.advance(events, g.step),
    previous = row.previous;
  if (g.stop === null) {
    if (
      !plan ||
      plan.generation !== g.id ||
      Object.entries(plan).some(
        ([k, v]) => k !== "generation" && v !== g.config[k],
      )
    )
      throw Error("release mismatch");
    if (now - (g.last || 0) > 800 || write) {
      const { added, step } = await sync(g, events);
      if (step < g.step || added[0]?.step <= g.step) throw Error("late");
      validate(events.concat(added), step);
      const target = Math.min(step, g.step + 2800);
      for (const event of added) {
        if (event.step > target) break;
        r = a.advance(events, event.step);
        if (!r.live) break;
        event.removed = indices(event).filter((i) => r.s[i]).length;
        if (event.removed) previous = Buffer.from(r.s).toString("base64");
        const stamp = await digest(model, events, r.step, r.s);
        events.push(event);
        await tx`insert into cellwork.events values (${g.id},${event.seq},${randomUUID()},${JSON.stringify(event)})`;
        await capture(tx, g.id, event.seq, stamp, r.s);
      }
      r = a.advance(events, target);
      Object.assign(g, {
        step: r.step,
        live: r.live,
        damage: r.hits.length,
        count: events.length,
        recovered: r.recovered,
        last: now,
        synced: !r.live || r.step === step,
        stop: r.live ? null : r.step,
        reason: r.live ? null : "extinct",
      });
      const raw = JSON.stringify(snapshot(a, r));
      await tx`update cellwork.runs set checkpoint=${raw},stamp=${await hash(raw)},previous=${previous},summary=${tx.json(g)},stop=${g.stop} where id=${g.id}`;
    }
  }
  if (write) {
    // Only a new, unsigned review may refresh its preview. Neither the
    // requested rectangle nor the generation/sequence is ever substituted.
    if (g.stop !== null || !r.live) return denied("ENDED");
    if (!g.synced) return denied("SYNCING");
    if (selection.generation !== g.id || selection.seq !== g.count + 1)
      return denied("SEQUENCE");
    if (route === "quote" && selection.refresh === true)
      selection = { ...selection, step: r.step };
    try {
      checkSelection(g, r, selection);
    } catch {
      return denied("SELECTION");
    }
    // Check contention both before asking the user to sign and again
    // under the run lock before reserving a fee.
    const refusal = await blocked(tx, g, selection, client, now);
    if (refusal) return refusal;
    if (remoteEnabled() && !(await available(tx, g.id, now)))
      return denied("SPONSOR_UNAVAILABLE");
    if (route === "quote") {
      try {
        const data = await quote(g, selection);
        if (data.fee !== 10000) return denied("FEE");
        return {
          data: {
            ...data,
            step: r.step,
            preview: indices(selection).filter((i) => r.s[i]).length,
          },
        };
      } catch {
        return denied("QUOTE_RPC");
      }
    }
    try {
      return await reserve(tx, g, r, selection, client, now);
    } catch {
      return denied("VALIDATION");
    }
  }
  if (route === "health")
    return {
      data: remoteEnabled()
        ? {
            ...g,
            sponsorReady: g.stop === null && (await available(tx, g.id, now)),
          }
        : g,
    };
  if (route === "runs") {
    const list = [
      g,
      ...(
        await tx`select summary from cellwork.runs where id<${g.id} order by id desc`
      ).map((o) => o.summary),
    ];
    if (g.stop !== null && plan?.generation === g.id + 1)
      list.unshift(await activate(tx, g.id, plan, next.sha, next.id));
    return { data: list };
  }
  const data = {
    ...g,
    format: "cellwork/1",
    digest: await digest(model, events, r.step, r.s),
    stateHash: await hash(r.s),
    events: events.slice(from),
  };
  if (resume) data.snapshot = snapshot(a, r);
  if (previous && (resume || from < events.length)) data.before = previous;
  return { data };
}

import { proveSuccessor } from "./runtime/succession-proof.js";
export function runningPlan(base, g) {
  if (!base || g.id <= base.generation) return base;
  const {
    state,
    origin,
    init,
    researchActor,
    wireGeneration,
    program,
    sponsor,
  } = g.config;
  if (
    base.generation !== 4 ||
    g.network !== "mainnet-beta" ||
    g.model !== base.model ||
    program !== base.program ||
    sponsor !== base.sponsor ||
    wireGeneration !== g.id - 3 ||
    !Number.isSafeInteger(origin) ||
    origin <= base.origin ||
    !g.config.proof
  )
    throw Error("invalid successor");
  return {
    ...base,
    generation: g.id,
    wireGeneration,
    state,
    origin,
    init,
    ...(researchActor ? { researchActor } : {}),
  };
}
export async function rotate(db, base, body) {
  if (
    !base ||
    base.generation !== 4 ||
    base.model !== "cw5" ||
    !remoteEnabled()
  )
    throw Error("unsupported release");
  return db.begin(async (tx) => {
    await tx`select pg_advisory_xact_lock(41377183)`;
    const [{ summary: g }] =
      await tx`select summary from cellwork.runs order by id desc limit 1 for update`;
    const prior = runningPlan(base, g);
    if (g.id === body.previous + 1 && prior.init === body.init) return prior;
    if (
      g.network !== "mainnet-beta" ||
      g.id !== body.previous ||
      g.id < 4 ||
      g.reason !== "extinct" ||
      !g.synced ||
      g.stop !== g.step ||
      g.live !== 0 ||
      !Number.isSafeInteger(g.stop) ||
      g.config.state !== prior.state ||
      g.model !== base.model ||
      !Number.isSafeInteger(body.origin) ||
      body.origin <= prior.origin + g.stop - 1 ||
      decode(body.init).length !== 64
    )
      throw Error("not ready");
    pub(body.state);
    if (body.researchActor) pub(body.researchActor);
    const plan = {
      ...base,
      generation: g.id + 1,
      wireGeneration: g.id - 2,
      origin: body.origin,
      init: body.init,
      state: body.state,
      ...(body.researchActor ? { researchActor: body.researchActor } : {}),
    };
    if (
      new Set([
        plan.program,
        plan.state,
        plan.sponsor,
        prior.state,
        plan.researchActor,
      ]).size !== 5
    )
      throw Error("duplicate");
    if (
      (
        await tx`select 1 from cellwork.runs where summary->'config'->>'state'=${plan.state} limit 1`
      ).length
    )
      throw Error("reused state");
    await activate(tx, g.id, plan, g.sha, plan.model);
    return plan;
  });
}
