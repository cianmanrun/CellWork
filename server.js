import http from "node:http";
import fs from "node:fs";
import { database, create, Ledger } from "./ledger.js";
import { quote, submit, rpc } from "./rpc.js";
import { decode } from "./public/wire.js";
const env = process.env,
  port = Number(env.PORT || 4173),
  host = env.HOST || "127.0.0.1";
const root = env.STATIC_ROOT === "dist" ? "dist/public" : "public";
const db = database();
if (env.SANDBOX === "1" && !db.prepare("SELECT 1 FROM generations").get())
  create(db, 1, "cw3");
const records = db
  .prepare("SELECT * FROM generations ORDER BY id DESC")
  .all()
  .map((r) => new Ledger(db, r));
const current = records[0],
  rate = new Map();
if (current?.g.network === "sandbox" && host !== "127.0.0.1")
  throw Error("Sandbox is loopback only");
if (current) {
  if (current.g.network === "mainnet-beta" || current.g.config.init) {
    const { verifyAnchor } = await import("./anchor.js");
    await verifyAnchor(current.g);
  }
  current.poll();
  if (current.g.network === "sandbox")
    setInterval(() => current.tick(), current.g.config.tick);
  else setInterval(() => current.poll(), 2400);
}
setInterval(() => rate.clear(), 60000).unref();
const mime = {
  html: "text/html",
  css: "text/css",
  js: "text/javascript",
  json: "application/json",
  svg: "image/svg+xml",
  png: "image/png",
  woff2: "font/woff2",
};
const src = fs.readFileSync(root + "/index.html", "utf8");
const files = new Map();
for (const name of fs.readdirSync(root, { recursive: true })) {
  if (!mime[name.split(".").at(-1)] || name.endsWith(".html")) continue;
  files.set(
    "/" + name.replaceAll("\\", "/"),
    fs.readFileSync(root + "/" + name),
  );
}
const server = http.createServer(async (req, res) => {
  if (env.CLIENT_ORIGIN && req.headers.origin === env.CLIENT_ORIGIN) {
    res.setHeader("Access-Control-Allow-Origin", env.CLIENT_ORIGIN);
    res.setHeader("Access-Control-Allow-Headers", "content-type");
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
    res.setHeader("Vary", "Origin");
    if (req.method === "OPTIONS") {
      res.writeHead(204);
      res.end();
      return;
    }
  }
  const reply = (status, data, type = "json") => {
    res.writeHead(status, {
      "Content-Type": mime[type] + "; charset=utf-8",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
      "Cache-Control": "no-store",
      "Content-Security-Policy":
        "default-src 'self'; connect-src 'self' https://api.devnet.solana.com https://api.mainnet-beta.solana.com https://mempool.space https://blockstream.info; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
    });
    res.end(
      type === "json" && !Buffer.isBuffer(data) ? JSON.stringify(data) : data,
    );
  };
  try {
    const u = new URL(req.url, "http://localhost"),
      path = u.pathname,
      q = u.searchParams;
    if (!["GET", "POST", "HEAD"].includes(req.method))
      return reply(405, { error: "method" });
    if (path.startsWith("/api/")) {
      const key =
        env.TRUST_PROXY === "1" && typeof req.headers["x-real-ip"] === "string"
          ? req.headers["x-real-ip"]
          : req.socket.remoteAddress;
      const n = (rate.get(key) || 0) + (req.method === "POST" ? 6 : 1);
      rate.set(key, n);
      if (n > 600 || rate.size > 100000) return reply(429, { error: "rate" });
      if (req.method === "GET") {
        if (path === "/api/token") {
          const view = q.get("view");
          if (q.size !== 1 || !["quote", "bars", "history", "ledger"].includes(view))
            return reply(400, { error: "Unknown token view" });
          try {
            // This read-only route never forwards cookies, headers or user URLs.
            const upstream = await fetch(
              "https://cellwork-colony.vercel.app/api/token?view=" + view,
              { redirect: "error", signal: AbortSignal.timeout(12000) },
            );
            if (upstream.ok) return reply(200, await upstream.json());
          } catch {}
          return reply(503, { error: "Token data unavailable" });
        }
        if (path === "/api/health") {
          const ok = !current || current.g.stop !== null || current.available();
          return reply(ok ? 200 : 503, {
            status: ok ? "ok" : "stale",
            generation: current?.g.id ?? null,
            network: current?.g.network ?? null,
            step: current?.result.step ?? null,
            events: current?.events.length ?? 0,
            reason: current?.error ?? null,
          });
        }
        if (path === "/api/identity")
          return reply(
            200,
            Object.fromEntries(
              db
                .prepare("SELECT name,value FROM identity")
                .all()
                .map((r) => [r.name, r.value]),
            ),
          );
        if (path === "/api/runs")
          return reply(
            200,
            records.map((r) => r.summary()),
          );
        const wall = path.match(/^\/api\/wall\/([1-9]\d{0,8})$/);
        if (wall) {
          const anchor = Number(q.get("from"));
          if (!Number.isSafeInteger(anchor) || anchor < 1 || anchor > 100000)
            return reply(400, { error: "anchor" });
          const rows = db
            .prepare(
              "SELECT seq,stamp,data FROM wall WHERE generation=? AND seq<=? AND seq>?",
            )
            .all(Number(wall[1]), anchor, anchor - 16);
          return reply(
            200,
            Object.fromEntries(
              rows.map(({ seq, stamp, data }) => [seq, { stamp, data }]),
            ),
          );
        }
        const run = records.find((r) => path === "/api/runs/" + r.g.id);
        if (run)
          return reply(
            200,
            run.export(
              Math.max(0, Number(q.get("from")) || 0),
              q.get("resume") === "1",
            ),
          );
        if (
          path === "/api/receipt" &&
          current &&
          current.g.network !== "sandbox"
        ) {
          const sig = q.get("tx");
          if (decode(sig).length !== 64) throw Error("signature");
          const status = (
            await rpc("getSignatureStatuses", [sig], {
              searchTransactionHistory: true,
            })
          ).value[0];
          return reply(200, {
            status: status?.err
              ? "failed"
              : status?.confirmationStatus || "unknown",
            height: await rpc("getBlockHeight", { commitment: "finalized" }),
          });
        }
        if (path === "/api/find") {
          for (const r of records) {
            const e = r.events.find(
              (e) => e.tx === q.get("tx") || e.id === q.get("tx"),
            );
            if (e) return reply(200, { id: r.g.id, seq: e.seq });
          }
        }
      } else if (current) {
        if (
          !req.headers.origin ||
          (req.headers.origin !== env.CLIENT_ORIGIN &&
            req.headers.origin !==
              (env.ORIGIN || "http://" + host + ":" + port)) ||
          req.headers["content-type"] !== "application/json"
        )
          return reply(403, { error: "origin" });
        let body = "";
        for await (const chunk of req) {
          body += chunk;
          if (body.length > 4096) return reply(413, { error: "size" });
        }
        const p = JSON.parse(body);
        if (path === "/api/stroke") return reply(200, current.stroke(p));
        if (
          current.g.network !== "sandbox" &&
          ["/api/quote", "/api/send"].includes(path)
        ) {
          current.check(p);
          return reply(
            200,
            await (path === "/api/quote" ? quote : submit)(current.g, p),
          );
        }
      }
      return reply(404, { error: "missing" });
    }
    if (files.has(path))
      return reply(200, files.get(path), path.split(".").at(-1));
    const known =
      /^\/(?:token|training|live|models|methods|verify|generations(?:\/[1-9]\d*(?:\/replay)?)?|replay|shared|privacy)?$/.test(
        path,
      );
    reply(
      known ? 200 : 404,
      src.replaceAll("__BASE__", env.ORIGIN || "http://" + host + ":" + port),
      "html",
    );
  } catch (e) {
    reply(400, { error: e.message === "expired" ? "expired" : "unavailable" });
  }
});
server.requestTimeout = 12000;
server.headersTimeout = 10000;
server.listen(port, host, () =>
  console.log("CellWork http://" + host + ":" + port),
);
