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
  question,
  explanation,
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
  const badge = shared ? mode : "Local experiment";
  const buttonLabel = "Erase cells";
  const strokeLabel =
    shared && !sandbox ? "Review transaction" : "Confirm erasure";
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
  const fields = active ? ["Resource", "Excitation", "Debt"] : ["Signal"];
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
  const front = !detail;
  main(`${
    front
      ? `<article class="opening">
     <a class="specimen" href="#experiment" aria-label="Inspect the colony">
       <canvas width="400" height="240" id="mini" aria-hidden="true"></canvas>
       <span id="extinct" hidden>Colony extinct · Review run</span>
     </a>
     <div class="intro"><h1>One pixel against the entire internet.</h1> CellWork is a neural cellular automaton. It starts with one living cell at <code>(80, 48)</code>. Each cell reads its eight neighbors and runs the same tiny network. Erase a patch and see whether the colony can grow it back.</div>
   </article>`
      : `<h1>${detail ? "Generation " + id : mode}</h1>`
  }
   ${detail ? `<p class="run-date">${mode} · ${g.network} · ${dt(g.started)} · ${g.stop === null ? "Active" : g.reason === "extinct" ? "Extinct" : "Closed"}</p>` : ""}
   <section id="experiment" tabindex="-1">
     <div class="row"><h2>The experiment</h2><span id="badge">${badge}</span></div>
     <p>${detail ? "Explore the recorded state. Select an event below to inspect the colony at that step." : "Choose an eraser size, select cells in the colony and confirm the cut. Watch the edges of the wound. Can the surviving cells close the gap?"}</p>
      <div class="control-bar">
        <div class="layers" role="group" aria-label="View state layer">${layers}</div>
        <div class="transport"><span id="position"></span>${!shared ? btn("pause", "", "square") + btn("step", icon("M6 5v14l10-7zM19 5v14"), "square") + btn("reset", icon("M3 10a9 9 0 1 1 2 8M3 4v6h6"), "square") : ""}</div>
      </div>
      <figure class="scope">${grid("grid", !detail)}<figcaption id="field-note">Combined cell state</figcaption></figure>
      <div class="instruments">
       ${!detail ? `<div class="toolrack"><span>Eraser</span><div class="segments">${options}</div><small>px</small></div>` : ""}
       <span id="fig"></span><div class="actions">${btn("resume-run", "Back to live", "primary")}${action}</div>
      </div>
      <div id="feedback" role="status"></div>
   <div class="context"><span id="sync">${isStatic ? "Local trial · Browser only" : ""}</span><span id="receipt"></span><span>${detail ? link(local, "Run a local copy") : shared ? link(local, "Local trial") : isStatic ? link("/methods", "How the model works") : link("/shared", "Open shared experiment")}</span></div>
   <div class="ticker">
    ${readout("Living cells", "live")}${readout("Survival time", "age")}${readout(active ? "Excited cells" : "Live coverage", "signal")}${readout("Injuries", "damage")}${readout("Recoveries", "recovery")}
   </div>
   </section>
     <aside class="rail">
      <div class="probe">
       <div class="rail-title">Cell probe<code id="xy"></code></div>
       <div class="probe-body"><canvas id="detail-grid" width="130" height="130" aria-label="13 by 13 cell neighborhood"></canvas><div class="channels">${controls}</div></div>
      </div>
      <div class="log">
       <div class="rail-title">Event log<small>Inspect by step</small></div>
       <div id="activity"></div>
      </div>
      <div class="parameters">
       <div class="rail-title">Model state${link("/" + model.version + ".json", "JSON")}</div>
       <dl>${stat("Architecture", active ? "4 → 12 → 2" : "3 → 5 → 1") + stat("State", fields.length + " × uint8") + stat("Neighborhood", "Moore / 8") + stat("Cells changed", "", "changes") + stat("SHA-256", `<button id="fingerprint" class="text" title="Copy model SHA-256">${checksum.slice(0, 8)}…${checksum.slice(-6)}</button>`)}</dl>
      </div>
     </aside>
   <section class="journal">
     <div class="row"><h2>Population history</h2><div class="controls">${btn("back", "Back to live") + btn("replay", "Open replay") + btn("download", "Download run data", "text")}</div></div>
     <div class="plot">${timeline}</div>
     <div class="row"><small>Living cells by step · Orange marks indicate erasures</small><output id="bounds"></output></div>
     <div class="row journal-meta"><span>Selected <code id="selected"></code></span><span>Latest wound <code id="recent"></code></span><span id="outcome"></span></div>
     <div id="events"></div><div id="beforeAfter" class="pair" hidden></div>
   </section>
   <section class="notes">
    <h2>How it works</h2>
    <div class="step"><span>01</span><div><h3>Growth</h3><p>${active ? "Each cell stores a resource level, an excitation signal and a recovery debt. A neural network reads its neighborhood and decides how costly it is to grow and how strongly to fire. Switch layers above to inspect each channel." : "This historical model retains its strongest incoming signal. It can reach a fixed point."}</p></div></div>
    <div class="step"><span>02</span><div><h3>Repair</h3><p>${rule} A gap can close even when the remaining cells have too little energy to survive.</p></div></div>
    <div class="step"><span>03</span><div><h3>${question}</h3><p>${explanation}</p></div></div>
    ${link("/generations#assay", "Compare two injuries at step 100")}
   </section>
   <section>
    <h2>Experiment record</h2>
    <dl>${stat("Model", model.version.toUpperCase()) + stat("Generation", g ? String(g.id) : "Local trial") + stat("Step interval", (shared && !sandbox ? "≈ " : "") + tickMs + " ms") + stat("Seed", "(80, 48)") + stat("Grid", "160 × 96")}</dl>
    <div class="resources">${link("/methods", "Experimental methods")}${link("/generations", "Compare models")}${link("/verify" + (g ? "?id=" + g.id : ""), "Verify a record")}${link("/engine.js", "Simulation source")}</div>
   </section>`);
  if (front) {
    $(".opening").append($("nav"));
    $("nav a").href = "#experiment";
    if (location.hash === "#experiment") $("#experiment").scrollIntoView();
  }
  on("fingerprint", () => copy(checksum, "Model hash copied"));
  if (!shared) {
    $("#step").title = $("#step").ariaLabel = "Single step";
    $("#reset").title = $("#reset").ariaLabel = "Reset to seed";
  }
  const miniature = $("#mini")?.getContext("2d");
  const canvas = $("#grid"),
    feedback = (s) => {
      clearTimeout(feedback.timer);
      set("feedback", s);
      if (s) feedback.timer = setTimeout(() => set("feedback", ""), 5000);
    };
  const tools = scopeTools(
    canvas,
    active,
    () => view,
    (step) => {
      $("#experiment").scrollIntoView();
      $("#timeline").value = step;
      $("#timeline").dispatchEvent(new Event("input"));
    },
    preview,
  );
  function preview() {
    render(canvas, view.s, rect || canvas.hover, null, tools.layer(), () => {
      tools.probe();
      if (miniature) {
        miniature.clearRect(0, 0, 400, 240);
        miniature.drawImage(canvas, 0, 0, 400, 240);
        $("#extinct").hidden = !!view.live;
      }
    });
    const n = rect ? indices(rect).filter((i) => view.s[i]).length : 0;
    set("selected", detail ? "Read only" : fmt(n) + " cells");

    set(
      "fig",
      rect
        ? "X " + rect.x + "   Y " + rect.y + "   /   " + n + " live"
        : detail
          ? mode
          : at !== null
            ? "Reviewing history"
            : view.live
              ? "Select a region to erase"
              : "No living cells",
    );
    if (!detail) {
      set("erase", rect ? strokeLabel : armed ? "Select cells" : buttonLabel);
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
    if (!detail) $("#erase").hidden = at !== null;
    if (!shared) {
      $("#pause").disabled = at !== null || !r.live;
      $("#step").disabled = at !== null || !r.live;
    }
    set("bounds", "0 — " + stepText(r.step));
    set("live", fmt(view.live));
    set("position", stepText(view.step));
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
      h ? "−" + h.removed + " · " + h.filled + "/" + h.removed : "None",
    );
    set(
      "outcome",
      !view.live
        ? "The last living cell is gone. Replay the final steps."
        : g?.reason === "closed"
          ? "Closed by operator."
          : h
            ? "Last stroke · " +
              (h.end === -1
                ? "Interrupted"
                : h.end == null
                  ? "Recovery not established"
                  : "Recovered after " + (h.end - h.step) + " steps")
            : "",
    );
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
        cap(2, "Before stroke", "#" + cut.seq) +
        "</figure><figure>" +
        grid("after") +
        cap(3, "After stroke", "−" + cut.removed) +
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
              `<div class="entry"><code>#${e.seq} · ${stepText(e.step)}</code><span>(${e.x}, ${e.y}) · ${e.size} × ${e.size} · −${e.removed}</span>${link(url(e), "Replay this stroke")}</div>`,
          )
          .join("")
      : "No strokes recorded. Select living cells and erase to create a record.";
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
    if (at !== null || sending) return;
    rect = {
      x: Math.max(0, Math.min(W - size, x)),
      y: Math.max(0, Math.min(H - size, y)),
      size,
    };
    preview();
    feedback(
      $("#erase").disabled && connected
        ? "Move over living cells or wait for the opening step."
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
    canvas.onpointerdown = (e) => {
      if (e.pointerType === "touch" && !armed) {
        feedback("Choose an eraser size first.");
        return;
      }
      canvas.setPointerCapture(e.pointerId);
      pointer(e);
    };
    canvas.onpointerup = () => {
      armed = false;
      canvas.classList.remove("armed");
    };
    canvas.onpointermove = (e) => {
      if (canvas.hasPointerCapture(e.pointerId) && !detail) pointer(e);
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
        feedback("Choose a spot on the colony.");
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
          events.push(e);
          r = view = await compute(model, events, e.step);
          clear();
          feedback("Removed " + e.removed + " living cells.");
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
    on("reset", () => {
      if (sending) return;
      revision++;
      paused = true;
      at = null;
      events = [];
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
