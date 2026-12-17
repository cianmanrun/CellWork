import { scopeTools } from "./scope.js";
import {
  $,
  all,
  q,
  site,
  isStatic,
  main,
  btn,
  title,
  stat,
  link,
  cap,
  grid,
  set,
  on,
  fmt,
  render,
  chart,
  timeline,
  stepText,
  load,
  get,
  compute,
  checked,
  rule,
  localLink,
  save,
  copy,
  dt,
} from "./ui.js";
import { indices, W, H, hash } from "./engine.js";
import { wallet } from "./wallet.js";
export async function experiment(shared, id) {
  let runs = [],
    offline = false;
  try {
    runs = await get("/api/runs");
  } catch {
    offline = true;
  }
  if (
    !shared &&
    !q.has("local") &&
    runs[0]?.network &&
    runs[0].network !== "sandbox" &&
    runs[0].stop === null
  )
    shared = true;
  if (shared && !runs.length)
    return main(
      title(
        "Shared experiment",
        offline
          ? "Cannot reach the shared service."
          : "The first shared run hasn’t started. Try a local run while you wait.",
      ) + link("/?local", "Local trial"),
    );
  let g = shared
    ? await get("/api/runs/" + (id || runs[0].id) + "?resume=1")
    : null;
  const sandbox = g?.network === "sandbox",
    detail = !!id,
    model = await load(g?.model || q.get("model") || "cw3", g?.sha);
  const mode = !shared
    ? "Local trial"
    : sandbox
      ? "Shared sandbox"
      : "Shared experiment";
  let events = g?.events || [],
    r = shared ? await checked(g, model, true) : await compute(model, [], 0),
    view = r;
  const seedView = r;
  let size = 8,
    rect = null,
    armed = false,
    paused = matchMedia("(prefers-reduced-motion: reduce)").matches,
    at = null,
    busy = false,
    sending = false,
    connected = !g || g.synced,
    last = Date.now();
  const local = "/?local&model=" + model.version;
  const url = (e, pos = e?.step ?? view.step) =>
    shared
      ? "/generations/" +
        g.id +
        "/replay?step=" +
        pos +
        "&event=" +
        (e?.seq || 0)
      : localLink(model, events, r.step, e?.seq || 0, pos);
  const tickMs = g?.config.tick || 65;
  const active = model.rule === "excitable-v1";
  const badge = shared ? mode : "Local trial · No wallet needed";
  const buttonLabel = "Try the eraser";
  const strokeLabel =
    shared && !sandbox ? "Review transaction" : "Erase selection";
  const options = [4, 8, 16]
    .map(
      (n) =>
        '<button aria-label="' +
        n +
        " × " +
        n +
        '" aria-pressed="' +
        (n === 8) +
        '">' +
        n +
        "</button>",
    )
    .join("");
  const icon = (d) =>
    '<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' +
    d +
    '"/></svg>';
  const action = detail
    ? btn("start", "Replay", "primary") + btn("copy", "Copy link")
    : btn("erase", buttonLabel, "primary") + btn("clear", "Cancel", "text");
  const readout = (name, id) =>
    `<div><small>${name}</small><output id="${id}">—</output></div>`;
  const checksum = await hash(JSON.stringify(model));
  const fields = active ? ["Energy", "Signal", "Rest"] : ["Signal"];
  const layers = ["Colony", ...fields]
    .map(
      (name, i) =>
        `<button type="button" aria-pressed="${i === 0}">${name}</button>`,
    )
    .join("");
  const controls = fields
    .map(
      (name, i) =>
        `<div class="probe-line"><label>${name}</label><span><i id="bar${i}"></i></span><output id="value${i}"></output></div>`,
    )
    .join("");
  const liveChain = shared && g.network === "mainnet-beta";
  const purpose = liveChain
    ? "Everyone on Solana gets an eraser. Every confirmed cut lands on the same colony."
    : "I’m building a public experiment. I plan to inscribe a tiny neural network on <strong>Bitcoin</strong>, then give everyone on <strong>Solana</strong> an eraser.";
  const stage = detail
    ? `<h1>Generation ${id}</h1>
       <p>${mode} · ${g.network} · ${dt(g.started)}</p>
       <p>${g.stop === null ? "This colony is still alive." : g.reason === "extinct" ? "The last cell died." : "This run was closed by the operator."} Pick an event below to see what the colony looked like at that moment.</p>`
    : `<h1>One pixel against <br>the entire internet.</h1>
      <p class="mission">${purpose}</p>
      <p>One orange pixel grows into a colony of cells that can heal itself. Erase a corner and watch the surviving cells try to grow it back.</p>
      <p>What if someone on the other side of the world erases another piece before it heals?</p>
      <p class="challenge">How long can it survive?</p>`;
  const playground = `<div class="playground" id="experiment" tabindex="-1">
      <div class="control-bar">
        <span id="badge">${badge}</span>
        <div class="transport"><span id="position"></span>${!shared ? btn("pause", "", "square") + btn("step", icon("M6 5v14l10-7zM19 5v14"), "square") + btn("reset", icon("M3 10a9 9 0 1 1 2 8M3 4v6h6"), "square") : ""}</div>
      </div>
      <figure class="scope">${grid("grid", !detail)}
        <span id="extinct" hidden>The last cell is gone.</span>
      </figure>
      <div class="instruments">
        ${!detail ? `<div class="toolrack"><span>Eraser</span><div class="segments" role="group" aria-label="Eraser size in pixels">${options}</div><small>px</small></div>` : ""}
        <div class="actions">${btn("restart", "Grow again", "primary") + btn("resume-run", "Return to run", "primary")}${action}</div>
      </div>
      <div class="instruction"><span id="fig"></span><span id="feedback" role="status"></span></div>
      <div class="context"><span id="sync"></span><span id="receipt"></span>${detail || shared ? link(local, "Run a local copy") : !isStatic && runs.length ? link("/shared", sandbox || runs[0]?.network === "sandbox" ? "Open shared sandbox" : "Open shared experiment") : ""}</div>
   </div>`;
  main(`<article class="opening">
      <div class="intro">${stage}</div>
      ${playground}
    </article>
    <div class="ticker">
      ${readout("Time alive", "age")}${readout("Living cells", "live")}${readout("Cuts", "damage")}${readout("Healed cuts", "recovery")}
      <div class="result"><small>Last cut</small><output id="recent"></output><span id="outcome"></span></div>
    </div>
    <section class="story">
      <div><h2>One colony, many erasers</h2>
        <p>${detail ? "This page is read-only. You can replay a cut or run your own copy without changing the record." : !shared ? "Today you’re trying a private copy in your browser. Only you can hurt it." : sandbox ? "This is a shared sandbox. Everyone connected to this server sees the same colony. Cuts are recorded locally." : `This is a shared run on <strong>${g.network}</strong>. Once a cut is finalized, everyone watching sees the same damage.`}</p>
        <p>${liveChain ? "Everyone shares this colony." : "In the public experiment, a cut you make here would appear on every screen."} When the last cell dies, that generation ends for everyone.</p>
      </div>
      <div class="story-copy"><dl class="chains">
        <div><dt>Bitcoin</dt><dd>${liveChain ? "The inscription preserves the model and its starting rules." : "An inscription would store the network and its starting rules so anyone could recover them."} Your browser runs those rules to grow the cells.</dd></div>
        <div><dt>Solana</dt><dd>${liveChain ? "Solana records" : "Solana would record"} where and when each person uses the eraser. Anyone can replay the cuts in order and check the result.</dd></div>
        </dl>
      </div>
    </section>
    <section class="journal">
      <div class="row"><h2>Did it grow back?</h2><div class="controls">${btn("back", "Back to live") + btn("replay", "Open replay") + btn("download", "Download run data", "text")}</div></div>
      <p>${rule} If the last cell dies, the colony cannot grow back.</p>
      <div class="history">
        <div><div class="plot">${timeline}</div>
          <div class="row"><small>Living cells over time · Orange lines mark cuts</small><output id="bounds"></output></div>
          <p class="scrub">Drag the timeline to revisit a moment in this run.</p>
        </div>
        <div class="log"><div class="rail-title">Event log<small>Select a step to revisit it</small></div><div id="activity"></div></div>
      </div>
      <div id="events"></div><div id="beforeAfter" class="pair" hidden></div>
      <p class="assay-link">${link("/generations#assay", "See how two different cuts change the outcome")}</p>
    </section>
    <section class="inspection">
      <div class="cell-intro">
        <h2>Inside a cell</h2>
        <p>No cell can see the whole colony. Each one reads its own state and its eight neighbors, then uses the same tiny neural network to decide what to do next. Together they form a <strong>neural cellular automaton</strong>.</p>
        <p>${active ? "Switch views to see where cells have energy, where a signal is moving, or which cells need time to recover." : "This earlier model keeps the strongest signal it receives. It can eventually stop changing."}</p>
      </div><div class="plane-panel">
        <figure class="planes">${grid("plane")}</figure><div class="layers" role="group" aria-label="View state layer">${layers}</div>
        <p id="field-note">The colony combines all cell signals in one image.</p>
      </div>
      <figure class="probe">
        <div class="rail-title">Cell close-up<code id="xy"></code></div>
        <div class="probe-body"><canvas id="detail-grid" width="130" height="130" aria-label="13 by 13 cell neighborhood"></canvas><div class="channels">${controls}</div></div>
        <figcaption>Point at the image or tap a cell to see its neighbors. The white square marks your cell. Each reading ranges from 0 to 255.</figcaption>
        <a href="#experiment">View the colony</a>
      </figure>
    </section>
    <section class="record">
      <div class="row"><h2>Experiment record</h2>${link("/" + model.version + ".json", "Model JSON")}</div>
      <div class="pair">
        <dl>${stat("Model", model.version.toUpperCase()) + stat("Generation", g ? String(g.id) : "Local trial") + stat("Time per step", (shared && !sandbox ? "≈ " : "") + tickMs + " ms") + stat("First cell", "(80, 48)") + stat("Grid size", "160 × 96") + stat("Selection", "", "selected")}</dl>
        <dl>${stat("Network layers", active ? "4 → 12 → 2" : "3 → 5 → 1") + stat("Cell data", fields.length + " × uint8") + stat("Neighbors", "8") + stat("Cells changed", "", "changes") + stat(active ? "Firing cells" : "Area covered", "", "signal") + stat("Model SHA-256", `<button id="fingerprint" class="text" title="Copy model SHA-256">${checksum.slice(0, 8)}…${checksum.slice(-6)}</button>`)}</dl>
      </div>
      <div class="resources">${link("/methods", "Read the methods")}${link("/generations", "Compare models")}${link("/verify" + (g ? "?id=" + g.id : ""), "Verify a run")}${link("/engine.js", "Simulation source")}</div>
    </section>`);
  if (location.hash === "#experiment")
    $("#experiment").scrollIntoView({ block: "center" });
  on("fingerprint", () => copy(checksum, "Model hash copied"));
  if (!shared) {
    $("#step").title = $("#step").ariaLabel = "Single step";
    $("#reset").title = $("#reset").ariaLabel = "Reset to seed";
  }

  let lastLocalCut = null;
  const canvas = $("#grid"),
    feedback = (s) => {
      clearTimeout(feedback.timer);
      set("feedback", s);
      if (s) feedback.timer = setTimeout(() => set("feedback", ""), 5000);
    };
  let planeVisible = true,
    lastState,
    lastLayer;
  const tools = scopeTools(
    canvas,
    active,
    () => view,
    (step) => {
      $("#experiment").scrollIntoView({ block: "center" });
      $("#timeline").value = step;
      $("#timeline").dispatchEvent(new Event("input"));
    },
    preview,
  );
  new IntersectionObserver(
    ([entry]) => {
      planeVisible = entry.isIntersecting;
      if (planeVisible) preview();
    },
    { rootMargin: "120px" },
  ).observe($("#plane"));
  function preview() {
    render(canvas, view.s, rect || canvas.hover, null, -1, tools.probe);
    $("#extinct").hidden = !!view.live;
    if (
      (planeVisible || paused || at !== null || !view.live) &&
      (lastState !== view.s || lastLayer !== tools.layer())
    ) {
      render($("#plane"), view.s, null, null, tools.layer());
      lastState = view.s;
      lastLayer = tools.layer();
    }
    const n = rect ? indices(rect).filter((i) => view.s[i]).length : 0;
    set("selected", detail ? "Read only" : fmt(n) + " cells");

    set(
      "fig",
      rect
        ? n
          ? fmt(n) +
            (n === 1 ? " cell selected" : " cells selected") +
            " · Tap to move."
          : "No cells here. Choose part of the colony."
        : detail
          ? mode
          : at !== null
            ? "Reviewing history"
            : view.live
              ? paused && !shared
                ? "Paused. Press play to see the colony grow."
                : "Pick a spot on the colony. You can move it before you erase."
              : "No living cells",
    );
    if (!detail) {
      set("erase", sending ? "Working…" : rect ? strokeLabel : buttonLabel);
      $(".toolrack").hidden = at !== null || !view.live || g?.stop != null;
      $("#erase").hidden = at !== null || !view.live || g?.stop != null;
      $("#clear").disabled = sending;
      $("#erase").disabled =
        !!(rect && !n) ||
        !connected ||
        at !== null ||
        sending ||
        !view.live ||
        g?.stop != null ||
        view.step < (g?.config.open || 0);
      $("#clear").hidden = !armed && !rect;
    }
  }
  function paint() {
    if (!shared && events.length)
      $("#events").onclick = (e) => {
        const a = e.target.closest("a");
        if (a) {
          e.preventDefault();
          location.href = site(
            url(events[events.length - 1 - all("#events a").indexOf(a)]),
          );
        }
      };
    set("changes", active ? fmt(view.changed) : "Not tracked");
    set(
      "signal",
      active
        ? fmt(view.firing)
        : ((100 * view.live) / (W * H)).toFixed(1) + "%",
    );
    set(
      "badge",
      !view.live
        ? "Extinct"
        : at !== null
          ? "History"
          : !shared && paused
            ? "Paused"
            : g?.stop != null
              ? "Closed"
              : !connected
                ? "Disconnected"
                : badge,
    );
    tools.update(r, events);
    $("#resume-run").hidden = at === null;

    if (!shared) {
      $("#pause").disabled = at !== null || !r.live;
      $("#step").disabled = at !== null || !r.live;
    }
    set("bounds", "0 — " + stepText(r.step));
    set("live", fmt(view.live));
    set("position", stepText(view.step));
    $("#restart").hidden = !!view.live || shared || at !== null;
    const seconds = (view.step * tickMs) / 1000;
    const duration =
      seconds < 1000
        ? seconds.toFixed(2) + " s"
        : seconds < 86400
          ? new Date(seconds * 1000).toISOString().slice(11, 19)
          : Math.floor(seconds / 86400) +
            "d " +
            Math.floor((seconds / 3600) % 24) +
            "h";
    set("age", (shared && !sandbox ? "≈" : "") + duration);
    set("damage", view.hits.length);
    set("recovery", view.recovered);
    const h = view.hits.at(-1);
    set(
      "recent",
      h
        ? fmt(h.removed) + (h.removed === 1 ? " cell erased" : " cells erased")
        : "No cuts yet",
    );
    set(
      "outcome",
      !view.live
        ? "The colony died."
        : g?.reason === "closed"
          ? "Run closed."
          : !h
            ? ""
            : h.end === -1
              ? "Interrupted by another cut."
              : h.end == null
                ? fmt(h.filled) + " of " + fmt(h.removed) + " spots refilled"
                : "Healed in " + fmt(h.end - h.step) + " steps",
    );
    if (
      !shared &&
      lastLocalCut &&
      h?.seq === lastLocalCut &&
      h.end > 0 &&
      at === null
    ) {
      lastLocalCut = null;
      if (!rect && view.live)
        feedback("Cut healed in " + fmt(h.end - h.step) + " steps.");
    }
    if (shared && !sandbox && !detail) {
      const pending = JSON.parse(
        localStorage.getItem("cellwork-pending") || "null",
      );
      const tx = pending?.sig || localStorage.getItem("cellwork-last-" + g.id);
      if (tx) {
        const found = events.find((e) => e.tx === tx);
        $("#receipt").innerHTML =
          link(
            "https://explorer.solana.com/tx/" +
              encodeURIComponent(tx) +
              "?cluster=" +
              g.network,
            "View receipt",
          ) + (found ? " · " + link(url(found), stepText(found.step)) : "");
      }
    }
    if (shared)
      set(
        "sync",
        connected
          ? g.network + " · " + "Synchronized"
          : "Sync paused. Last checked " +
              dt(last) +
              " · " +
              (g.error || "offline"),
      );
    $("#timeline").max = r.step;
    $("#timeline").value = view.step;
    $("#back").hidden = at === null;
    if (!shared) {
      const toggle = paused ? "Resume" : "Pause";
      $("#pause").ariaLabel = $("#pause").title = toggle;
      if ($("#pause").dataset.state !== toggle) {
        $("#pause").dataset.state = toggle;
        $("#pause").innerHTML = icon(
          paused ? "M6 4v16l13-8z" : "M8 5v14M16 5v14",
        );
      }
    }
    chart(r, events, view.step);
    preview();
  }
  function list() {
    const cut = events.findLast((e) => e.removed);
    const figures = $("#beforeAfter");
    figures.hidden = !cut;
    if (cut) {
      figures.innerHTML =
        "<figure>" +
        grid("before") +
        cap(2, "Before the cut", "#" + cut.seq) +
        "</figure><figure>" +
        grid("after") +
        cap(3, "After the cut", "−" + cut.removed) +
        "</figure>";
      Promise.all([
        compute(model, events.slice(0, cut.seq - 1), cut.step),
        compute(model, events.slice(0, cut.seq), cut.step),
      ]).then(([a, b]) => {
        if (cut === events.findLast((e) => e.removed)) {
          render($("#before"), a.s);
          render($("#after"), b.s);
        }
      });
    }
    $("#events").innerHTML = events.length
      ? events
          .slice()
          .reverse()
          .map(
            (e) =>
              `<div class="entry"><code>#${e.seq} · ${stepText(e.step)}</code><span>(${e.x}, ${e.y}) · ${e.size} × ${e.size} · −${e.removed}</span>${link(url(e), "Replay this cut")}</div>`,
          )
          .join("")
      : "Your first cut will appear here with a before-and-after view.";
  }
  function clear() {
    rect = null;
    canvas.hover = null;
    armed = false;
    canvas.classList.remove("armed");
    feedback("");
    preview();
  }
  function select(x, y) {
    if (at !== null || sending || !view.live || g?.stop != null) return;
    rect = {
      x: Math.max(0, Math.min(W - size, x)),
      y: Math.max(0, Math.min(H - size, y)),
      size,
    };
    preview();
    feedback(
      $("#erase").disabled && connected
        ? "Choose living cells once the run is open."
        : "",
    );
  }
  if (!detail) {
    const sizes = all(".segments button");
    sizes.forEach(
      (b) =>
        (b.onclick = () => {
          size = parseInt(b.textContent);
          sizes.forEach((a) => (a.ariaPressed = String(a === b)));
          armed = true;
          canvas.classList.add("armed");
          if (rect) select(rect.x, rect.y);
          else feedback("Tap or drag on the colony.");
          preview();
        }),
    );
    function pointer(e) {
      const b = canvas.getBoundingClientRect();
      select(
        Math.floor(((e.clientX - b.left) * W) / b.width) - size / 2,
        Math.floor(((e.clientY - b.top) * H) / b.height) - size / 2,
      );
    }
    let tap = null;
    canvas.onpointercancel = () => {
      tap = null;
    };
    canvas.onpointerdown = (e) => {
      if (
        !e.isPrimary ||
        sending ||
        at !== null ||
        !view.live ||
        g?.stop != null
      )
        return;
      if (e.pointerType === "touch" && !armed) {
        tap = { id: e.pointerId, x: e.clientX, y: e.clientY };
        return;
      }
      canvas.setPointerCapture(e.pointerId);
      pointer(e);
    };
    canvas.onpointerup = (e) => {
      if (tap?.id === e.pointerId) {
        if (Math.hypot(tap.x - e.clientX, tap.y - e.clientY) < 10) pointer(e);
        tap = null;
      }
      armed = false;
      canvas.classList.remove("armed");
    };
    canvas.onpointermove = (e) => {
      if (!tap && canvas.hasPointerCapture(e.pointerId) && !detail) pointer(e);
      else if (!rect && e.pointerType === "mouse" && at === null) {
        const b = canvas.getBoundingClientRect();
        canvas.hover = {
          x: Math.max(
            0,
            Math.min(
              W - size,
              Math.floor(((e.clientX - b.left) * W) / b.width) - size / 2,
            ),
          ),
          y: Math.max(
            0,
            Math.min(
              H - size,
              Math.floor(((e.clientY - b.top) * H) / b.height) - size / 2,
            ),
          ),
          size,
        };
        preview();
      }
    };
    canvas.onpointerleave = () => {
      canvas.hover = null;
      preview();
    };
    canvas.onkeydown = (e) => {
      if (e.key.startsWith("Arrow")) {
        e.preventDefault();
        select(
          (rect?.x ?? 80 - size / 2) +
            (e.key === "ArrowRight") -
            (e.key === "ArrowLeft"),
          (rect?.y ?? 48 - size / 2) +
            (e.key === "ArrowDown") -
            (e.key === "ArrowUp"),
        );
      }
      if (e.key === "Enter") {
        if (rect) $("#erase").click();
        else select(80 - size / 2, 48 - size / 2);
      }
      if (e.key === "Escape") clear();
    };
    on("clear", clear);
    on("erase", async () => {
      if (sending || at !== null || $("#erase").disabled) return;
      if (!rect) {
        armed = true;
        canvas.classList.add("armed");
        canvas.focus({ preventScroll: true });
        // Suggest a living patch near the edge. The next click confirms it.
        let best = Infinity,
          target;
        for (let i = 0; i < W * H; i++) {
          if (!view.s[i]) continue;
          const distance =
            ((i % W) - 0.63 * W) ** 2 + (Math.floor(i / W) - 0.45 * H) ** 2;
          if (distance < best) {
            target = i;
            best = distance;
          }
        }
        if (target !== undefined)
          select((target % W) - size / 2, Math.floor(target / W) - size / 2);
        return;
      }
      sending = true;
      preview();
      const e = {
        ...rect,
        step: r.step,
        seq: events.length + 1,
        preview: indices(rect).filter((i) => r.s[i]).length,
      };
      try {
        if (shared) {
          const payload = { ...e, generation: g.id, id: crypto.randomUUID() };
          if (sandbox) await get("/api/stroke", payload);
          else if (!(await wallet(g, payload, feedback))) return;
          clear();
          await refresh();
        } else {
          e.removed = indices(e).filter((i) => r.s[i]).length;
          const updated = events.concat(e);
          r = view = await compute(model, updated, e.step);
          events = updated;
          lastLocalCut = e.seq;
          clear();
          feedback(
            e.removed +
              (e.removed === 1 ? " cell erased." : " cells erased.") +
              (r.live
                ? paused
                  ? " Press play to watch."
                  : " Watch the gap."
                : " The colony died."),
          );
          list();
        }
      } catch (err) {
        feedback("Not applied or pending. Check the record before retrying.");
      } finally {
        sending = false;
        paint();
      }
    });
  } else {
    on("copy", () => copy());
    on("start", () => (location.href = site(url(null, 0))));
  }
  let revision = 0;
  async function refresh() {
    try {
      const update = await get("/api/runs/" + g.id + "?from=" + events.length);
      update.events = events.concat(update.events);
      const next = await checked(update, model, true),
        changed = events.length !== update.events.length;
      g = update;
      r = next;
      events = g.events;
      connected = g.synced;
      if (connected) last = Date.now();
      if (at === null) view = r;
      if (changed) {
        list();
        if (rect) {
          clear();
          feedback("The record changed. Select again.");
        }
      }
    } catch {
      connected = false;
    }
    paint();
  }
  async function advance() {
    if (busy || sending || !r.live || at !== null) return;
    busy = true;
    const rev = revision;
    try {
      const next = await compute(model, events, r.step + 1);
      if (rev === revision && !sending) r = view = next;
      paint();
    } finally {
      busy = false;
    }
  }
  if (!shared) {
    on("pause", () => {
      feedback("");
      paused = !paused;
      at = null;
      view = r;
      paint();
    });
    on("step", () => {
      paused = true;
      at = null;
      advance();
    });
    on("restart", () => {
      $("#reset").click();
      $("#pause").click();
    });
    on("reset", () => {
      if (sending) return;
      revision++;
      paused = true;
      at = null;
      events = [];
      lastLocalCut = null;
      r = view = seedView;
      clear();
      paint();
      list();
    });
    setInterval(() => {
      if (!paused && !document.hidden) advance();
    }, tickMs);
  } else if (g.stop === null)
    setInterval(async () => {
      if (!busy && !sending && !document.hidden) {
        busy = true;
        try {
          await refresh();
        } finally {
          busy = false;
        }
      }
    }, 1100);
  $("#timeline").oninput = async (e) => {
    at = Number(e.target.value);
    const rev = ++revision;
    clear();
    const a = await compute(model, events, at);
    if (rev === revision) {
      view = a;
      paint();
    }
  };
  on("resume-run", () => $("#back").click());
  on("back", () => {
    revision++;
    at = null;
    view = r;
    paint();
  });
  on("replay", () => (location.href = site(url(events.at(-1), view.step))));
  on("download", async () => {
    const state = r,
      log = events.slice(),
      a = await compute(model, log, state.step, 0, true);
    save("CellWork-" + (g?.id || "local"), {
      ...(g || {
        format: "cellwork/1",
        model: model.version,
        sha: await hash(JSON.stringify(model)),
        network: "local",
        step: a.step,
        events: log,
        count: log.length,
        live: a.live,
        recovered: a.recovered,
        damage: a.hits.length,
        stateHash: a.stateHash,
        digest: a.digest,
      }),
      weights: model,
      command: "npm run verify -- run.json",
    });
  });
  paint();
  list();
}
