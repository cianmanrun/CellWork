import { createPrivateKey, createPublicKey, sign } from "node:crypto";
import { message, verifyPartial, encode, decode, pub } from "./public/wire.js";
import { valid, indices } from "./public/engine.js";
import { rpc, pinnedGenesis } from "./rpc.js";

export function transactionMessage(g, p) {
  const { program, state, sponsor } = g.config;
  return message({
    program,
    state,
    sponsor,
    actor: p.actor,
    generation: g.config.wireGeneration ?? g.id,
    seq: p.seq,
    x: p.x,
    y: p.y,
    size: p.size,
    blockhash: p.blockhash,
  });
}
export function checkSelection(g, r, p) {
  if (
    !p ||
    !valid(p) ||
    g.stop !== null ||
    !g.synced ||
    !r.live ||
    p.generation !== g.id ||
    p.seq !== g.count + 1 ||
    p.seq > 100000 ||
    r.step < g.config.open ||
    !Number.isSafeInteger(p.step) ||
    p.step < 0 ||
    p.step > r.step ||
    r.step - p.step > 120 ||
    !indices(p).some((i) => r.s[i])
  )
    throw Error("expired");
  pub(p.actor);
}
export function sponsorIdentity(secret) {
  const raw = decode(secret);
  if (raw.length !== 64) throw Error("invalid sponsor");
  const key = createPrivateKey({
    key: Buffer.concat([
      Buffer.from("302e020100300506032b657004220420", "hex"),
      raw.slice(0, 32),
    ]),
    format: "der",
    type: "pkcs8",
  });
  const address = encode(
    createPublicKey(key).export({ type: "spki", format: "der" }).subarray(-32),
  );
  if (address !== encode(raw.slice(32))) throw Error("sponsor mismatch");
  return { address, key };
}
// Never sign arbitrary client bytes. Reconstruct the one permitted instruction,
// verify the actor and the live fee, then simulate before reserving funds.
export async function prepareSponsored(g, r, p, secret, call = rpc) {
  checkSelection(g, r, p);
  if (typeof p.raw !== "string" || p.raw.length > 700) throw Error("size");
  const { sponsor, program, state } = g.config;
  if (!sponsor || !program || !state) throw Error("configuration");
  const raw = Buffer.from(p.raw, "base64"),
    msg = transactionMessage(g, p);
  const request = await verifyPartial(raw, msg, p.actor);
  const { address, key } = sponsorIdentity(secret);
  if (
    address !== sponsor ||
    !pinnedGenesis(g.network) ||
    (await call("getGenesisHash")) !== pinnedGenesis(g.network)
  )
    throw Error("network or payer");
  const opts = { commitment: "confirmed" };
  const fee = (
    await call("getFeeForMessage", Buffer.from(msg).toString("base64"), opts)
  ).value;
  if (fee !== 10000) throw Error("fee changed");
  const balance = (await call("getBalance", sponsor, opts)).value;
  if (!Number.isSafeInteger(balance) || balance < 10000000 + fee)
    throw Error("reserve");
  const sig = sign(null, msg, key);
  raw.set(sig, 1);
  const encoded = raw.toString("base64");
  const simulation = await call("simulateTransaction", encoded, {
    encoding: "base64",
    sigVerify: true,
    ...opts,
  });
  if (simulation?.value?.err !== null) throw Error("simulation failed");
  return { request, fee, sig: encode(sig), encoded };
}
export async function broadcast({ sig, encoded }, call = rpc) {
  if (
    (await call("sendTransaction", encoded, {
      encoding: "base64",
      preflightCommitment: "confirmed",
      maxRetries: 2,
    })) !== sig
  )
    throw Error("signature mismatch");
  return { sig };
}
