import {
  $,
  modelText,
  generationLabel,
  visualModel,
  all,
  networkLabel,
  hosted,
  fmt,
  dt,
  site,
  link,
  esc,
  copy,
  manifest,
  grid,
  get,
  main,
  load,
  compute,
  checked,
  render,
  title,
} from "./ui.js";
import { elapsed } from "./clock.js";
import { shortAddress, outcome, ranks } from "./attribution.js";

export const logPanel = () => `<section id="cuts" class="cutbook">
  <div class="book-head"><h2>Erase history</h2><div class="book-controls">${link("/live", "Watch replays")}
  <label>View <select id="cut-order"><option value="latest">Latest cuts</option><option value="damage">Most damage</option><option value="slow">Longest repairs</option><option value="mine">My cuts</option><option value="rank">Leaderboard</option></select></label>
  <input type="search" id="cut-search" aria-label="Search by cut number or address" placeholder="Cut # or wallet" maxlength="90"></div></div>
  <div id="cut-info"></div><div id="events" class="cut-table"></div>
  <div class="book-foot"><span id="cut-count"></span><div id="cut-pages"><button id="cut-prev">Previous</button><button id="cut-next">Next</button></div></div>
</section>`;
const mine = new Set();
try {
  for (const id of JSON.parse(localStorage.getItem("cellwork-my-cuts") || "[]"))
    mine.add(id);
} catch {}
export function remember(id) {
  if (mine.has(id)) return;
  mine.add(id);
  try {
    localStorage.setItem(
      "cellwork-my-cuts",
      JSON.stringify([...mine].slice(-500)),
    );
  } catch {}
}
export function explorer(e, network, caption = "Transaction") {
  if (!e.tx) return "";
  const cluster =
    network === "mainnet-beta" ? "" : "?cluster=" + encodeURIComponent(network);
  return link(
    "https://explorer.solana.com/tx/" + encodeURIComponent(e.tx) + cluster,
    caption,
  );
}
export function mountRecords(url, runs = []) {
  const older = new Map();
  let remaining = runs
    .slice(1)
    .filter(
      (row) =>
        row.network === "mainnet-beta" && row.stop !== null && row.count > 0,
    );
  let loading = false;
  const replay = (e) =>
    e.run
      ? "/generations/" +
        e.run.id +
        "/replay?step=" +
        e.step +
        "&event=" +
        e.seq
      : url(e, e.step);
  async function history() {
    if (loading || !remaining.length) return;
    loading = true;
    try {
      while (remaining.length) {
        const info = remaining[0];
        const gen = await get("/api/runs/" + info.id + "?resume=1");
        if (
          gen.id !== info.id ||
          gen.stop !== info.stop ||
          gen.count !== info.count ||
          gen.sha !== info.sha ||
          gen.network !== "mainnet-beta"
        )
          throw Error("journal changed");
        const state = await checked(
          gen,
          await load(info.model, info.sha),
          true,
        );
        const hits = new Map(state.hits.map((h) => [h.seq, h]));
        delete gen.snapshot;
        delete gen.before;
        older.set(
          gen.id,
          gen.events.map((e) => ({ ...e, run: gen, hit: hits.get(e.seq) })),
        );
        remaining.shift();
        draw();
        if (remaining.length)
          await new Promise((resolve) => setTimeout(resolve, 300));
      }
    } catch {
      setTimeout(history, 12000);
    } finally {
      loading = false;
      draw();
    }
  }
  let page = 0,
    stamp = "",
    g,
    r,
    contributions = new Map();
  const size = 8,
    box = $("#events"),
    order = $("#cut-order"),
    search = $("#cut-search");
  let models = [];
  const update = (data, state) => {
    g = data;
    r = state;
    const key = [g.id, g.count, g.stop, r.recovered, r.hits.at(-1)?.end].join(
      "/",
    );
    if (key !== stamp) {
      stamp = key;
      credits();
      draw();
      history();
    }
  };
  function credits() {
    if (!g || !g.digest) return;
    for (const item of models.filter(
      (item) => item.sourceDigest === g.digest,
    )) {
      for (const input of item.inputs || [])
        contributions.set(input.seq, modelText(item.id));
    }
  }
  manifest()
    .then((m) => {
      models = m.models;
      credits();
      if (contributions.size) draw();
    })
    .catch(() => {});
  function draw() {
    if (!g) return;
    const hits = new Map(r.hits.map((h) => [h.seq, h])),
      q = search.value.trim().toLowerCase().replace(/^#/, ""),
      mode = order.value;
    const ranked = mode === "rank";
    const records = ["sandbox", "community"].includes(g.network)
      ? g.events.map(({ actor, tx, ...e }) => e)
      : ranked
        ? g.events
        : g.events.concat(...older.values());
    const score = ranked ? ranks(records, hits, g) : [];
    let rows = ranked
      ? score.filter((a) => a.address.toLowerCase().includes(q))
      : records.filter(
          (e) =>
            !q ||
            String(e.seq) === q ||
            e.actor?.toLowerCase().includes(q) ||
            e.tx?.toLowerCase().includes(q),
        );
    const hitFor = (e) => (e.run ? e.hit : hits.get(e.seq));
    const duration = (e) => Math.max(0, (hitFor(e)?.end ?? 0) - e.step);
    if (!ranked) {
      if (mode === "mine")
        rows = rows.filter((e) => mine.has(e.id) || mine.has(e.tx));
      if (mode === "slow") rows = rows.filter((e) => duration(e) > 0);
      rows.sort(
        (a, b) =>
          (mode === "slow"
            ? duration(b) - duration(a)
            : mode === "damage"
              ? b.removed - a.removed
              : 0) ||
          (b.run?.id ?? g.id) - (a.run?.id ?? g.id) ||
          b.seq - a.seq,
      );
    }
    const count = rows.length;
    page = Math.max(0, Math.min(page, Math.ceil(count / size) - 1));
    const lo = page * size,
      part = rows.slice(lo, lo + size);
    const labels = ranked
      ? [
          "Rank",
          "Wallet",
          "Cuts",
          "Cells erased",
          "Largest cut",
          "Longest repair",
        ]
      : [
          "Cut",
          g.network === "mainnet-beta" ? "Solana slot" : "Time · UTC",
          "Participant",
          "Region · px",
          "Erased",
          "Outcome",
          "Record",
        ];
    const header =
      '<div class="cut-head">' +
      labels.map((s) => "<span>" + s + "</span>").join("") +
      "</div>";
    const notes = ranked
      ? generationLabel(g) +
        " participant wallets only. CellWork research cuts are excluded."
      : mode === "mine"
        ? "Cuts submitted on this device. Clearing browser storage clears this filter."
        : runs.length > 1
          ? "All generations · Solana mainnet"
          : generationLabel(g) +
            " · " +
            modelText(g.model) +
            " · " +
            networkLabel(g.network);
    const research = records.filter(
      (e) => e.actor && e.actor === (e.run || g).config?.researchActor,
    ).length;
    $("#cut-info").textContent =
      notes +
      (remaining.length && !ranked
        ? loading
          ? " · Loading earlier cuts…"
          : " · Earlier cuts unavailable, retrying"
        : "") +
      (research && !ranked && mode !== "mine"
        ? " · " +
          (records.length - research) +
          " public cuts · " +
          research +
          " CellWork research"
        : "");
    box.classList.toggle("ranking", ranked);
    if (!count)
      box.innerHTML =
        '<p class="empty-book">' +
        (q
          ? "No matching records."
          : ranked
            ? "No wallet-attributed cuts in this generation."
            : mode === "mine"
              ? "No cuts saved on this device."
              : mode === "slow"
                ? "No completed repairs yet."
                : "Every recorded cut will appear here.") +
        "</p>";
    else if (ranked)
      box.innerHTML =
        header +
        part
          .map(
            (a) =>
              `<div class="entry"><span>#${score.indexOf(a) + 1}</span><button class="text" data-address="${esc(a.address)}" title="${esc(a.address)}">${esc(shortAddress(a.address))}</button><span>${fmt(a.cuts)} cuts</span><strong>${fmt(a.total)} cells</strong><span>Peak ${fmt(a.peak)}</span><span>${a.final ? "Final blow" : a.longest ? a.longest + " steps" : "No repair"}</span></div>`,
          )
          .join("");
    else
      box.innerHTML =
        header +
        part
          .map((e) => {
            const run = e.run || g,
              h = hitFor(e),
              done = outcome(e, h, run);
            const time = dt(run.started + elapsed(run.config, e.step));
            const subject = e.actor
              ? `<button class="text" data-address="${esc(e.actor)}" title="${esc(e.actor)}">${e.actor === run.config?.researchActor ? "CellWork research" : esc(shortAddress(e.actor))}</button>`
              : "Guest";
            const credit = e.run ? null : contributions.get(e.seq);
            return `<div class="entry"><span class="cut-no">${run.network === "mainnet-beta" ? "<small class=run-tag>Gen " + (run.id - 3) + "</small>" : ""}#${String(e.seq).padStart(3, "0")}<small>Step ${fmt(e.step)}</small></span>
 ${run.network === "mainnet-beta" ? '<span class="slot-no">' + fmt(e.slot) + "</span>" : `<time title="${time}">${g.network === "community" ? "" : "≈"}${time.slice(11, 19)}<small>${time.slice(0, 10)}</small></time>`}
 <span class="subject">${subject}${mine.has(e.id) || mine.has(e.tx) ? "<small>This device</small>" : ""}${credit ? "<small>Trained " + esc(credit) + "</small>" : ""}</span>
 <span class="area">${e.size} × ${e.size}<small>x ${e.x} · y ${e.y}</small></span>
 <strong class="loss">${e.removed ? "−" : ""}${fmt(e.removed)}<small>cells</small></strong>
 <span class="effect">${done}${run.reason === "extinct" && run.count === e.seq && e.step < run.stop ? "<small>Last cut · " + fmt(run.stop - e.step) + " steps before death</small>" : ""}</span>
 <span class="row-links">${link(replay(e), "Replay") + link("/verify?id=" + run.id + "&event=" + e.seq, "Verify")}${explorer(e, g.network)}<button type="button" data-run="${run.id}" data-share="${e.seq}" class="text">Share</button></span></div>`;
          })
          .join("");
    $("#cut-count").textContent =
      (count ? fmt(lo + 1) + "–" + fmt(lo + part.length) + " of " : "") +
      fmt(count) +
      (ranked ? " wallet" : " cut") +
      (count === 1 ? "" : "s");
    $("#cut-pages").hidden = count <= size;
    $("#cut-prev").disabled = page === 0;
    $("#cut-next").disabled = lo + size >= count;
  }
  order.onchange = search.oninput = () => {
    page = 0;
    draw();
  };
  $("#cut-prev").onclick = () => {
    page--;
    draw();
  };
  $("#cut-next").onclick = () => {
    page++;
    draw();
  };
  box.onclick = (e) => {
    const a = e.target.closest("button");
    if (!a) return;
    if (a.dataset.address) {
      search.value = a.dataset.address;
      order.value = "latest";
      page = 0;
      draw();
      return;
    }
    const stream =
      Number(a.dataset.run) === g.id
        ? g.events
        : older.get(Number(a.dataset.run));
    const event = stream?.[Number(a.dataset.share) - 1];
    if (event)
      copy(
        new URL(site(replay(event)), location.origin).href,
        "Replay link copied",
      );
  };
  return update;
}
const names = {
  cw1: "Seed propagation",
  cw2: "Wound training",
  cw3: "Excitable tissue",
  cw5: "Uneven repair",
};
const blurbs = {
  cw1: "One cell passes energy to its neighbors. This is the baseline for every later comparison.",
  cw2: "Training adds two damaged states from Lab 1 to test how cells repair a wound.",
  cw3: "Energy, excitation and rest interact. A gap can close even when the colony has lost its energy source.",
  cw5: "After a cut, surviving cells send energy into the gap. CW1 uses two neural networks to decide how energy spreads and where cells grow back.",
};
// Use the same verified state and event order as the experiment. Never
// substitute the fixed laboratory reference when a live read fails.
function followModel(card, model, run, sha) {
  const canvas = card.querySelector("canvas");
  const caption = card.querySelector("figcaption");
  const label = card.querySelector(".label");
  let last = null,
    busy = false,
    timer;
  const update = async () => {
    if (busy || document.hidden || !card.isConnected) return;
    busy = true;
    try {
      const suffix = last ? "?from=" + last.events.length : "?resume=1";
      const g = await get("/api/runs/" + run.id + suffix);
      if (
        g.id !== run.id ||
        g.model !== model.version ||
        g.sha !== sha ||
        g.network !== run.network ||
        (last && g.step < last.step)
      )
        throw Error("run");
      if (last) g.events = last.events.concat(g.events);
      let state;
      try {
        state = await checked(g, model, true);
      } catch (error) {
        if (error.message === "checkpoint needed") last = null;
        throw error;
      }
      last = g;
      render(canvas, state.s);
      const status = g.stop !== null ? "Ended" : g.synced ? "Live" : "Syncing";
      caption.textContent =
        status +
        " · Step " +
        fmt(state.step) +
        " · " +
        fmt(state.live) +
        " living cells";
      if (g.stop !== null) {
        clearInterval(timer);
        document.removeEventListener("visibilitychange", update);
        label.textContent = modelText(model.version) + " · Run ended";
      }
    } catch {
      caption.textContent = last
        ? "Sync paused · Step " +
          fmt(last.step) +
          " · " +
          fmt(last.live) +
          " living cells"
        : "Live data unavailable. Retrying…";
    } finally {
      busy = false;
    }
  };
  timer = setInterval(update, 1100);
  document.addEventListener("visibilitychange", update);
  update();
}

export async function library() {
  const [m, refs, runs] = await Promise.all([
    manifest(),
    get("/inscriptions.json"),
    get("/api/runs").catch(() => null),
  ]);
  const allModels = m.models.filter(
    (x) => visualModel(x.id) && /^cw[1-9][0-9]*$/.test(x.id),
  );
  const current = runs?.find((g) => g.stop === null);
  const active = current?.model;
  const registered = (item) =>
    /^[a-f0-9]{64}i[0-9]+$/.test(refs[item.id]?.id || "") &&
    /^[a-f0-9]{64}$/.test(refs[item.id]?.sha || "");
  const list = hosted ? allModels.filter(registered) : allModels;
  main(
    title(
      "Models",
      "CW1 is the first model inscribed on Bitcoin. The live view follows the same colony as the experiment page. Compare cell counts at the same step.",
    ) +
      `<div class="library-tools"><span>Bitcoin releases</span><span>${list.filter(registered).length} Bitcoin inscription${list.filter(registered).length === 1 ? "" : "s"}</span><label>Show <select id="models-filter"><option value="all">All models</option><option value="btc">Inscribed</option><option value="open">Not inscribed</option></select></label></div>
 <div id="catalogue"></div><p hidden id="models-empty">No matching models. ${link("/verify", "Check a run")}</p>`,
  );
  const catalogue = $("#catalogue");
  for (const item of [...list].sort(
    (a, b) =>
      Number(b.id === active) - Number(a.id === active) ||
      b.id.slice(2) - a.id.slice(2),
  )) {
    const id = item.id,
      ref = refs[id],
      registeredHere = registered(item),
      generations = runs?.filter((g) => g.model === id);
    const card = document.createElement("article");
    card.className = "model-row";
    card.dataset.inscribed = registeredHere ? "btc" : "open";
    catalogue.append(card);
    try {
      const model = await load(id, item.sha),
        state = await compute(model, [], 100);
      const parent = allModels.find((entry) => entry.sha === model.parent)?.id;

      const live = id === active && current?.network === "mainnet-beta";
      const reference =
        "Uncut reference · Step 100 · " + fmt(state.live) + " living cells";
      card.innerHTML = `<figure>${grid("specimen-" + id)}<figcaption>${live ? "Checking the live colony…" : reference}</figcaption></figure>
 <div><div class="label">${modelText(id)}${registeredHere ? " · Bitcoin model" : " · Research model"}</div><h2>${esc(names[id] || "Trained successor")}</h2>
 <p>${esc(blurbs[id] || "A new rule trained on the surviving boundaries of recorded wounds.")}</p>
 <div class="model-meta"><span>${parent ? "Trained from " + modelText(parent) : "Root model"}</span><span>${fmt(item.bytes)} B weights</span>${live ? link("/", "View live experiment") : ""}</div>
 <div class="model-meta"><span>Bitcoin</span>${registeredHere ? link("https://ordinals.com/inscription/" + ref.id, esc(ref.id.slice(0, 10) + "…" + ref.id.slice(-7))) : "Not inscribed"}</div>
 <details><summary>Weights &amp; provenance</summary>
 ${live ? "<p>" + reference + ". This reproducible sample starts with one cell and has no erasures.</p>" : ""}
 <p>Experiment history · ${generations ? generations.map((g) => link("/generations/" + g.id, generationLabel(g))).join(" · ") || "No shared runs" : "Run index unavailable"}. A generation is one lifetime. Several generations can use the same model.</p><code>Source ID · ${esc(id)}</code><code>Model SHA-256 · ${esc(item.sha)}</code>
 ${id === "cw5" ? "<p>CW1 is the first Bitcoin release. The inscription and downloaded files retain the original research ID, cw5.</p>" : ""}
 ${registeredHere ? "<code>Inscription ID · " + esc(ref.id) + "</code><code>Payload SHA-256 · " + esc(ref.sha) + "</code>" : ""}
 ${item.sourceDigest ? "<code>Parent record · " + esc(item.sourceDigest) + "</code>" : ""}
 ${(item.inputs || []).map((row) => "<code>Training cut #" + Number(row.seq) + " · Step " + Number(row.step) + " · " + esc(row.state) + "</code>").join("")}
 ${link("/models.json", "Training manifest")} · ${link("/" + id + ".json", "Weights JSON")}</details>
 <div class="model-links">${model.trainingLog ? link("/training", "Training log") : ""}${link("/generations?left=" + (parent || "cw2") + "&right=" + id + "#compare-models", "Compare")}${link("/verify?model=" + id, registeredHere ? "Verify Bitcoin inscription" : "Verify weights")}</div></div>`;
      if (live) followModel(card, model, current, item.sha);
      else render($("#specimen-" + id), state.s);
    } catch {
      card.textContent = modelText(id) + " · Failed to verify model weights.";
    }
  }
  const filter = $("#models-filter");
  if (hosted) filter.closest("label").remove();
  filter.onchange = () => {
    const cards = all(".model-row");
    cards.forEach(
      (c) =>
        (c.hidden =
          filter.value !== "all" && filter.value !== c.dataset.inscribed),
    );
    $("#models-empty").hidden = cards.some((c) => !c.hidden);
  };
  filter.value = hosted
    ? "btc"
    : ["btc", "open"].includes(
          new URLSearchParams(location.search).get("filter"),
        )
      ? new URLSearchParams(location.search).get("filter")
      : "all";
  filter.onchange();
}
