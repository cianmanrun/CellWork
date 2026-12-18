import {
  $,
  modelText,
  generationLabel,
  visualModel,
  fmt,
  dt,
  esc,
  get,
  load,
  link,
  main,
  render,
  q,
  isStatic,
  networkLabel,
} from "./ui.js";
import { elapsed } from "./clock.js";
import { outcome, shortAddress } from "./attribution.js";
import { explorer } from "./records.js";
import { validate, W, H } from "./engine.js";

const PAGE = 12;
const reduce = matchMedia("(prefers-reduced-motion: reduce)");
const clip = (n, max) => Math.max(0, Math.min(n, max));
const label = (n) => "#" + String(n).padStart(3, "0");
const block = (g, e) => {
  const time = dt(g.started + elapsed(g.config, e.step)),
    who = e.actor && e.actor===g.config?.researchActor ? "CellWork research" : e.actor ? shortAddress(e.actor) : "Guest";
  const el = document.createElement("article");
  el.dataset.seq = e.seq;
  el.innerHTML = `<div class="cutline"><strong>${label(e.seq)}</strong><span title="${esc(e.actor || "Anonymous participant")}">${esc(who)}</span><time title="${time}">${time.slice(11, 19)} UTC</time></div>
 <div class="wall-scope"><canvas width="480" height="300" role="img" aria-label="Enlarged cut ${e.seq} at x ${e.x}, y ${e.y}"></canvas>
 <span class="phase">Reconstructing…</span><span class="frame"></span></div>
 <div class="cutline result"><strong>−${fmt(e.removed)} cells</strong><span class="outcome">Checking…</span></div>
 <div class="wall-transport"><button class="play" disabled>Play</button><input type="range" disabled min="0" max="1" value="0" aria-label="Scrub cut ${e.seq}"></div>
 <div class="cutline details"><span title="x ${e.x}, y ${e.y}">${e.size} × ${e.size} px</span>
 ${link("/generations/" + g.id + "/replay?step=" + e.step + "&event=" + e.seq, "Full replay")}${link("/verify?id=" + g.id + "&event=" + e.seq, "Verify")}${explorer(e, g.network)}</div>`;
  return el;
};
function player(el, e, hold) {
  const canvas = el.querySelector("canvas"),
    range = el.querySelector("input"),
    btn = el.querySelector(".play");
  const crop = {
    x: clip(e.x + e.size / 2 - 24, W - 48),
    y: clip(e.y + e.size / 2 - 15, H - 30),
    width: 48,
    height: 30,
  };
  let frames = [],
    index = 0,
    timer = 0,
    seen = false,
    ready = false;
  function paint(n) {
    index = n;
    const f = frames[n];
    render(canvas, f.s, e, null, -1, null, crop);
    range.value = n;
    el.querySelector(".phase").textContent =
      n === 0
        ? "Before"
        : n === 1
          ? "Erased"
          : f.filled + " / " + e.removed + " filled";
    el.querySelector(".frame").textContent = "Step " + fmt(f.step);
    btn.textContent = timer
      ? "Pause"
      : index === frames.length - 1
        ? "Replay"
        : "Play";
  }
  function stop() {
    clearTimeout(timer);
    timer = 0;
  }
  function play(n) {
    stop();
    if (n < frames.length - 1)
      timer = setTimeout(() => play(n + 1), n < 2 ? 760 : 310);
    paint(n);
  }
  function start() {
    if (ready && !seen && el.isConnected) {
      seen = true;
      if (!reduce.matches) play(0);
      else paint(1);
    }
  }
  const observer = new IntersectionObserver(([entry]) => {
    if (entry.isIntersecting && ready) {
      start();
      observer.disconnect();
    }
  });
  btn.onclick = () => {
    hold();
    if (timer) {
      stop();
      paint(index);
    } else play(index === frames.length - 1 ? 0 : index);
  };
  range.oninput = () => {
    if (!ready) return;
    hold();
    stop();
    paint(+range.value);
  };
  return {
    update(result, g) {
      if (result.error) {
        el.querySelector(".phase").textContent = "Replay unavailable";
        el.querySelector(".outcome").textContent = "Check full record";
        return;
      }
      const first = !ready;
      frames = result.frames;
      range.max = frames.length - 1;
      btn.disabled = range.disabled = false;
      const end = result.end;
      const unfinished = end === null && e.removed && g.step > e.step + 32;
      el.querySelector(".outcome").textContent = unfinished
        ? "Open at +32"
        : outcome(e, { end }, g);
      if (first) {
        ready = true;
        paint(0);
        observer.observe(el);
      } else if (!timer) paint(Math.min(index, frames.length - 1));
    },
    dispose() {
      observer.disconnect();
      stop();
    },
  };
}
export async function live() {
  main(`<section id="wall"><div class="wall-head"><div><h1>Cut replays</h1>
 <p>Replay each cut in slow motion and see which cells grew back.</p></div>
 <div class="wall-controls"><select aria-label="Generation" id="generation"></select><button id="follow">Pause updates</button></div></div>
 <div class="wall-bar"><span id="wall-status" role="status">Reading the journal…</span><span id="wall-page"></span></div>
 <button id="pending" hidden></button><div id="wall-grid"></div>
 <div class="wall-bottom"><span id="wall-total"></span><div id="wall-pages" hidden><button id="wall-prev">Previous</button><button id="wall-next">Next</button></div></div>
 <div class="wall-note"><h2>How to read a replay</h2><p>The dashed square marks the eraser. Each replay slows down the exact model steps around a cut. Drag the timeline to compare the cells just before and after impact.</p>
 <p>A wound counts as healed when at least 90% of the erased sites are alive for three consecutive steps. Another cut across the wound interrupts that measurement. Each replay shows up to 32 steps after impact. Full replay opens the entire colony. Verify reruns the journal from one cell.</p>
 <p>${link("/", "Return to the experiment")} · ${link("/methods", "How it works")}</p></div></section>`);
  const status = $("#wall-status"),
    grid = $("#wall-grid"),
    select = $("#generation"),
    pending = $("#pending"),
    follow = $("#follow");
  if (isStatic) {
    status.textContent = "No public journal connected.";
    select.disabled = follow.disabled = true;
    return;
  }
  let runs = [],
    g,
    model,
    worker,
    revision = 0,
    busy = false,
    paused = false,
    page = 1,
    anchor = 0,
    manual = Number(q.get("run")) || 0;
  let lastStep = -1,
    archive = null,
    refresh = false;
  const cards = new Map();
  const seeds = new Map();
  const waiting = new Set();
  const firstPage = () => {
    page = 1;
    paused = false;
    anchor = g?.events.length || 0;
  };
  const hold = () => {
    paused = true;
    labels();
  };
  function labels() {
    if (!g) return;
    const total = g.events.length,
      pages = Math.max(1, Math.ceil(anchor / PAGE)),
      n = total - anchor;
    const newer = runs[0]?.id !== g.id && !manual;
    pending.hidden = !n && !newer;
    pending.textContent = newer
      ? "New generation · View latest"
      : n + " new cut" + (n === 1 ? "" : "s") + " · Show latest";
    follow.textContent = page > 1 || paused ? "Show latest" : "Pause updates";
    const network = networkLabel(g.network);
    status.textContent = [
      g.stop !== null
        ? "Archived"
        : !g.synced
          ? "Syncing"
          : paused || page > 1
            ? "Updates paused"
            : "Checking for new cuts",
      network,
      ...(total ? ["Slow replay"] : []),
    ].join(" · ");
    $("#wall-page").hidden = pages === 1;
    $(".wall-bottom").hidden = total === 0;
    $("#wall-page").textContent = "Page " + page + " / " + pages;
    $("#wall-total").textContent =
      fmt(total) + " cut" + (total === 1 ? "" : "s") + " in " + generationLabel(g);
    $("#wall-pages").hidden = pages === 1;
    $("#wall-prev").disabled = page === 1;
    $("#wall-next").disabled = page >= pages;
  }
  function clear() {
    revision++;
    worker?.terminate();
    for (const entry of cards.values()) entry.player.dispose();
    cards.clear();
    seeds.clear();
    waiting.clear();
    grid.replaceChildren();
  }
  async function show() {
    labels();
    const top = anchor - (page - 1) * PAGE;
    const rows = g.events.slice(Math.max(0, top - PAGE), top).reverse();
    for (const [seq, c] of cards) {
      if (rows.some((e) => e.seq === seq)) continue;
      c.player.dispose();
      c.el.remove();
      cards.delete(seq);
      waiting.delete(seq);
      seeds.delete(seq);
    }
    if (!rows.length) {
      const older = runs.find((run) => run.id < g.id && run.count > 0);
      grid.innerHTML = `<p class="wall-empty">No cuts recorded in this generation. ${g.stop === null && g.config?.sponsor ? "Choose a spot on the colony and sign one cut. CellWork pays the network fee. You pay 0 SOL. " : ""}${link("/", "Visit the colony")}${older ? " · " + link("/live?run=" + older.id, "Replay " + generationLabel(older)) : ""}</p>`;
      return;
    }
    grid.querySelector(".wall-empty")?.remove();
    const todo = [];
    rows.forEach((e, i) => {
      if (!cards.has(e.seq)) {
        const el = block(g, e);
        cards.set(e.seq, { el, player: player(el, e, hold), loaded: false });
        grid.insertBefore(el, grid.children[i] || null);
      }
      if (!cards.get(e.seq).loaded || waiting.has(e.seq)) todo.push(e.seq);
    });
    if (!todo.length) return;
    const token = ++revision;
    worker?.terminate();
    const gen = g;
    if (todo.some((seq) => !seeds.has(seq))) {
      if (
        gen.id === 2 &&
        gen.network === "community" &&
        todo.some((n) => n <= 11) &&
        !archive
      ) {
        archive = await get("/wall-2.json").catch(() => null);
      }
      if (token !== revision) return;
      if (archive?.sha === gen.sha && archive.started === gen.started) {
        for (const seq of todo)
          if (archive.seeds[seq]) seeds.set(seq, archive.seeds[seq]);
      }
      if (todo.some((n) => !seeds.has(n))) {
        const batch = await get("/api/wall/" + gen.id + "?from=" + top).catch(
          () => ({}),
        );
        if (token !== revision) return;
        for (const seq of todo) if (batch[seq]) seeds.set(seq, batch[seq]);
      }
    }
    worker = new Worker(new URL("./wall-worker.js", import.meta.url), {
      type: "module",
    });
    worker.onmessage = ({ data }) => {
      if (token !== revision) return;
      const c = cards.get(data.seq);
      if (!c) return;
      c.player.update(data, gen);
      c.loaded = true;
      if (data.ongoing) waiting.add(data.seq);
      else waiting.delete(data.seq);
    };
    worker.onerror = () => {
      status.textContent = "Reconstruction failed. Open Full replay or Verify.";
    };
    worker.postMessage({
      model,
      g: gen,
      seqs: todo,
      seeds: Object.fromEntries(seeds),
    });
  }
  async function poll() {
    if (busy) {
      refresh = true;
      return;
    }
    busy = true;
    try {
      runs = (await get("/api/runs")).filter((run) => visualModel(run.model));
      if (!runs.length) {
        status.textContent = "No public generations yet.";
        select.disabled = follow.disabled = true;
        return;
      }
      select.disabled = follow.disabled = false;
      const id = manual || ((paused || page > 1) && g ? g.id : runs[0].id);
      const info = runs.find((r) => r.id === id);
      if (!info) {
        manual = 0;
        firstPage();
        refresh = true;
        return;
      }
      const opts = runs
        .map(
          (r) =>
            `<option value="${Number(r.id)}">${generationLabel(r)} · ${esc(modelText(r.model))}</option>`,
        )
        .join("");
      if (select.innerHTML !== opts) select.innerHTML = opts;
      select.value = id;
      const changed = g?.id !== id;
      if (
        changed ||
        info.count !== g.count ||
        info.stop !== g.stop ||
        waiting.size ||
        info.synced !== g.synced
      ) {
        const from = changed ? 0 : g.events.length;
        const data = await get("/api/runs/" + id + "?from=" + from);
        delete data.before;
        if (!changed) data.events = g.events.concat(data.events);
        if (
          data.count !== data.events.length ||
          data.id !== id ||
          (!changed && data.step < lastStep)
        )
          throw Error("journal");
        validate(data.events, data.step);
        if (changed) {
          if (!visualModel(data.model)) throw Error("archived");
          model = await load(data.model, data.sha);
          clear();
          paused = false;
          anchor = data.count;
          page =
            clip(
              (Math.trunc(Number(q.get("page"))) || 1) - 1,
              Math.max(0, Math.ceil(anchor / PAGE) - 1),
            ) + 1;
          q.delete("page");
        }
        lastStep = data.step;
        g = data;
        if (!paused && page === 1) anchor = g.count;
        await show();
      } else labels();
    } catch {
      status.textContent = "Disconnected · Retrying automatically";
    } finally {
      busy = false;
      if (refresh) {
        refresh = false;
        poll();
      }
    }
  }
  function latest() {
    if (!g) return;
    if (!manual && runs[0]?.id !== g?.id) {
      firstPage();
      poll();
      return;
    }
    firstPage();
    show();
    window.scrollTo(0, 0);
  }
  select.onchange = () => {
    manual = +select.value === runs[0]?.id ? 0 : +select.value;
    firstPage();
    poll();
  };
  follow.onclick = () => {
    if (!g) return;
    if (page > 1 || paused) latest();
    else hold();
  };
  pending.onclick = latest;
  for (const [id, d] of [
    ["wall-prev", -1],
    ["wall-next", 1],
  ])
    $("#" + id).onclick = () => {
      page += d;
      paused = true;
      show();
      window.scrollTo(0, 0);
    };
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) poll();
  });
  window.addEventListener("online", poll);
  setInterval(() => {
    if (!document.hidden) poll();
  }, 3500);
  await poll();
}
