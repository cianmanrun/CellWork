import { hash } from "./engine.js";

// The CW5 release has one script-path spend, one canonical JSON envelope,
// one 10,000 sat postage output and no pointer field. Accept no other shape.
export async function checkReveal(ref, tx) {
  if (
    !/^[a-f0-9]{64}i0$/.test(ref.id) ||
    tx.txid + "i0" !== ref.id ||
    !tx.status?.confirmed ||
    !Number.isSafeInteger(tx.status.block_height) ||
    !/^[a-f0-9]{64}$/.test(tx.status.block_hash) ||
    tx.vin?.length !== 1 ||
    tx.vout?.length !== 1 ||
    tx.vout[0].value !== 10000 ||
    tx.vin[0].vout !== 0 ||
    tx.vin[0].witness?.length !== 3
  )
    throw Error("Bad reveal");
  const [signature, script, control] = tx.vin[0].witness;
  const prefix = "ac0063036f72640101106170706c69636174696f6e2f6a736f6e00";
  if (
    !/^[a-f0-9]{128}$/.test(signature) ||
    !/^c[01][a-f0-9]{64}$/.test(control) ||
    script.length > 100000 ||
    !/^20[a-f0-9]{64}/.test(script) ||
    !script.startsWith(prefix, 66) ||
    !script.endsWith("68")
  )
    throw Error("Wrong envelope");
  const raw = script.slice(66 + prefix.length, -2);
  if (!/^(?:[a-f0-9]{2})+$/.test(raw)) throw Error("Bad hex");
  const bytes = Uint8Array.from(raw.match(/../g), (x) => parseInt(x, 16));
  const out = [];
  for (let i = 0; i < bytes.length; ) {
    const opcode = bytes[i++];
    let n = opcode;
    if (opcode === 76) n = bytes[i++];
    if (opcode === 77) n = bytes[i++] + 256 * bytes[i++];
    if (
      !Number.isSafeInteger(n) ||
      opcode > 77 ||
      n < 1 ||
      n > 520 ||
      i + n > bytes.length ||
      (opcode === 76 && n < 76) ||
      (opcode === 77 && n < 256)
    )
      throw Error("Invalid push");
    out.push(...bytes.slice(i, i + n));
    i += n;
  }
  const payload = new Uint8Array(out);
  if (out.length !== ref.bytes || (await hash(payload)) !== ref.sha)
    throw Error("Fingerprint mismatch");
  return {
    height: tx.status.block_height,
    block: tx.status.block_hash,
    payload,
  };
}

export async function readReveal(ref) {
  const sources = await Promise.allSettled(
    ["https://mempool.space/api/", "https://blockstream.info/api/"].map(
      async (base) => {
        const response = await fetch(base + "tx/" + ref.id.slice(0, -2), {
          redirect: "error",
          referrerPolicy: "no-referrer",
          signal: AbortSignal.timeout(15000),
        });
        if (!response.ok) throw Error("Source unavailable");
        return checkReveal(ref, await response.json());
      },
    ),
  );
  const good = sources
    .filter((r) => r.status === "fulfilled")
    .map((r) => r.value);
  if (
    good.length !== 2 ||
    good[0].block !== good[1].block ||
    good[0].height !== good[1].height
  )
    throw Error(
      "Could not verify both sources. Retry or check the reveal with a Bitcoin node.",
    );
  return good[0];
}
