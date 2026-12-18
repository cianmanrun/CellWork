// Isolated test host. This file is not staged into the deployed service.
import http from "node:http";
import fs from "node:fs";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import { init } from "../hosted/schema.js";
import { Run, hash } from "../public/engine.js";
import { model } from "../ledger.js";
import { rpc, genesis } from "../rpc.js";
import { verifyAnchor } from "../anchor.js";
import {
  operate,
  resolveReceipt,
  finishRequest,
} from "../dist/vercel/chain.js";
import { snapshot } from "../dist/vercel/service.js";
import { createInterface } from "node:readline";

const devnet = process.argv[2] === "--devnet";
process.env.SOLANA_RPC = devnet
  ? "https://api.devnet.solana.com"
  : "http://127.0.0.1:18899";
const network = await rpc("getGenesisHash");
if (devnet) assert.equal(network, genesis.devnet);
else assert.ok(network && !Object.values(genesis).includes(network));
process.env.VALIDATOR_GENESIS = network;
const lines = createInterface({ input: process.stdin })[Symbol.asyncIterator]();
const { cfg, testSecret } = JSON.parse((await lines.next()).value);
process.env.CELLWORK_FEE_KEY = testSecret;
process.env.CELLWORK_SPONSOR_LIMIT = "10000";
const db = new PGlite();
const sql = (db) => {
  const tag = async (parts, ...params) =>
    (
      await db.query(
        parts.reduce((prev, x, i) => prev + "$" + i + x),
        params,
      )
    ).rows;
  tag.json = JSON.stringify;
  tag.begin = (fn) => db.transaction((inner) => fn(sql(inner)));
  return tag;
};
const query = sql(db),
  weights = model("cw3"),
  sha = await hash(JSON.stringify(weights));
await init(query, sha);
const g = {
  id: 1,
  model: "cw3",
  network: devnet ? "devnet" : "local",
  sha,
  started: 1000 * (await rpc("getBlockTime", cfg.origin)),
  config: { ...cfg, model: "cw3", open: 48, tick: 400 },
  step: 0,
  count: 0,
  recovered: 0,
  live: 1,
  damage: 0,
  synced: false,
  stop: null,
  reason: null,
};
await verifyAnchor(g);
await query`update cellwork.runs set summary=${JSON.stringify(g)} where id=1`;
const plan = { generation: 1, ...cfg, model: "cw3" };
const root = "http://127.0.0.1:4298";
const site = http.createServer(async (req, res) => {
  const u = new URL(req.url, root);
  const reply = (code, data) => {
    res.writeHead(code, {
      "content-type": "application/json",
      "cache-control": "no-store",
    });
    res.end(JSON.stringify(data));
  };
  try {
    if (req.headers.host !== "127.0.0.1:4298") return reply(403, {});
    if (!u.pathname.startsWith("/api/")) {
      const file = u.pathname === "/" ? "index.html" : u.pathname.slice(1);
      if (
        !/^(?:(?:brand|fonts)\/)?[a-zA-Z0-9_-]+\.(html|js|css|svg|woff2|json)$/.test(
          file,
        ) ||
        !fs.existsSync("public/" + file)
      )
        return reply(404, {});
      res.writeHead(200, {
        "content-type": {
          html: "text/html",
          css: "text/css",
          js: "text/javascript",
          json: "application/json",
          svg: "image/svg+xml",
          woff2: "font/woff2",
        }[file.split(".").pop()],
      });
      return res.end(fs.readFileSync("public/" + file));
    }
    const route = u.pathname === "/api/runs/1" ? "run" : u.pathname.slice(5);
    if (route === "identity") return reply(200, {});
    if (route === "receipt")
      return reply(
        200,
        (
          await resolveReceipt(
            query,
            u.searchParams.get("tx"),
            u.searchParams.get("request"),
          )
        ).data,
      );
    if (!["run", "runs", "quote", "send", "stroke"].includes(route))
      return reply(404, {});
    let selection;
    if (["quote", "send", "stroke"].includes(route)) {
      if (req.headers.origin !== root || req.method !== "POST")
        return reply(403, {});
      let raw = "";
      for await (const chunk of req) {
        raw += chunk;
        if (raw.length > 1600) throw Error("size");
      }
      selection = JSON.parse(raw);
    }
    const result = await query.begin(async (tx) => {
      const [row] = await tx`select * from cellwork.runs where id=1 for update`;
      const a = new Run(weights);
      if (row.checkpoint) {
        const snap = JSON.parse(row.checkpoint);
        assert.equal(await hash(row.checkpoint), row.stamp);
        a.restore(snap, Buffer.from(snap.bytes, "base64"));
      }
      const events = (
        await tx`select payload from cellwork.events order by seq`
      ).map((e) => JSON.parse(e.payload));
      return operate({
        tx,
        row,
        plan,
        route,
        selection,
        client: "localhost",
        now: Date.now(),
        a,
        model: weights,
        events,
        resume: u.searchParams.get("resume") === "1",
        from: Number(u.searchParams.get("from") || 0),
        snapshot,
      });
    });
    const answer = await finishRequest(result);
    if (result.ticket) {
      reply(503, { error: "Response lost" });
      return;
    } // lose the response after broadcast
    reply(answer.status || 200, answer.data);
  } catch (err) {
    console.error(err.message);
    reply(500, { error: "test failed" });
  }
});
site.listen(4298, "127.0.0.1", () => console.log("READY"));
