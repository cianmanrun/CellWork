// A single legacy Solana instruction. No transfers, lookup tables or optional instructions.
const alphabet = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
export function decode(s) {
  if (typeof s !== "string" || !s.length || s.length > 560)
    throw Error("base58");
  let n = 0n;
  for (const ch of s) {
    const k = alphabet.indexOf(ch);
    if (k < 0) throw Error("alphabet");
    n = n * 58n + BigInt(k);
  }
  const out = [];
  while (n) {
    out.unshift(Number(n % 256n));
    n /= 256n;
  }
  return new Uint8Array([...new Uint8Array(s.match(/^1*/)[0].length), ...out]);
}
export function encode(bytes) {
  let n = 0n,
    out = "";
  for (const b of bytes) n = n * 256n + BigInt(b);
  while (n) {
    out = alphabet[Number(n % 58n)] + out;
    n /= 58n;
  }
  for (const b of bytes) {
    if (b) break;
    out = "1" + out;
  }
  return out;
}
export function pub(s) {
  const b = decode(s);
  if (b.length !== 32) throw Error("key");
  return b;
}
export function message({
  sponsor,
  actor,
  state,
  program,
  blockhash,
  generation,
  seq,
  x,
  y,
  size,
}) {
  const data = new Uint8Array(24),
    v = new DataView(data.buffer);
  v.setBigUint64(0, BigInt(generation), true);
  v.setBigUint64(8, BigInt(seq), true);
  data.set([x, y, size], 16);
  if (sponsor) {
    if (new Set([sponsor, actor, state, program]).size !== 4)
      throw Error("duplicate key");
    return Uint8Array.of(
      2,
      1,
      1,
      4,
      ...pub(sponsor),
      ...pub(actor),
      ...pub(state),
      ...pub(program),
      ...pub(blockhash),
      1,
      3,
      2,
      2,
      1,
      24,
      ...data,
    );
  }
  return Uint8Array.of(
    1,
    0,
    1,
    3,
    ...pub(actor),
    ...pub(state),
    ...pub(program),
    ...pub(blockhash),
    1,
    2,
    2,
    1,
    0,
    24,
    ...data,
  );
}
export function unpack(data) {
  const b = decode(data);
  if (b.length !== 24 || b.slice(19).some(Boolean)) throw Error("layout");
  const v = new DataView(b.buffer);
  return {
    generation: Number(v.getBigUint64(0, true)),
    seq: Number(v.getBigUint64(8, true)),
    x: b[16],
    y: b[17],
    size: b[18],
  };
}
export async function verifySigned(raw, msg, actor) {
  if (
    raw[0] !== 1 ||
    raw.length !== 65 + msg.length ||
    msg.some((v, i) => raw[65 + i] !== v)
  )
    throw Error("message");
  const key = await crypto.subtle.importKey(
    "raw",
    pub(actor),
    "Ed25519",
    false,
    ["verify"],
  );
  if (!(await crypto.subtle.verify("Ed25519", key, raw.slice(1, 65), msg)))
    throw Error("signature");
  return encode(raw.slice(1, 65));
}

export async function verifyPartial(raw, msg, actor) {
  if (
    msg[0] !== 2 ||
    raw.length !== 129 + msg.length ||
    raw[0] !== 2 ||
    raw.slice(1, 65).some(Boolean) ||
    msg.some((v, i) => raw[129 + i] !== v)
  )
    throw Error("message");
  const key = await crypto.subtle.importKey(
    "raw",
    pub(actor),
    "Ed25519",
    false,
    ["verify"],
  );
  if (!(await crypto.subtle.verify("Ed25519", key, raw.slice(65, 129), msg)))
    throw Error("signature");
  return encode(raw.slice(65, 129));
}
