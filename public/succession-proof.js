// Verify the sponsor and state signatures on the actual initialization message.
// No RPC access or wallet permissions are required here.
import { pub, encode } from "./wire.js";
export async function proveSuccessor(g) {
  const c = g.config,
    n = g.id - 3;
  if (
    !Number.isSafeInteger(n) ||
    n < 2 ||
    c.wireGeneration !== n ||
    c.instance !== g.id ||
    !Number.isSafeInteger(c.origin) ||
    c.origin <= 482866784 ||
    typeof c.proof !== "string" ||
    c.proof.length > 1644
  )
    throw Error("generation");
  const raw = Uint8Array.from(atob(c.proof), (ch) => ch.charCodeAt(0)),
    msg = raw.slice(129);
  if (
    raw[0] !== 2 ||
    encode(raw.slice(1, 65)) !== c.init ||
    msg[0] !== 2 ||
    msg[1] !== 0 ||
    msg[2] !== 3 ||
    msg[3] !== 5
  )
    throw Error("header");
  const keys = Array.from({ length: 5 }, (_, i) =>
    encode(msg.slice(4 + 32 * i, 36 + 32 * i)),
  );
  if (new Set(keys).size !== 5 || keys[0] !== c.sponsor || keys[1] !== c.state)
    throw Error("accounts");
  for (let i = 0; i < 2; i++) {
    const key = await crypto.subtle.importKey(
      "raw",
      pub(keys[i]),
      "Ed25519",
      false,
      ["verify"],
    );
    if (
      !(await crypto.subtle.verify(
        "Ed25519",
        key,
        raw.slice(1 + i * 64, 65 + i * 64),
        msg,
      ))
    )
      throw Error("signature");
  }
  let at = 196;
  if (msg[at++] !== 3) throw Error("instructions");
  function read(id, accounts) {
    if (
      keys[msg[at++]] !== id ||
      msg[at++] !== accounts.length ||
      accounts.some((a) => msg[at++] !== a)
    )
      throw Error("instruction");
    let len = msg[at++];
    if (len > 127) len = (len & 127) + 128 * msg[at++];
    const bytes = msg.slice(at, at + len);
    at += len;
    return bytes;
  }
  const create = read("11111111111111111111111111111111", [0, 1]);
  if (
    create.length !== 52 ||
    new DataView(create.buffer).getUint32(0) !== 0 ||
    new DataView(create.buffer).getBigUint64(12, true) !== 16n ||
    encode(create.slice(20)) !== c.program
  )
    throw Error("state");
  const ix = read(c.program, [1, 0]);
  if (
    ix.length !== 24 ||
    new DataView(ix.buffer).getBigUint64(0, true) !== BigInt(n) ||
    ix.slice(8).some(Boolean)
  )
    throw Error("initialization");
  if (c.researchActor) pub(c.researchActor);
  const memo = new TextDecoder().decode(
    read("MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr", []),
  );
  if (
    at !== msg.length ||
    memo !==
      "cellwork/2:" +
        n +
        ":cw5:" +
        g.sha +
        ":366340297820423a340f705b72dcfff1bd32a28b9e88d3927a920389b8b686f7:7614def90f17a01dc28a8d16de725da8320d5109db4e6047508e390a8540abadi0:dcec802ce509eda67ad27b25449d562317f157f8d7e7b937ac20043733f47a46" +
        (c.researchActor ? ":research:" + c.researchActor : "")
  )
    throw Error("commitment");
  return true;
}
