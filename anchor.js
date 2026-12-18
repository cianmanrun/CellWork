import { checkProgram } from "./program.js";
import fs from "node:fs";
import { createHash } from "node:crypto";
import { decode, unpack } from "./public/wire.js";
import { rpc, pinnedGenesis } from "./rpc.js";
const sha = (data) => createHash("sha256").update(data).digest("hex");
export function manifestText(model, id, network) {
  const m = JSON.parse(fs.readFileSync("public/models.json")).models.find(
    (row) => row.id === model,
  );
  if (
    !m ||
    sha(fs.readFileSync("public/" + model + ".json")) !== m.sha ||
    !Number.isSafeInteger(id) ||
    id < 1
  )
    throw Error("Unknown release");
  const ref = JSON.parse(fs.readFileSync("public/inscriptions.json"))[model];
  if (
    network === "mainnet-beta" &&
    (!ref ||
      !/^[0-9a-f]{64}i[0-9]+$/.test(ref.id) ||
      !/^[0-9a-f]{64}$/.test(ref.sha))
  )
    throw Error("Verified Bitcoin inscription required");
  const source = fs.readFileSync(
    ["cw1", "cw2", "cw3", "cw4"].includes(model)
      ? "public/engine-v1.js"
      : "public/engine.js",
    "utf8",
  );
  if (ref) {
    const weights = JSON.parse(fs.readFileSync("public/" + model + ".json"));
    const initial = weights.repair
      ? "uint8[76800] = 0; state[origin] = state[origin+15360] = state[origin+30720] = 255"
      : weights.shape
        ? "uint8[76800] = 0; state[origin] = state[origin+15360] = state[origin+30720] = 255; state[origin+46080] = state[origin+61440] = 128"
        : weights.rule === "excitable-v1"
          ? "uint8[46080] = 0; state[origin] = state[origin+15360] = state[origin+30720] = 255"
          : "uint8[15360] = 0; state[model.origin] = 255";
    const bytes = JSON.stringify({
      format: "cellwork/1",
      model: weights,
      initial,
      source,
    }).replace(
      /[^\x00-\x7f]/g,
      (c) => "\\u" + c.charCodeAt(0).toString(16).padStart(4, "0"),
    );
    if (ref.sha !== sha(bytes) || ref.bytes !== Buffer.byteLength(bytes))
      throw Error("Registered Bitcoin payload differs from current release");
  }
  return [
    "cellwork/2",
    id,
    m.id,
    m.sha,
    sha(source),
    ref?.id || "uninscribed",
    ref?.sha || "none",
  ].join(":");
}
export async function verifyAnchor(g, call = rpc) {
  const { state, program, init, origin } = g.config;
  if (
    !init ||
    !pinnedGenesis(g.network) ||
    (await call("getGenesisHash")) !== pinnedGenesis(g.network)
  )
    throw Error("untrusted network or missing initialization");
  const code = await checkProgram(program, call);
  if (code.slot > origin) throw Error("Program changed since initialization");
  const tx = await call("getTransaction", init, {
    encoding: "json",
    commitment: "finalized",
    maxSupportedTransactionVersion: 0,
  });
  if (
    !tx?.meta ||
    tx.meta.err ||
    tx.slot !== origin ||
    tx.transaction.signatures[0] !== init
  )
    throw Error("unconfirmed generation");
  const {
    accountKeys: keys,
    instructions: ix,
    header,
  } = tx.transaction.message;
  const start = ix.find(
    (i) => keys[i.programIdIndex] === program && keys[i.accounts[0]] === state,
  );
  const memo = ix.find(
    (i) =>
      keys[i.programIdIndex] === "MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr",
  );
  if (!start || start.accounts[0] >= header.numRequiredSignatures || !memo)
    throw Error("unsigned state or no commitment");
  const e = unpack(start.data);
  if (
    (g.config.wireGeneration != null &&
      (g.id <= 4 ||
        g.config.wireGeneration !== g.id - 3 ||
        keys[0] !== g.config.sponsor ||
        keys[1] !== state ||
        header.numRequiredSignatures !== 2 ||
        ix.length !== 3 ||
        start.accounts[1] !== 0)) ||
    e.generation !== (g.config.wireGeneration ?? g.id) ||
    e.seq ||
    e.x ||
    e.y ||
    e.size ||
    Buffer.from(decode(memo.data)).toString() !==
      manifestText(g.model, g.config.wireGeneration ?? g.id, g.network) +
        (g.config.researchActor ? ":research:" + g.config.researchActor : "")
  )
    throw Error("release mismatch");
  return true;
}
