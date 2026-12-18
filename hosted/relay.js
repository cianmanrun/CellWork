import { createHash, timingSafeEqual } from "node:crypto";
import { rpc, pinnedGenesis } from "./rpc.js";
import { encode, pub, verifyPartial } from "./runtime/wire.js";
import { transactionMessage, broadcast } from "./sponsorship.js";

export function remoteEnabled() {
  return (
    /^[a-f0-9]{64}$/.test(process.env.CELLWORK_RELAY_HASH || "") &&
    !process.env.CELLWORK_FEE_KEY
  );
}
export function authorized(header) {
  if (!remoteEnabled() || !/^Bearer [0-9a-f]{64}$/.test(header || ""))
    return false;
  return timingSafeEqual(
    createHash("sha256").update(header.slice(7)).digest(),
    Buffer.from(process.env.CELLWORK_RELAY_HASH, "hex"),
  );
}
export async function validatedSubmission(plan, job, body) {
  if (
    typeof body.wire !== "string" ||
    body.wire.length > 700 ||
    job.generation !== plan.generation
  )
    throw Error("invalid relay request");
  const partial = Buffer.from(job.raw, "base64"),
    wire = Buffer.from(body.wire, "base64");
  const msg = transactionMessage({ config: plan, id: plan.generation }, job);
  if (
    (await verifyPartial(partial, msg, job.actor)) !== body.request ||
    wire[0] !== 2 ||
    !wire.subarray(65).equals(partial.subarray(65))
  )
    throw Error("invalid erase");
  const key = await crypto.subtle.importKey(
    "raw",
    pub(plan.sponsor),
    "Ed25519",
    false,
    ["verify"],
  );
  const sig = wire.subarray(1, 65);
  if (!(await crypto.subtle.verify("Ed25519", key, sig, msg)))
    throw Error("invalid sponsor");
  return { sig: encode(sig), encoded: wire.toString("base64") };
}
export async function relay(db, plan, body) {
  if (!remoteEnabled()) throw Error("offline");
  if (body.operation === "preflight") {
    if ((await rpc("getGenesisHash")) !== pinnedGenesis("mainnet-beta"))
      throw Error("wrong network");
    const slot = await rpc("getSlot", { commitment: "finalized" });
    return { slot, active: Boolean(plan) };
  }
  if (!plan) throw Error("offline");
  const now = Date.now();
  if (body.operation === "next") {
    await db`insert into cellwork.workers values (${plan.generation},${now})
      on conflict (generation) do update set seen=excluded.seen
      where cellwork.workers.seen < ${now - 6000}`;
    const [item] =
      await db`update cellwork.relay set fetched=coalesce(fetched,${now}) where request=(
      select j.request from cellwork.relay j join cellwork.sponsored s using(request)
      join cellwork.runs r on r.id=s.generation
      where s.generation=${plan.generation} and s.sig is null and s.created>${now - 60000}
      and r.stop is null and s.seq=(r.summary->>'count')::int+1 order by s.created limit 1) returning job`;
    return { job: item?.job || null };
  }
  if (
    body.operation !== "submit" ||
    typeof body.request !== "string" ||
    body.request.length > 100
  )
    throw Error("invalid");
  const ticket = await db.begin(async (tx) => {
    const [item] =
      await tx`select j.job,s.sig from cellwork.relay j join cellwork.sponsored s using(request)
      where s.generation=${plan.generation} and s.created>${now - 80000} and s.request=${body.request} for update`;
    if (!item) throw Error("unknown request");
    const valid = await validatedSubmission(plan, item.job, body);
    if (item.sig && item.sig !== valid.sig) throw Error("conflict");
    await tx`update cellwork.sponsored set sig=${valid.sig} where request=${body.request}`;
    return valid;
  });
  return broadcast(ticket);
}

export async function available(tx, generation, now) {
  const limit = Number(process.env.CELLWORK_SPONSOR_LIMIT);
  if (!Number.isSafeInteger(limit) || limit < 10000) return false;
  const [state] =
    await tx`select seen,(select coalesce(sum(amount),0) from cellwork.sponsored) as used from cellwork.workers where generation=${generation}`;
  return Boolean(
    state &&
    Number(state.seen) >= now - 20000 &&
    Number(state.used) + 10000 <= limit,
  );
}
