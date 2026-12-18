import postgres from "postgres";
import {
  mint,
  account,
  append,
  totals,
  selectPool,
  candles,
  original,
} from "../../public/token-proof.js";
import seed from "../../public/token-records.json" with { type: "json" };
let db;
const current = () => Math.floor(Date.now() / 1000);
async function read(url, opts, timeout = 5800) {
  const r = await fetch(url, {
    ...opts,
    signal: AbortSignal.timeout(timeout),
    redirect: "error",
  });
  if (!r.ok) throw Error("Source unavailable");
  return r.json();
}
async function rpc(method, params) {
  const body = JSON.stringify({ jsonrpc: "2.0", id: 1, method, params });
  for (const host of new Set(
    [process.env.SOLANA_RPC, "https://api.mainnet-beta.solana.com"].filter(
      Boolean,
    ),
  )) {
    try {
      const data = await read(
        host,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body,
        },
        3500,
      );
      if (data.result != null) return data.result;
    } catch {}
  }
  throw Error("No finalized data");
}
let best;
async function market() {
  if (best && current() - best.time < 11) return best;
  const data = await read(
    "https://api.dexscreener.com/token-pairs/v1/solana/" + mint,
  );
  best = { ...selectPool(data), time: current() };
  return best;
}
async function chart(long) {
  const { pool } = await market();
  const url =
    "https://api.geckoterminal.com/api/v2/networks/solana/pools/" +
    pool +
    "/ohlcv/" +
    (long ? "hour" : "minute") +
    "?aggregate=1&limit=1000&currency=usd&token=base";
  const data = await read(url);
  return { pool, time: current(), bars: candles(data) };
}
async function supply() {
  const s = await rpc("getTokenSupply", [mint, { commitment: "finalized" }]);
  if (
    s.value.decimals !== 6 ||
    !/^\d+$/.test(s.value.amount) ||
    !Number.isSafeInteger(s.context.slot) ||
    s.context.slot < seed.slot ||
    BigInt(s.value.amount) > BigInt(seed.supply)
  )
    throw Error("Invalid supply");
  return { supply: s.value.amount, slot: s.context.slot };
}
async function handleLedger() {
  const now = current();
  let state = structuredClone(seed),
    partial = true;
  const fresh = supply().catch(() => null);
  let store, version;
  try {
    if (process.env.POSTGRES_URL) {
      db ??= postgres(process.env.POSTGRES_URL, {
        prepare: false,
        connect_timeout: 4,
        idle_timeout: 10,
        max: 1,
        onnotice: () => {},
      });
      await db`create table if not exists cellwork.token_proofs(mint text primary key, version bigint not null default 0, doc jsonb not null)`;
      const [prev] =
        await db`select version,doc from cellwork.token_proofs where mint=${mint}`;
      if (prev?.doc?.mint === mint) {
        totals(prev.doc.records);
        state = prev.doc;
        version = prev.version;
      }
      store = db;
    }
  } catch {}
  const data = await fresh;
  if (data && data.slot >= state.slot) Object.assign(state, data);
  const supplyOk = !!data && state.slot === data.slot;
  const start = state.tip;
  try {
    if (state.checked && now - state.checked < 12) partial = false;
    else {
      const rows = await rpc("getSignaturesForAddress", [
        account,
        {
          commitment: "finalized",
          limit: 1000,
          until: state.tip,
          minContextSlot: state.slot,
        },
      ]);
      if (!Array.isArray(rows) || rows.length >= 1000)
        throw Error("Incomplete window");
      const pending = rows.reverse().slice(0, 6);
      for (const row of pending) {
        if (row.confirmationStatus !== "finalized" || row.slot > state.slot)
          throw Error("Awaiting supply");
        const tx = row.err
          ? null
          : await rpc("getTransaction", [
              row.signature,
              {
                encoding: "jsonParsed",
                commitment: "finalized",
                maxSupportedTransactionVersion: 1,
              },
            ]);
        append(state, row, tx);
      }
      partial = rows.length > pending.length;
      if (!partial) state.checked = now;
    }
  } catch {}
  const t = totals(state.records);
  if (t.burns > original - BigInt(state.supply))
    throw Error("Snapshot mismatch");
  if (store && (start !== state.tip || state.checked === now)) {
    try {
      if (version === undefined)
        await store`insert into cellwork.token_proofs(mint,doc) values(${mint},${store.json(state)}) on conflict do nothing`;
      else
        await store`update cellwork.token_proofs set doc=${store.json(state)},version=version+1 where mint=${mint} and version=${version}`;
    } catch {}
  }
  return { ...state, supplyOk, partial };
}
export default async function handler(req, res) {
  const origin = req.headers.origin;
  res.setHeader(
    "Access-Control-Allow-Origin",
    origin === "https://cianmanrun.github.io"
      ? origin
      : "https://cellwork.network",
  );
  res.setHeader("Vary", "Origin");
  res.setHeader("X-Content-Type-Options", "nosniff");
  const { view } = req.query;
  const fn = {
    quote: market,
    bars: () => chart(false),
    history: () => chart(true),
    ledger: handleLedger,
  }[view];
  if (
    req.method !== "GET" ||
    typeof view !== "string" ||
    !["quote", "bars", "history", "ledger"].includes(view) ||
    Object.keys(req.query).length !== 1
  )
    return res.status(400).json({ error: "Unknown request" });
  try {
    const data = await fn();
    const seconds =
      view === "quote"
        ? 12
        : view === "ledger"
          ? 18
          : view === "bars"
            ? 40
            : 120;
    res.setHeader(
      "Vercel-CDN-Cache-Control",
      "public, max-age=" + seconds + ", stale-while-revalidate=30",
    );
    res.setHeader("Cache-Control", "public, max-age=5");
    return res.status(200).json({ mint, ...data });
  } catch {
    return res.status(503).json({ error: "Market source unavailable" });
  }
}
