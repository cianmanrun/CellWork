// Execute a two-signature erase against the compiled program. No external RPC.
import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { generateKeyPairSync, sign } from "node:crypto";
import assert from "node:assert/strict";
import { encode } from "../public/wire.js";
import { run } from "../public/engine.js";
import { model } from "../ledger.js";
import { genesis } from "../rpc.js";
import { prepareSponsored, transactionMessage } from "../sponsorship.js";
function key() {
  const { privateKey, publicKey } = generateKeyPairSync("ed25519");
  const pub = publicKey.export({ format: "der", type: "spki" }).subarray(-32),
    seed = privateKey.export({ format: "der", type: "pkcs8" }).subarray(-32);
  return {
    privateKey,
    address: encode(pub),
    secret: encode([...seed, ...pub]),
  };
}
const win = process.platform === "win32";
const vm = spawn(
  win ? "wsl.exe" : "python3",
  [
    ...(win
      ? [
          "--exec",
          "env",
          "PYTHONPATH=" + (process.env.VM_PYTHONPATH || ""),
          "python3",
        ]
      : []),
    "chain/pipe_vm.py",
  ],
  { stdio: ["pipe", "pipe", "inherit"] },
);
const lines = createInterface({ input: vm.stdout })[Symbol.asyncIterator]();
try {
  const state = JSON.parse((await lines.next()).value);
  const sponsor = key(),
    actor = key();
  const g = {
    id: 1,
    network: "devnet",
    config: {
      state: state.state,
      program: state.program,
      sponsor: sponsor.address,
      open: 48,
    },
    synced: true,
    stop: null,
    count: 0,
  };
  const p = {
    x: 76,
    y: 44,
    size: 8,
    generation: 1,
    seq: 1,
    step: 90,
    actor: actor.address,
    blockhash: state.blockhash,
  };
  const msg = transactionMessage(g, p);
  p.raw = Buffer.concat([
    Buffer.of(2),
    Buffer.alloc(64),
    sign(null, msg, actor.privateKey),
    msg,
  ]).toString("base64");
  const ticket = await prepareSponsored(
    g,
    run(model("cw3"), [], 90),
    p,
    sponsor.secret,
    async (name) =>
      ({
        getGenesisHash: genesis.devnet,
        getFeeForMessage: { value: 10000 },
        getBalance: { value: 150000000 },
        simulateTransaction: { value: { err: null } },
      })[name],
  );
  vm.stdin.write(ticket.encoded + "\n");
  const out = JSON.parse((await lines.next()).value);
  assert.equal(out.error, undefined);
  assert.equal(out.signature, ticket.sig);
  assert.equal(Buffer.from(out.data, "base64").readBigUInt64LE(8), 1n);
  assert.equal(out.fee, 10000);
  assert.equal(out.actorBalance, 0);
  console.log(
    "LiteSVM: sponsored erase committed, payer -10,000 lamports, actor 0, sequence 1.",
  );
} finally {
  vm.stdin.end();
  vm.kill();
}
