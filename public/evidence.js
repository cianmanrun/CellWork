import { encode, pub, message, verifyPartial } from "./wire.js";

// An RPC confirms inclusion and execution. Both signatures independently bind
// the reviewed wire message. Nothing here requests a signer or sends a payment.
const clusters = {
  devnet: "EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG",
  "mainnet-beta": "5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d",
};
export async function verifyCut(g, event, result) {
  const { state, program, origin, sponsor } = g.config;
  const { slot, meta, transaction } = result;
  if (
    !meta ||
    meta.err !== null ||
    slot !== event.slot ||
    event.generation !== (g.config.wireGeneration ?? g.id) ||
    slot - origin + 1 !== event.step ||
    transaction?.[1] !== "base64" ||
    !sponsor
  )
    throw Error("record");
  const raw = Uint8Array.from(atob(transaction[0]), (c) => c.charCodeAt(0));
  const signature = raw.slice(1, 65);
  const blockhash = encode(raw.slice(129 + 4 + 4 * 32, 129 + 4 + 5 * 32));
  const msg = message({
    state,
    program,
    sponsor,
    blockhash,
    actor: event.actor,
    generation: (g.config.wireGeneration ?? g.id),
    seq: event.seq,
    x: event.x,
    y: event.y,
    size: event.size,
  });
  if (encode(signature) !== event.tx) throw Error("transaction");
  const pre = meta.preBalances,
    post = meta.postBalances;
  if (
    !Number.isSafeInteger(meta.fee) ||
    meta.fee <= 0 ||
    pre.length !== 4 ||
    post.length !== 4 ||
    pre[0] - post[0] !== meta.fee ||
    pre.slice(1).some((amount, i) => amount !== post[i + 1])
  )
    throw Error("fee");
  raw.fill(0, 1, 65);
  await verifyPartial(raw, msg, event.actor);
  const key = await crypto.subtle.importKey(
    "raw",
    pub(sponsor),
    "Ed25519",
    false,
    ["verify"],
  );
  if (!(await crypto.subtle.verify("Ed25519", key, signature, msg)))
    throw Error("payer");
  return { slot, fee: meta.fee };
}
export async function receiptProof(g, e) {
  if (!Object.hasOwn(clusters, g.network)) throw Error("network");
  const read = async (method, params) => {
    const response = await fetch("https://api." + g.network + ".solana.com", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
      signal: AbortSignal.timeout(10000),
      credentials: "omit",
      redirect: "error",
      referrerPolicy: "no-referrer",
    });
    if (!response.ok) throw Error("offline");
    const answer = await response.json();
    if (!answer.result) throw Error("offline");
    return answer.result;
  };
  if ((await read("getGenesisHash", [])) !== clusters[g.network])
    throw Error("network");
  return verifyCut(
    g,
    e,
    await read("getTransaction", [
      e.tx,
      {
        encoding: "base64",
        commitment: "finalized",
        maxSupportedTransactionVersion: 0,
      },
    ]),
  );
}
