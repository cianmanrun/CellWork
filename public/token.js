import { $, main, copy, save, get, hosted, fmt, link } from "./ui.js";
import {
  mint,
  deployer,
  account,
  launch,
  original,
  totals,
  poolAddress,
} from "./token-proof.js";
import { marketChart, date, price, num } from "./token-chart.js";
const address = (key, title) =>
  link("https://solscan.io/account/" + key, title);
const tx = (sig, title) => link("https://solscan.io/tx/" + sig, title);
const raw = (n, d = 6) => {
  const scale = 10n ** BigInt(d),
    x = BigInt(n);
  return (
    (x / scale).toLocaleString("en-US") +
    ("." + (x % scale).toString().padStart(d, "0")).replace(/\.?0+$/, "")
  );
};
const stat = (label, id) =>
  "<div><dt>" + label + '</dt><dd id="' + id + '">…</dd></div>';
const controls = (id, names) =>
  '<div class="tk-switch" id="' +
  id +
  '">' +
  names
    .map(
      (n, i) =>
        '<button type="button" aria-pressed="' + !i + '">' + n + "</button>",
    )
    .join("") +
  "</div>";
const stamp = (t) => new Date(t * 1000).toISOString().slice(11, 19) + " UTC";
const set = (s, t) => {
  $(s).textContent = t;
};
const money = (v) => (Number.isFinite(v) ? "$" + num(v) : "Unavailable");
const service = hosted
  ? document.querySelector('meta[name="cellwork-service"]').content
  : "https://cellwork-colony.vercel.app";
async function fetchView(view) {
  const r = await fetch(service + "/api/token?view=" + view, {
    signal: AbortSignal.timeout(15000),
  });
  if (!r.ok) throw Error("Unavailable");
  const data = await r.json();
  if (data.mint !== mint) throw Error("Contract mismatch");
  return data;
}
export async function token() {
  main(`<article id="token">
 <div class="tk-title"><div><h1>$CELLWORK</h1><div class="tk-contract"><button id="tk-copy" class="text" title="Copy contract address">${mint}</button><span id="tk-copied">Copy CA</span></div></div><div class="tk-links">${link("https://pump.fun/coin/" + mint, "Pump.fun")}${link("https://solscan.io/token/" + mint, "Solscan")}<a id="tk-dex" hidden>DEX Screener</a></div></div>
 <div class="tk-line"><span>Official token · Solana</span><span id="tk-market-status" role="status">Reading the market…</span><button id="tk-refresh" class="text">Refresh</button></div>
 <dl class="tk-stats">${stat("Price · USD", "tk-price") + stat("Market cap", "tk-cap") + stat("24h change", "tk-change") + stat("24h volume", "tk-vol")}</dl>
 <div class="tk-panel"><div class="tk-toolbar"><h2>Price <span id="tk-pair">CELLWORK / SOL</span></h2>${controls("tk-type", ["Area", "Candles"])}${controls("tk-period", ["1m", "5m", "15m", "1h", "4h", "1D"])}</div>
 <output class="tk-ohlc"></output>
 <div class="tk-chart"><canvas tabindex="0" role="img" aria-label="USD price chart"></canvas><div class="market-message">Reading trades…</div></div>
 <div class="tk-foot"><span><b>◆</b> Deployer burn · Bars show volume</span><span id="tk-bars-time"></span></div></div>
 <div class="tk-flow"><span id="tk-sol"></span><span id="tk-count"></span><span id="tk-liquidity"></span></div>
 <div class="tk-heading"><h2>Buybacks &amp; burns</h2><button class="text" id="tk-export" disabled>Export records</button></div>
 <p class="tk-muted" id="tk-ledger-status" role="status">Checking finalized Solana records…</p>
 <dl class="tk-stats tk-burn">${stat("Total supply", "tk-supply") + stat("Supply burned", "tk-delta") + stat("Matched buybacks", "tk-spent") + stat("Bought & burned", "tk-matched")}</dl>
 <div class="tk-bar"><i></i></div><div class="tk-foot"><span id="tk-percent"></span><span>Initial supply · 1,000,000,000</span></div>
 <p id="tk-difference"></p>
 <div class="tk-heading tk-list-head"><h3>Transaction proofs</h3><span id="tk-rounds"></span></div>
 <div id="tk-log"></div>
 <div id="tk-pages" hidden><button id="tk-prev">Previous</button><span></span><button id="tk-next">Next</button></div>
 <details id="tk-method"><summary>How to check these figures</summary>
 <p>The ${tx(launch, "launch transaction")} minted one billion tokens. Supply burned is the difference between that amount and the finalized mint supply. Sending tokens to an inaccessible address does not reduce mint supply.</p>
 <p>The tracker checks the ${address(deployer, "launch signer")} and its ${address(account, "CELLWORK token account")}. A matched round starts with an empty account, buys through Pump.fun or PumpSwap and burns the entire purchase in the next successful account transaction. Each row links both signatures when matched. The launch purchase, unrelated wallets and unpaired transfers are excluded from buyback totals.</p>
 <p>Buyback spending measures SOL or wrapped SOL paid into the pool. It excludes separate routing fees, tips, rent and network fees. This does not establish where the funds came from.</p>
 <p>Price and 24-hour trading figures come from ${link("https://dexscreener.com/solana/" + mint, "DEX Screener")}. Market cap is an estimate using USD price and the displayed on-chain supply. The chart uses ${link("https://www.geckoterminal.com/solana/tokens/" + mint, "GeckoTerminal")} USD candles, grouped in UTC. The latest candle can be incomplete. Empty intervals are not filled with invented trades. Chart markers indicate timing only.</p></details>
 <div class="tk-origin"><span>Deployer</span>${address(deployer, deployer)}<span>Token account</span>${address(account, account)}<span>Mint</span>${link("https://solscan.io/token/" + mint, mint)}</div>
 </article>`);
  const paint = marketChart($(".tk-panel")),
    cache = {},
    failed = new Set(),
    pending = new Set(),
    last = {};
  let ledger,
    quote,
    style = "Area",
    period = 60,
    page = 0;
  const source = () => (period < 3600 ? "bars" : "history");
  const interval = { quote: 15, ledger: 25, bars: 55, history: 150 };
  const now = () => Math.floor(Date.now() / 1000);
  function plot() {
    const k = source(),
      batch = cache[k];
    const rows =
      batch && (!quote || batch.pool === quote.pool) ? batch.bars : [];
    const bad =
      failed.has(k) || (batch && now() - batch.time > interval[k] * 3);
    paint(
      rows,
      period,
      style,
      ledger?.records || [],
      rows.length
        ? ""
        : pending.has(k)
          ? "Reading trades…"
          : "Chart unavailable. Refresh to retry.",
    );
    set(
      "#tk-bars-time",
      rows.length
        ? (bad ? "Last available · " : "") +
            "GeckoTerminal · " +
            stamp(batch.time)
        : "",
    );
  }
  function stats() {
    if (quote) {
      set(
        "#tk-market-status",
        (failed.has("quote") || now() - quote.time > 90
          ? "Last quote"
          : "Updated") +
          " · " +
          stamp(quote.time),
      );
      set("#tk-price", price(quote.price));
      set(
        "#tk-cap",
        ledger
          ? money((quote.price * Number(ledger.supply)) / 1e6)
          : "Checking supply",
      );
      set("#tk-vol", money(quote.volume));
      set(
        "#tk-change",
        Number.isFinite(quote.change)
          ? (quote.change > 0 ? "+" : "") + num(quote.change) + "%"
          : "Unavailable",
      );
      set("#tk-pair", "CELLWORK / SOL · " + quote.venue);
      set(
        "#tk-sol",
        quote.inSol
          ? Number(quote.inSol.toPrecision(5)).toFixed(11) + " SOL per token"
          : "",
      );
      set(
        "#tk-count",
        Number.isFinite(quote.buys) && Number.isFinite(quote.sells)
          ? fmt(quote.buys) + " buys · " + fmt(quote.sells) + " sells / 24h"
          : "",
      );
      set(
        "#tk-liquidity",
        quote.liquidity ? "Pool liquidity " + money(quote.liquidity) : "",
      );
      $("#tk-dex").href = "https://dexscreener.com/solana/" + quote.pool;
      $("#tk-dex").hidden = false;
    } else if (failed.has("quote")) {
      set("#tk-market-status", "Price feed unavailable · Retrying");
      for (const id of ["price", "cap", "vol", "change"])
        set("#tk-" + id, "Unavailable");
    }
  }
  function records() {
    if (!ledger) return;
    const { records, supply, slot, checked } = ledger,
      t = totals(records),
      delta = original - BigInt(supply);
    const old =
      failed.has("ledger") ||
      !ledger.supplyOk ||
      !checked ||
      now() - checked > 120;
    set(
      "#tk-ledger-status",
      (old
        ? "Last available snapshot"
        : ledger.partial
          ? "Indexing new receipts"
          : "Finalized") +
        " · Solana slot " +
        fmt(slot) +
        (checked ? " · Records checked " + date(checked) + " UTC" : ""),
    );
    set("#tk-supply", raw(supply));
    set("#tk-delta", raw(delta));
    set("#tk-spent", raw(t.spent, 9) + " SOL");
    set("#tk-matched", raw(t.matched));
    const percent = (Number(delta) / Number(original)) * 100;
    $(".tk-bar i").style.width = percent + "%";
    set("#tk-percent", percent.toFixed(6) + "% burned");
    set(
      "#tk-difference",
      "Deployer burns: " +
        raw(t.burns) +
        " CELLWORK. " +
        (delta > t.burns
          ? raw(delta - t.burns) +
            " CELLWORK of the supply reduction is outside these records."
          : "These records account for the full reduction in supply."),
    );
    set("#tk-rounds", t.rounds + " matched · " + records.length + " burns");
    const pages = Math.ceil(records.length / 8);
    page = Math.max(0, Math.min(page, pages - 1));
    $("#tk-log").innerHTML =
      records
        .slice(page * 8, page * 8 + 8)
        .map(
          (e, i) =>
            `<div class="tk-proof"><div><strong>${e.buy ? "Buyback &amp; burn" : "Burn only"} · #${String(records.length - page * 8 - i).padStart(3, "0")}</strong><time>${date(e.time)} UTC</time></div><div><strong>${raw(e.amount)} CELLWORK</strong><span>${e.buy ? raw(e.buy.paid, 9) + " SOL paid to pool" : "No matched purchase"}</span></div><div>${e.buy ? tx(e.buy.sig, "Buy receipt") : ""}${tx(e.sig, "Burn receipt")}</div></div>`,
        )
        .join("") || "<p>No finalized burns indexed.</p>";
    $("#tk-pages").hidden = pages <= 1;
    $("#tk-prev").disabled = page === 0;
    $("#tk-next").disabled = page + 1 >= pages;
    set("#tk-pages span", page + 1 + " / " + pages);
    $("#tk-export").disabled = false;
  }
  async function update(key, force = false) {
    if (
      pending.has(key) ||
      (!force && now() - (last[key] || 0) < interval[key])
    )
      return;
    pending.add(key);
    try {
      const data = await fetchView(key);
      if (key === "quote") {
        if (!poolAddress(data.pool) || !(data.price > 0)) throw Error("Quote");
        if (quote && quote.pool !== data.pool) {
          delete cache.bars;
          delete cache.history;
          last.bars = last.history = 0;
        }
        quote = data;
      } else if (key === "ledger") {
        const t = totals(data.records);
        if (
          !/^\d+$/.test(data.supply) ||
          original - BigInt(data.supply) < t.burns ||
          (ledger &&
            (data.slot < ledger.slot ||
              data.records.length < ledger.records.length))
        )
          throw Error("Stale data");
        ledger = data;
      } else {
        if (!data.bars?.length || !poolAddress(data.pool)) throw Error("Bars");
        cache[key] = data;
      }
      failed.delete(key);
    } catch {
      failed.add(key);
    } finally {
      last[key] = now();
      pending.delete(key);
      if (key === "ledger") records();
      stats();
      plot();
    }
  }
  function refresh(force = false) {
    return Promise.all([
      update("quote", force),
      update("ledger", force),
      update(source(), force),
    ]);
  }
  for (const id of ["tk-period", "tk-type"]) {
    const buttons = [...$("#" + id).querySelectorAll("button")];
    buttons.forEach(
      (button, i) =>
        (button.onclick = () => {
          buttons.forEach((b) =>
            b.setAttribute("aria-pressed", String(b === button)),
          );
          if (id === "tk-type") style = button.textContent;
          else {
            period = [60, 300, 900, 3600, 14400, 86400][i];
            update(source());
          }
          plot();
        }),
    );
  }
  $("#tk-export").onclick = () =>
    save("cellwork-proofs-" + ledger.slot, {
      mint,
      deployer,
      account,
      initialRaw: String(original),
      decimals: 6,
      paidUnit: "lamports",
      launch,
      ...ledger,
    });
  $("#tk-copy").onclick = () => copy(mint, "Contract address copied");
  $("#tk-next").onclick = () => {
    page++;
    records();
  };
  $("#tk-prev").onclick = () => {
    page--;
    records();
  };
  $("#tk-refresh").onclick = async (e) => {
    const b = e.currentTarget;
    b.disabled = true;
    b.textContent = "Refreshing…";
    await refresh(true);
    b.disabled = false;
    b.textContent = "Refresh";
  };
  get("/token-records.json")
    .then((data) => {
      if (!ledger && data.mint === mint) {
        ledger = data;
        records();
        stats();
        plot();
      }
    })
    .catch(() => {
      if (!ledger) set("#tk-ledger-status", "Records unavailable. Retrying…");
    });
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) refresh();
  });
  window.addEventListener("online", () => refresh(true));
  setInterval(() => {
    if (!document.hidden) refresh();
  }, 5000);
  refresh();
}
