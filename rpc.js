import { pub, unpack, message, verifySigned } from "./public/wire.js";
import { valid } from "./public/engine.js";
export const genesis = {
  "mainnet-beta": "5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d",
  devnet: "EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG",
  testnet: "4uhcVJyU9pJkvQyS88uRDiswHXSCkY3zQawwpjk2NsNY",
};
export async function rpc(method, ...params) {
  const attempts =
    method.startsWith("get") || method === "simulateTransaction" ? 3 : 1;
  for (let i = 0; i < attempts; i++) {
    try {
      return await request(method, params);
    } catch (error) {
      if (i + 1 >= attempts || error.message === "RPC rejected request")
        throw error;
      await new Promise((resolve) =>
        setTimeout(resolve, 250 * 2 ** i + Math.random() * 150),
      );
    }
  }
}
async function request(method, params) {
  const res = await fetch(process.env.SOLANA_RPC, {
    method: "POST",
    redirect: "error",
    signal: AbortSignal.timeout(8000),
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
  if (!res.ok) throw Error("rpc");
  const r = await res.json();
  if (r.error) throw Error("RPC rejected request");
  return r.result;
}
export function pinnedGenesis(network) {
  if (
    network === "local" &&
    /^http:\/\/127\.0\.0\.1:\d+\/?$/.test(process.env.SOLANA_RPC || "")
  )
    return process.env.VALIDATOR_GENESIS;
  return genesis[network];
}
export async function sync(g, events, call = rpc) {
  const { state, program, origin } = g.config;
  pub(state);
  pub(program);
  if (
    !pinnedGenesis(g.network) ||
    (await call("getGenesisHash")) !== pinnedGenesis(g.network)
  )
    throw Error("network");
  const { context, value } = await call("getAccountInfo", state, {
    encoding: "base64",
    commitment: "finalized",
  });
  if (!value || value.owner !== program) throw Error("account");
  const data = Buffer.from(value.data[0], "base64");
  if (
    data.length !== 16 ||
    Number(data.readBigUInt64LE()) !== (g.config.wireGeneration ?? g.id) ||
    context.slot < origin
  )
    throw Error("generation");
  const n = Number(data.readBigUInt64LE(8)),
    found = new Map();
  if (n < events.length || n > 100000) throw Error("stale");
  let before;
  while (found.size < n - events.length) {
    const rows = await call("getSignaturesForAddress", state, {
      commitment: "finalized",
      limit: 100,
      before,
      minContextSlot: context.slot,
    });
    if (!rows.length || before === rows.at(-1).signature) throw Error("gap");
    before = rows.at(-1).signature;
    for (const row of rows) {
      if (row.slot < origin) throw Error("gap");
      if (row.err || row.slot > context.slot) continue;
      const tx = await call("getTransaction", row.signature, {
        commitment: "finalized",
        encoding: "json",
        maxSupportedTransactionVersion: 0,
      });
      if (!tx || !tx.meta || tx.meta.err || tx.slot !== row.slot)
        throw Error("gap");
      const m = tx.transaction.message,
        keys = m.accountKeys.concat(
          tx.meta.loadedAddresses?.writable || [],
          tx.meta.loadedAddresses?.readonly || [],
        );
      for (const ix of [
        ...m.instructions,
        ...(tx.meta.innerInstructions || []).flatMap((o) => o.instructions),
      ]) {
        if (
          keys[ix.programIdIndex] !== program ||
          keys[ix.accounts[0]] !== state
        )
          continue;
        const e = unpack(ix.data);
        if (!e.seq || e.seq <= events.length) continue;
        if (e.generation !== (g.config.wireGeneration ?? g.id) || !valid(e) || e.seq > n)
          throw Error("malformed");
        found.set(e.seq, {
          ...e,
          slot: row.slot,
          step: row.slot - origin + 1,
          tx: row.signature,
          id: row.signature + "-" + e.seq,
          actor: keys[ix.accounts[1]],
        });
      }
      if (found.size === n - events.length) break;
    }
  }
  const added = [...found.values()].sort((a, b) => a.seq - b.seq);
  if (added.some((e, i) => e.seq !== events.length + i + 1)) throw Error("gap");
  return { added, step: context.slot - origin + 1 };
}
export async function quote(g, p) {
  const { blockhash, lastValidBlockHeight } = (
    await rpc("getLatestBlockhash", { commitment: "confirmed" })
  ).value;
  const msg = message({
    ...p,
    ...g.config,
    sponsor: g.config.sponsor,
    blockhash,
    generation: (g.config.wireGeneration ?? g.id),
  });
  const fee = (
    await rpc("getFeeForMessage", Buffer.from(msg).toString("base64"), {
      commitment: "confirmed",
    })
  ).value;
  if (!Number.isSafeInteger(fee) || fee < 0) throw Error("fee");
  return { blockhash, lastValidBlockHeight, fee };
}
export async function submit(g, p) {
  if (g.config.sponsor) throw Error("sponsor required");
  const raw = Buffer.from(p.raw, "base64"),
    msg = message({ ...p, ...g.config, sponsor: undefined, generation: (g.config.wireGeneration ?? g.id) });
  const sig = await verifySigned(raw, msg, p.actor);
  if (
    (await rpc("sendTransaction", p.raw, {
      encoding: "base64",
      preflightCommitment: "confirmed",
      maxRetries: 2,
    })) !== sig
  )
    throw Error("signature");
  return { sig };
}
