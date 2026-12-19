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
  site,
  main,
  render,
  q,
  isStatic,
  networkLabel,
} from "./ui.js";
import { elapsed } from "./clock.js";
import { shortAddress } from "./attribution.js";
import { explorer } from "./records.js";
import { region, speed, statusFor, horizon } from "./clip.js";
import { validate } from "./engine.js";

const ROWS = 4;
const reduce = matchMedia("(prefers-reduced-motion: reduce)");
const clip = (n, max) => Math.max(0, Math.min(n, max));
const label = (n) => "#" + String(n).padStart(3, "0");
const block = (g, e) => {
  const time = dt(g.started + elapsed(g.config, e.step)),
    who =
      e.actor && e.actor === g.config?.researchActor
        ? "CellWork research"
        : e.actor
          ? shortAddress(e.actor)
          : "Guest";
  const el = document.createElement("article");
  el.dataset.seq = e.seq;
  el.innerHTML = `<div class="cutline"><strong>${g.network === "mainnet-beta" ? '<span class="run-tag">Gen ' + (g.id - 3) + "</span> · " : ""}${label(e.seq)}</strong><span title="${esc(e.actor || "Anonymous participant")}">${esc(who)}</span></div><div class="cutline geometry"><span title="x ${e.x}, y ${e.y}">${e.size} × ${e.size} px</span><time>${g.network === "mainnet-beta" ? "Slot " + fmt(e.slot) : time.slice(11, 19) + " UTC"}</time></div>
 <div class="wall-scope"><canvas width="480" height="300" role="img" aria-label="Enlarged cut ${e.seq} at x ${e.x}, y ${e.y}"></canvas>
 <span class="phase">Reconstructing…</span><span class="frame"></span></div>
 <div class="cutline result"><strong>${e.removed ? "−" : ""}${fmt(e.removed)} cells</strong><span class="outcome">Checking…</span></div>
 <div class="wall-transport"><button class="play" disabled>Play</button><input type="range" disabled min="0" max="1" value="0" aria-label="Scrub cut ${e.seq}"></div>
 <div class="cutline details">${link("/live?map=" + g.id + "." + e.seq, "Map")}${link("/live?compare=" + g.id + "." + e.seq, "Compare")}
 ${link("/generations/" + g.id + "/replay?step=" + e.step + "&event=" + e.seq, "Replay")}${link("/verify?id=" + g.id + "&event=" + e.seq, "Verify")}${explorer(e, g.network, '<span title="Transaction">Tx</span>')}</div>`;
  return el;
};
function player(el, e, hold) {
  const canvas = el.querySelector("canvas"),
    range = el.querySelector("input"),
    btn = el.querySelector(".play");
  const crop = { ...region(e), packed: true };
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
      timer = setTimeout(
        () => play(n + 1),
        n < 2 ? 760 : n < 6 ? 230 : speed(frames.length),
      );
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
      el.querySelector(".outcome").textContent = statusFor(e, result, g);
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
  if (q.has("ripple") && !isStatic) {
    const { ripple } = await import("./ripple.js");
    return ripple();
  }
  if (q.has("atlas") && !isStatic) {
    const { openAtlas } = await import("./atlas.js");
    return openAtlas();
  }
  if (q.has("second") && !isStatic) {
    const { second } = await import("./second-view.js");
    return second();
  }
  if (q.has("map") && !isStatic) {
    const { recoveryMap } = await import("./recovery-map.js");
    return recoveryMap();
  }
  if (q.has("compare") && !isStatic) {
    const { compare } = await import("./compare.js");
    return compare();
  }
  main(`<section id="wall"><div class="wall-head"><div><h1>Cut replays</h1>
 <p>Watch each cut step by step and see which cells grew back.</p></div>
 <div class="wall-controls">${isStatic ? "" : link("/live?ripple=pick", "Ripple map") + link("/live?atlas=pick", "Cut atlas") + link("/live?second=pick", "Second cut") + link("/live?map=pick", "Recovery map")}<a id="open-compare" hidden>Compare cuts</a><select aria-label="Generation" id="generation"></select><button id="follow">Pause updates</button></div></div>
 <div class="wall-bar"><span id="wall-status" role="status">Reading the journal…</span><span id="wall-page"></span></div>
 <button id="pending" hidden></button><div id="wall-grid"></div>
 <div class="wall-bottom"><span id="wall-total"></span><div id="wall-pages" hidden><button id="wall-prev">Previous</button><button id="wall-next">Next</button></div></div>
 <div class="wall-note"><h2>How to read a replay</h2><p>The dashed square marks the eraser. Each replay reconstructs the original model steps around a cut. Drag the timeline to compare the cells just before and after impact.</p>
 <p>A wound counts as healed when at least 90% of the erased sites are alive for three consecutive steps. Another cut across the wound interrupts that measurement. Long replays speed up after the first few steps. Scrub to inspect any step up to +${fmt(horizon)}. An open cut at that limit has no final result in this view. Full replay opens the entire colony. Verify reruns the journal from one cell.</p>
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
  const pageCapacity = () =>
    ROWS * getComputedStyle(grid).gridTemplateColumns.split(/\s+/).length;
  let pageSize = pageCapacity();
  let runs = [],
    g,
    model,
    modeChanged = false,
    revision = 0,
    busy = false,
    paused = false,
    page = 1,
    anchor = 0,
    manual = Number(q.get("run")) || 0;
  let lastStep = -1,
    archive = null,
    refresh = false;
  const cards = new Map(),
    cache = new Map(),
    workers = new Set();
  const mixed = () => !manual && g?.network === "mainnet-beta";
  const feed = () =>
    mixed()
      ? [
          g,
          ...runs.filter(
            (x) =>
              x.network === "mainnet-beta" &&
              x.id < g.id &&
              x.stop !== null &&
              x.count > 0,
          ),
        ]
      : g
        ? [g]
        : [];
  const totalCount = () => feed().reduce((sum, v) => sum + v.count, 0);
  const seeds = new Map();
  const waiting = new Set();
  const firstPage = () => {
    page = 1;
    paused = false;
    anchor = totalCount();
  };
  const hold = () => {
    paused = true;
    labels();
  };
  function labels() {
    if (!g) return;
    const total = totalCount(),
      pages = Math.max(1, Math.ceil(anchor / pageSize)),
      n = total - anchor;
    const newer = runs[0]?.id !== g.id && !manual;
    pending.hidden = !n && !newer;
    pending.textContent = newer
      ? "New generation · View latest"
      : n + " new cut" + (n === 1 ? "" : "s") + " · Show latest";
    follow.textContent = page > 1 || paused ? "Show latest" : "Pause updates";
    const network = networkLabel(g.network);
    const compare = $("#open-compare");
    compare.hidden = total < 2;
    compare.href = site(
      "/live?compare=" + (manual ? g.id + "." + g.count : "pair"),
    );
    status.textContent = [
      g.stop !== null
        ? "Archived"
        : !g.synced
          ? "Syncing"
          : paused || page > 1
            ? "Updates paused"
            : "Checking for new cuts",
      network,
    ].join(" · ");
    $("#wall-page").hidden = pages === 1;
    $(".wall-bottom").hidden = total === 0;
    $("#wall-page").textContent = "Page " + page + " / " + pages;
    $("#wall-total").textContent =
      fmt(total) +
      " cut" +
      (total === 1 ? "" : "s") +
      (mixed() ? " across all generations" : " in " + generationLabel(g));
    $("#wall-pages").hidden = pages === 1;
    $("#wall-prev").disabled = page === 1;
    $("#wall-next").disabled = page >= pages;
  }
  function clear() {
    revision++;
    for (const w of workers) w.terminate();
    workers.clear();
    for (const entry of cards.values()) entry.player.dispose();
    cards.clear();
    seeds.clear();
    waiting.clear();
    grid.replaceChildren();
  }
  async function show() {
    labels();
    for (const w of workers) w.terminate();
    workers.clear();
    const top = anchor - (page - 1) * pageSize;
    const token = ++revision;
    const groups = [];
    let offset = totalCount() - top,
      left = pageSize;
    for (const info of feed()) {
      if (!left) break;
      if (offset >= info.count) {
        offset -= info.count;
        continue;
      }
      const end = info.count - offset,
        begin = Math.max(0, end - left);
      offset = 0;
      let gen = info.id === g.id ? g : cache.get(info.id);
      if (!gen) {
        gen = await get("/api/runs/" + info.id);
        if (revision !== token) return;
        if (
          gen.network !== "mainnet-beta" ||
          gen.id !== info.id ||
          gen.sha !== info.sha ||
          gen.stop !== info.stop ||
          gen.events.length !== info.count
        )
          throw Error("journal");
        validate(gen.events, gen.step);
        delete gen.before;
        cache.set(info.id, gen);
        if (cache.size > 14) cache.delete(cache.keys().next().value);
      }
      const events = gen.events.slice(begin, end).reverse();
      groups.push({ gen, events, end });
      left -= events.length;
    }
    const rows = groups.flatMap(({ gen, events }) =>
      events.map((e) => ({ gen, e, key: gen.id + ":" + e.seq })),
    );
    for (const [key, c] of cards) {
      if (rows.some((row) => row.key === key)) continue;
      c.player.dispose();
      c.el.remove();
      cards.delete(key);
      waiting.delete(key);
      seeds.delete(key);
    }
    if (!rows.length) {
      grid.innerHTML =
        '<p class="wall-empty">No recorded cuts in this view. ' +
        link("/", "Visit the colony") +
        "</p>";
      return;
    }
    grid.querySelector(".wall-empty")?.remove();
    rows.forEach(({ gen, e, key }, i) => {
      if (!cards.has(key)) {
        const el = block(gen, e);
        el.dataset.run = gen.id;
        cards.set(key, { el, player: player(el, e, hold), loaded: false });
        grid.insertBefore(el, grid.children[i] || null);
      }
    });
    for (const { gen, events, end } of groups) {
      const key = (seq) => gen.id + ":" + seq;
      const todo = events
        .map((e) => e.seq)
        .filter((n) => !cards.get(key(n)).loaded || waiting.has(key(n)));
      if (!todo.length) continue;
      if (todo.some((seq) => !seeds.has(key(seq)))) {
        if (
          gen.id === 2 &&
          gen.network === "community" &&
          todo.some((n) => n <= 11) &&
          !archive
        )
          archive = await get("/wall-2.json").catch(() => null);
        if (token !== revision) return;
        if (archive?.sha === gen.sha && archive.started === gen.started)
          for (const n of todo)
            if (archive.seeds[n]) seeds.set(key(n), archive.seeds[n]);
        if (todo.some((n) => !seeds.has(key(n)))) {
          const batch = await get("/api/wall/" + gen.id + "?from=" + end).catch(
            () => ({}),
          );
          if (token !== revision) return;
          for (const n of todo) if (batch[n]) seeds.set(key(n), batch[n]);
        }
      }
      const weights = gen.id === g.id ? model : await load(gen.model, gen.sha);
      if (token !== revision) return;
      const w = new Worker(new URL("./wall-worker.js", import.meta.url), {
        type: "module",
      });
      workers.add(w);
      let replies = 0;
      w.onmessage = ({ data }) => {
        if (++replies === todo.length) {
          workers.delete(w);
          w.terminate();
        }
        const c = cards.get(key(data.seq));
        if (!c || token !== revision) return;
        c.player.update(data, gen);
        c.loaded = true;
        if (data.ongoing) waiting.add(key(data.seq));
        else waiting.delete(key(data.seq));
      };
      w.onerror = () => {
        status.textContent =
          "Reconstruction failed. Open Full replay or Verify.";
        workers.delete(w);
        w.terminate();
      };
      w.postMessage({
        model: weights,
        g: gen,
        seqs: todo,
        seeds: Object.fromEntries(todo.map((n) => [n, seeds.get(key(n))])),
      });
    }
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
      const opts =
        (info.network === "mainnet-beta"
          ? '<option value="0">All generations</option>'
          : "") +
        runs
          .map(
            (r) =>
              `<option value="${Number(r.id)}">${generationLabel(r)} · ${esc(modelText(r.model))}</option>`,
          )
          .join("");
      if (select.innerHTML !== opts) select.innerHTML = opts;
      select.value = info.network === "mainnet-beta" ? manual : id;
      const changed = modeChanged || g?.id !== id;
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
          g = data;
          modeChanged = false;
          anchor = totalCount();
          page =
            clip(
              (Math.trunc(Number(q.get("page"))) || 1) - 1,
              Math.max(0, Math.ceil(anchor / pageSize) - 1),
            ) + 1;
          q.delete("page");
        }
        lastStep = data.step;
        g = data;
        if (!paused && page === 1) anchor = totalCount();
        await show();
      } else if (
        !grid.children.length ||
        ([...cards.values()].some((c) => !c.loaded) && !workers.size)
      )
        await show();
      else labels();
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
    manual = +select.value;
    modeChanged = true;
    revision++;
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
  const layout = new ResizeObserver(() => {
    const next = pageCapacity();
    if (next === pageSize) return;
    // Keep the first visible record on screen across breakpoint changes.
    page = Math.floor(((page - 1) * pageSize) / next) + 1;
    pageSize = next;
    if (g)
      show().catch(() => {
        status.textContent = "Disconnected · Retrying automatically";
        refresh = true;
      });
  });
  layout.observe(grid);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) poll();
  });
  window.addEventListener("online", poll);
  setInterval(() => {
    if (!document.hidden) poll();
  }, 3500);
  await poll();
}
