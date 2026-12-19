import { logPanel, mountRecords, remember } from "./records.js";
import { elapsed } from "./clock.js";
import { scopeTools } from "./scope.js";
import {
  $,
  modelText,
  generationLabel,
  visualModel,
  archivedStudy,
  all,
  q,
  site,
  isStatic,
  hosted,
  networkLabel,
  bitcoinBlock,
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
import { Colony, indices, W, H, hash } from "./engine.js";
import { wallet, mountWallet } from "./wallet.js";
export async function experiment(shared, id) {
  let runs = [],
    offline = false;
  try {
    if (
      !q.has("local") ||
      shared ||
      !document.documentElement.hasAttribute("data-pages")
    )
      runs = await get("/api/runs");
  } catch {
    offline = true;
  }
  if (
    !shared &&
    !q.has("local") &&
    runs[0]?.network &&
    runs[0].network !== "sandbox"
  )
    shared = true;
  if (offline && (!q.has("local") || id)) shared = true;
  if ((shared || (hosted && !q.has("local"))) && !runs.length)
    return main(
      title(
        "Shared experiment",
        offline
          ? "Cannot reach the shared service."
          : "No shared generation is available yet.",
      ) + link("/", "Retry"),
    );
  let g = shared
    ? await get("/api/runs/" + (id || runs[0].id) + "?resume=1")
    : null;
  if (!visualModel(g?.model || q.get("model"))) return archivedStudy();
  const sandbox = g?.network === "sandbox",
    community = g?.network === "community",
    detail = !!id,
    model = await load(g?.model || q.get("model") || "cw3", g?.sha);
  const mode = !shared
    ? "Local trial"
    : community
      ? "Shared live · Off-chain"
      : sandbox
        ? "Shared sandbox"
        : g.network === "mainnet-beta"
          ? "Solana mainnet"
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
  const badge =
    shared && g.network === "mainnet-beta"
      ? bitcoinBlock(g.model) + " · Solana mainnet"
      : shared
        ? mode
        : "Local trial · No wallet needed";
  const buttonLabel = community
    ? "Erase for all"
    : shared
      ? "Select a spot"
      : "Erase center";
  const strokeLabel = community
    ? "Erase for all"
    : shared && !sandbox
      ? g.config.sponsor
        ? "Review cut"
        : "Review transaction"
      : "Erase selection";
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
  const fields = model.repair
    ? ["Energy", "Signal", "Rest", "Growth", "Stress"]
    : active
      ? ["Energy", "Signal", "Rest"]
      : ["Signal"];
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
    ? "I inscribed a self-healing neural network on <strong>Bitcoin</strong> and gave everyone on <strong>Solana</strong> an eraser."
    : "The public colony uses a model inscribed on Bitcoin and records cuts on Solana. This independent copy does not affect it.";
  const stage = detail
    ? `<h1>${generationLabel(g)}</h1>
       <p>${networkLabel(g.network)} · ${dt(g.started)}</p>
       <p>${g.stop === null ? "This colony is still alive." : g.reason === "extinct" ? "The last cell died." : "This run was closed by the operator."} Pick an event below to see what the colony looked like at that moment.</p>`
    : `<h1>One pixel against <br>the entire internet.</h1>
      <p class="mission">${purpose}</p>
      <p>One orange pixel grows into a colony of cells that can heal itself. Erase a corner and watch the surviving cells try to grow it back.</p>
      <p>What if someone on the other side of the world erases another piece before it heals?${isStatic ? "" : " " + link("/live?second=pick","Try a second cut")}</p>
      <p class="challenge">How long can it survive?</p>${liveChain ? '<p class="chain-links">' + link("/verify?model=" + model.version, "Verify Bitcoin inscription") + link("https://explorer.solana.com/tx/" + encodeURIComponent(g.config.init), "Solana initialization") + "</p>" : ""}`;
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
      <div id="wound" hidden>
        <div class="lenses">${["Before", "Erased", "Now"].map((label, i) => `<figure><canvas width="260" height="260" id="lens${i}" aria-label="${label}"></canvas><figcaption>${label}</figcaption></figure>`).join("")}</div>
        <div class="diagnosis"><output id="regrowth"></output><div id="condition"></div><small id="population"></small><a id="wound-replay">Replay this cut</a>${isStatic ? "" : ' <a id="wound-map">Recovery map</a>'}</div>
      </div>
      <div class="context"><span id="sync"></span>${shared && !detail && g.config?.sponsor ? '<span class="wallet-session"><span id="wallet-account" hidden></span><button id="wallet-connect" class="text" type="button">Connect wallet</button></span>' : ""}<span id="receipt"></span>${!detail && !shared && !isStatic && (runs.length || q.has("local")) ? link("/shared", sandbox || runs[0]?.network === "sandbox" ? "Open shared sandbox" : "Open shared experiment") : ""}</div>
   </div>`;
  main(`<article class="opening">
      <div class="intro">${stage}</div>
      ${playground}
    </article>
    <div class="ticker">
      ${readout("Time alive", "age")}${readout("Living cells", "live")}${readout("Damaging cuts", "damage")}${readout("Healed cuts", "recovery")}
      <div class="result"><small>Last damaging cut</small><output id="recent"></output><span id="outcome"></span></div>
    </div>
    <div id="afterlife"></div>
    ${shared ? logPanel() : ""}
    <section class="story" id="origin">
      <div><h2>It started with a single cell.</h2>
        <p>In 2020, researchers at Google and Tufts University taught a tiny neural network to grow a picture from one cell. During training, they punched holes in the picture. The surviving cells learned to fill them in.</p>
        <p>They called it a <strong>neural cellular automaton</strong>. Each cell sees just eight neighbors. Together, they can rebuild a shape none of them can see.</p>
        <p>${link("https://distill.pub/2020/growing-ca/", "Read the paper")} · ${link("https://davidpreichert.github.io/neural-ca/demo.html", "Try the ladybug experiment")}</p>
      </div>
      <div class="story-copy">
        <h2>What if the whole internet had an eraser?</h2>
        <p>I wondered how long a colony could survive if anyone could erase part of it. ${detail ? "You’re viewing the record of one generation." : community ? "Everyone here sees the same cells. We record each cut in a public log, off-chain." : !shared ? "This copy lives in your browser. Only you can hurt it." : sandbox ? "Everyone on this sandbox shares the same colony." : "Every finalized cut affects the same colony."}</p>
        <dl class="chains">
        <div><dt>Bitcoin</dt><dd>${liveChain ? "The inscription preserves" : "The CW1 inscription preserves"} the network weights, seed cell and growth rules. Your browser and the shared server run the model.</dd></div>
        <div><dt>Solana</dt><dd>${liveChain ? "We record" : "The public mainnet experiment records"} each cut’s location, size, timing and order so anyone can replay the damage.${liveChain && g.config.sponsor ? " CellWork pays the network fee. Your signature authorizes one cut." : ""}</dd></div>
        </dl>
      </div>
    </section>
    <section class="inherit" id="inherit">
      <div><small>THE NEXT GENERATION</small><h2>If we killed it yesterday, would the same trick work today?</h2></div>
      <div><p>When the last cell dies, that generation ends. Rewind a few seconds. Did the final cut kill it, or was it already too late?</p>
      <p>We can train the next model on the damaged cells just before they died. Then we can replay the same cuts on both generations, in the same order, and test new cuts neither has seen.</p>
      <p>${link("/generations#assay", "Try two cuts side by side")} · ${link("/training", "Read the training record")}</p></div>
    </section>
    <section class="journal">
      <div class="row"><h2>Did it grow back?</h2><div class="controls">${btn("back", "Back to live") + btn("replay", "Open replay") + btn("download", "Download run data", "text")}</div></div>
      <p>${rule} If the last cell dies, the colony cannot grow back.${isStatic ? "" : " " + link("/live?atlas=pick", "Explore the cut atlas") + " · " + link("/live?ripple=pick", "Ripple map")}</p>
      <div class="history">
        <div><div class="plot">${timeline}</div>
          <div class="row"><small>Living cells over time · Orange lines mark cuts</small><output id="bounds"></output></div>
          <p class="scrub">Drag the timeline to revisit a moment in this run.</p>
        </div>
        <div class="log"><div class="rail-title">Event log<small>Select a step to revisit it</small></div><div id="activity"></div></div>
      </div>
      ${shared ? "" : '<div id="events"></div>'}<div id="beforeAfter"  class="pair" hidden></div>

    </section>
    <section class="inspection">
      <div class="cell-intro">
        <h2>Inside a cell</h2>
        <p>No cell can see the whole colony. Each one reads its own state and its eight neighbors, then uses the same tiny neural network to decide what to do next. Together they form a <strong>neural cellular automaton</strong>.</p>
        <p>${model.repair ? "Explore Growth to see energy collecting at empty sites. Stress shows where surviving cells have been strained by damage." : active ? "Switch views to see where cells have energy, where a signal is moving, or which cells need time to recover." : "This earlier model keeps the strongest signal it receives. It can eventually stop changing."}</p>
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
        <dl>${stat("Model", modelText(model.version)) + stat("Generation", g ? generationLabel(g).split(" ")[1] : "Local trial") + stat("Time per step", (shared && !sandbox && !community ? "≈ " : "") + tickMs + " ms") + stat("First cell", "(80, 48)") + stat("Grid size", "160 × 96") + stat("Selection", "", "selected")}</dl>
        <dl>${stat("Network layers", model.repair ? "4 → 12 → 2 + 7 → 12 → 1" : model.shape ? "4 → 12 → 2 + shape" : active ? "4 → 12 → 2" : "3 → 5 → 1") + stat("Cell data", (model.shape ? 5 : fields.length) + " × uint8") + stat("Neighbors", "8") + stat("Cells changed", "", "changes") + stat(active ? "Firing cells" : "Area covered", "", "signal") + stat("Model SHA-256", `<button id="fingerprint" class="text" title="Copy model SHA-256">${checksum.slice(0, 8)}…${checksum.slice(-6)}</button>`)}</dl>
      </div>
      <div class="resources">${link("/methods", "How it works")}${link("/generations#compare-models", "Compare models")}${link("/verify" + (g ? "?id=" + g.id : ""), "Verify a run")}${link("/engine.js", "Simulation source")}</div>
    </section>`);
  const recordView = shared ? mountRecords(url, !detail && liveChain ? runs : []) : null;
  if (["#cuts", "#origin", "#inherit"].includes(location.hash))
    $(location.hash)?.scrollIntoView();
  if (location.hash === "#experiment")
    $("#experiment").scrollIntoView({ block: "center" });
  on("fingerprint", () => copy(checksum, "Model hash copied"));
  if (!shared) {
    $("#step").title = $("#step").ariaLabel = "Single step";
    $("#reset").title = $("#reset").ariaLabel = "Reset to seed";
  }

  let lastLocalCut = null,
    slowUntil = -1,
    nextTick = 0,
    focusCut = null;
  function lens(i, source, cut) {
    const side = cut.size + 8,
      ctx = $("#lens" + i).getContext("2d");
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, 260, 260);
    ctx.drawImage(
      source,
      (cut.x - 4) * 10,
      (cut.y - 4) * 10,
      side * 10,
      side * 10,
      0,
      0,
      260,
      260,
    );
  }
  function report() {
    const cut = focusCut,
      h = view.hits.at(-1);
    $("#wound").hidden = !cut || !h || cut.seq !== h.seq || at !== null;
    if ($("#wound").hidden) return;
    lens(2, canvas, cut);
    const coreLost =
      active && !view.s.subarray(0, W * H).some((v) => v >= model.meristem);
    set("regrowth", h.filled + " / " + h.removed + " spots filled");
    set(
      "condition",
      !view.live
        ? "Extinct. No cells remain."
        : coreLost
          ? "The energy core is gone. Even if the gap closes, the colony will die."
          : h.end > 0
            ? "The wound healed. The colony is still alive."
            : "Living neighbors can grow into the gap.",
    );
    set(
      "population",
      fmt(cut.beforeCount) + " before · " + fmt(view.live) + " alive now",
    );
  }
  const canvas = $("#grid"),
    feedback = (s, persist = false) => {
      clearTimeout(feedback.timer);
      set("feedback", s);
      if (s && !persist)
        feedback.timer = setTimeout(() => set("feedback", ""), 5000);
    };
  const walletStatus = $("#wallet-connect") ? mountWallet(g, feedback) : null;
  let plotVisible = true;
  new IntersectionObserver(
    ([entry]) => {
      plotVisible = entry.isIntersecting;
      if (plotVisible) chart(r, events, view.step);
    },
    { rootMargin: "120px" },
  ).observe($("#chart"));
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
    render(canvas, view.s, null, null, -1, tools.probe);
    report();
    const mark =
      rect ||
      canvas.hover ||
      (focusCut && at === null && view.live && view.step - focusCut.step <= 14
        ? focusCut
        : null);
    if (mark) {
      const ctx = canvas.getContext("2d");
      ctx.save();
      ctx.strokeStyle = mark === focusCut ? "#f7931a" : "white";
      ctx.lineWidth = 3;
      ctx.setLineDash([9, 6]);
      ctx.strokeRect(mark.x * 10, mark.y * 10, mark.size * 10, mark.size * 10);
      ctx.restore();
    }
    $("#extinct").hidden = !!view.live;
    if(liveChain && g.stop !== null && g.reason === "extinct" && !$("#death-summary")) {
      import("./extinction.js").then(({showEnd})=>showEnd(g,model)).catch(()=>{});
    }
    if(liveChain && g.reason==="extinct" && !detail && !$("#end-links")){
      $(".instruments").insertAdjacentHTML("beforeend",'<div id="end-links" class="controls">'+link("#death-summary","Death report")+link("/live?run="+g.id,"Cut replays")+link("/verify?id="+g.id,"Verify")+"</div>")
    }
    if (liveChain && g.stop !== null && $(".wallet-session")) $(".wallet-session").hidden = true;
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
            (liveChain && g.config.sponsor
              ? " · CellWork pays the network fee. You pay 0 SOL."
              : " · Tap to move.")
          : "No cells here. Choose part of the colony."
        : detail
          ? mode
          : at !== null
            ? "Reviewing history"
            : view.live
              ? paused && !shared
                ? "Paused. Press play to see the colony grow."
                : community
                  ? "Erase the edge, or tap a different spot. Everyone will see this cut."
                  : shared
                    ? liveChain && g.config.sponsor
                      ? "Choose a spot. CellWork pays the network fee. You pay 0 SOL."
                      : "Choose a spot, then confirm your cut."
                    : view.step < slowUntil
                      ? "Slow motion · Each step runs the same network."
                      : "Erase the center, or tap the colony to choose a spot."
              : "No living cells",
    );
    if ((community || liveChain) && !detail && at === null) {
      if (!view.live)
        set(
          "fig",
          liveChain
            ? generationLabel(g)+" ended. "+(detail?"Watch the final steps or inspect the death report.":"Waiting for Generation "+(g.id-2)+" to be confirmed on Solana. This page updates automatically.")
            : "This generation ended. A new colony starts after a minute with the same weights.",
        );
      else if (!connected)
        set(
          "fig",
          g.synced
            ? "Reconnecting to the shared record…"
            : "Catching up on missed steps…",
        );
      else if (view.step < g.config.open)
        set(
          "fig",
          "Growing from one cell. The eraser opens at step " +
            g.config.open +
            ".",
        );
    }
    if (!detail) {
      set("erase", sending ? "Working…" : rect ? strokeLabel : buttonLabel);
      $(".toolrack").hidden = at !== null || !view.live || g?.stop != null;
      $("#erase").hidden = at !== null || !view.live || g?.stop != null;
      $("#clear").disabled = sending;
      $("#erase").disabled =
        !!walletStatus?.(sending) ||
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
    recordView?.(g, r);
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
      liveChain ? badge : !view.live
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
    tools.update(view.history && at === null ? view : r, events);
    $("#resume-run").hidden = at === null;

    if (!shared) {
      $("#pause").disabled = at !== null || !r.live;
      $("#step").disabled = at !== null || !r.live;
    }
    set("bounds", "0 — " + stepText(r.step));
    set("live", fmt(view.live));
    set(
      "position",
      (community ? "Gen " + g.id + " · " : "") + stepText(view.step),
    );
    $("#restart").hidden = !!view.live || shared || at !== null;
    const seconds =
      (g ? elapsed(g.config, view.step) : view.step * tickMs) / 1000;
    const duration =
      seconds < 1000
        ? seconds.toFixed(2) + " s"
        : seconds < 86400
          ? new Date(seconds * 1000).toISOString().slice(11, 19)
          : Math.floor(seconds / 86400) +
            "d " +
            Math.floor((seconds / 3600) % 24) +
            "h";
    set("age", (shared && !sandbox && !community ? "≈" : "") + duration);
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
    if (shared && !sandbox && !community && !detail) {
      const pending = JSON.parse(
        localStorage.getItem("cellwork-pending") || "null",
      );
      const tx = pending?.sig || localStorage.getItem("cellwork-last-" + g.id);
      if (tx) {
        const found = events.find((e) => e.tx === tx);
        if (found) remember(tx);
        $("#receipt").innerHTML =
          link(
            "https://explorer.solana.com/tx/" +
              encodeURIComponent(tx) +
              (liveChain ? "" : "?cluster=" + encodeURIComponent(g.network)),
            "View receipt",
          ) + (found ? " · " + link(url(found), stepText(found.step)) : "");
      }
    }
    if (shared)
      set(
        "sync",
        connected
          ? community
            ? "Shared · Synced"
            : (liveChain ? generationLabel(g) + (g.stop===null?" · Live":" · Extinct") : networkLabel(g.network)) + " · Synchronized"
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
    if (!community || plotVisible) chart(r, events, view.step);
    preview();
  }
  function list(pair) {
    const cut = events.findLast((e) => e.removed);
    const figures = $("#beforeAfter");
    figures.hidden = !cut;
    if (cut) {
      if (!pair && g?.before) {
        const before = new Colony(
          model,
          Uint8Array.from(atob(g.before), (c) => c.charCodeAt(0)),
        );
        const after = new Colony(model, before.s);
        if (after.erase(indices(cut)) === cut.removed) pair = [before, after];
      }
      figures.innerHTML =
        "<figure>" +
        grid("before") +
        cap(2, "Before the cut", "#" + cut.seq) +
        "</figure><figure>" +
        grid("after") +
        cap(3, "After the cut", "−" + cut.removed) +
        "</figure>";
      (pair
        ? Promise.resolve(pair)
        : Promise.all([
            compute(model, events.slice(0, cut.seq - 1), cut.step),
            compute(model, events.slice(0, cut.seq), cut.step),
          ])
      ).then(([a, b]) => {
        if (cut === events.findLast((e) => e.removed)) {
          render($("#before"), a.s);
          render($("#after"), b.s);
          focusCut = { ...cut, beforeCount: a.live };
          $("#wound-replay").href = site(url(cut, cut.step));
          if ($("#wound-map")) $("#wound-map").href = site("/live?map="+g.id+"."+cut.seq);
          lens(0, $("#before"), cut);
          lens(1, $("#after"), cut);
          preview();
        }
      });
    }
    if (!shared)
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
          if (rect)
            select(
              rect.x + (rect.size - size) / 2,
              rect.y + (rect.size - size) / 2,
            );
          else feedback("");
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
        // Default public cuts to the flank. Center cuts can destroy the core.
        let best = Infinity,
          target;
        for (let i = 0; i < W * H; i++) {
          if (!view.s[i]) continue;
          const distance =
            ((i % W) - (community || (shared && !sandbox) ? 0.64 : 0.5) * W) **
              2 +
            (Math.floor(i / W) - 0.5 * H) ** 2;
          if (distance < best) {
            target = i;
            best = distance;
          }
        }
        if (target !== undefined)
          select((target % W) - size / 2, Math.floor(target / W) - size / 2);
        if (!rect || (shared && !community)) return;
      }
      sending = true;
      poll++;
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
          if (sandbox || community) {
            const receipt = await get("/api/stroke", payload);
            if (receipt?.id === payload.id) remember(payload.id);
          } else if (!(await wallet(g, payload, feedback))) return;
          clear();
          await refresh();
          if (community && events.some((x) => x.id === payload.id))
            feedback(
              "Shared cut #" +
                payload.seq +
                " · " +
                events[payload.seq - 1].removed +
                " cells erased.",
            );
        } else {
          e.removed = indices(e).filter((i) => r.s[i]).length;
          const before = r;
          const updated = events.concat(e);
          r = view = await compute(model, updated, e.step);
          events = updated;
          slowUntil = e.step + 12;
          nextTick = performance.now() + tickMs * 6;
          lastLocalCut = e.seq;
          clear();
          feedback(
            e.removed +
              (e.removed === 1 ? " cell erased." : " cells erased.") +
              (r.live
                ? paused
                  ? " Press play to watch."
                  : " Slow motion · 1/6 speed."
                : " The colony died."),
          );
          list([before, r]);
        }
      } catch (err) {
        if (community) await refresh();
        feedback(
          community &&
            /^(Wait |Please wait|Choose |Refresh |Journal )/.test(err.message)
            ? err.message
            : "Not applied or pending. Check the record before retrying.",
        );
      } finally {
        sending = false;
        paint();
      }
    });
  } else {
    on("copy", () => copy());
    on("start", () => (location.href = site(url(null, 0))));
  }
  // Buffer only steps computed by the worker between verified checkpoints.
  // No extrapolation during outages. Keep a small reserve for network jitter.
  let queue = [],
    frameRequest = 0,
    due = 0;
  function flushFrames() {
    cancelAnimationFrame(frameRequest);
    frameRequest = 0;
    queue = [];
    due = 0;
  }
  function playFrames(time) {
    frameRequest = 0;
    if (!connected || document.hidden || at !== null || !queue.length) {
      flushFrames();
      return;
    }
    if (time >= due) {
      view = queue.shift();
      const latest = events.at(-1);
      const examining =
        latest && view.step >= latest.step && view.step - latest.step < 9;
      const delay = liveChain
        ? tickMs * Math.max(0.55, Math.min(1, 1 - (queue.length - 2) * 0.045))
        : examining
          ? 190
          : tickMs *
            Math.min(1.24, Math.max(0.66, 1 + (14 - queue.length) * 0.017));
      due = Math.max(due || time, time - 24) + delay;
      paint();
    }
    if (queue.length) frameRequest = requestAnimationFrame(playFrames);
  }
  function display(next, changed) {
    const frames = next.frames ?? [];
    delete next.frames;
    if (
      (!community && !liveChain) ||
      !connected ||
      !next.live ||
      paused ||
      g.stop !== null ||
      document.hidden ||
      (next.step - view.step > 1 && !frames.length && !queue.length) ||
      next.step - view.step > (liveChain ? 16 : 85)
    ) {
      flushFrames();
      view = next;
      return;
    }
    if (changed) flushFrames();
    const lower = Math.max(view.step + 1, events.at(-1)?.step ?? 0);
    for (const frame of frames) {
      if (frame.step >= lower) queue.push(frame);
    }
    if (next.step >= lower && (!queue.length || queue.at(-1).step < next.step))
      queue.push(next);
    else if (changed) view = next;
    if (queue.length && !frameRequest) {
      due = 0;
      frameRequest = requestAnimationFrame(playFrames);
    }
  }
  document.addEventListener("visibilitychange", () => {
    if (!community && !liveChain) return;
    if (document.hidden) flushFrames();
    else if (at === null && !sending && !busy && g.stop === null) refresh();
  });
  let revision = 0,
    poll = 0;
  let resumeNeeded = false;
  function markStale() {
    if (!shared || g.stop !== null || !connected) return;
    connected = false;
    flushFrames();
    paint();
  }
  if (shared) {
    window.addEventListener("offline", markStale);
    window.addEventListener("online", () => {
      if (!document.hidden && !busy && !sending && g.stop === null) refresh();
    });
    setInterval(() => {
      if (!document.hidden && !sending && Date.now() - last > 8000) markStale();
    }, 1500);
  }
  async function refresh() {
    const token = ++poll;
    try {
      const resume = resumeNeeded || Date.now() - last > 30000;
      const update = await get("/api/runs/" + g.id + (resume ? "?resume=1" : "?from=" + events.length));
      if (token !== poll) return;
      if (update.id !== g.id || update.network !== g.network || update.sha !== g.sha ||
          update.config?.state !== g.config?.state || update.step < g.step)
        throw Error("Unexpected journal");
      if (!resume) update.events = events.concat(update.events);
      else if (JSON.stringify(update.events.slice(0,events.length)) !== JSON.stringify(events))
        throw Error("Changed journal prefix");
      const next = await checked(update, model, true),
        changed = events.length !== update.events.length;
      if (token !== poll) return;
      resumeNeeded = false;
      g = update;
      r = next;
      events = g.events;
      connected = g.synced;
      if (connected && (next.step > view.step || update.stop !== null || at !== null || !liveChain)) last = Date.now();
      if (liveChain && Date.now() - last > 8000) connected = false;
      if (at === null) display(next, changed);
      if (changed) {
        list();
        if (rect) {
          clear();
          feedback("The record changed. Select again.");
        }
      }
    } catch (error) {
      if (token === poll) {
        if (error.message === "checkpoint needed") resumeNeeded = true;
        connected = false;
        flushFrames();
      }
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
      focusCut = null;
      slowUntil = -1;
      nextTick = 0;
      r = view = seedView;
      clear();
      paint();
      list();
    });
    setInterval(() => {
      if (!paused && !document.hidden && performance.now() >= nextTick) {
        if (r.step < slowUntil) nextTick = performance.now() + tickMs * 6;
        advance();
      }
    }, tickMs);
  } else if (g.stop === null || !detail)
    setInterval(
      async () => {
        if (!busy && !sending && !document.hidden) {
          busy = true;
          try {
            if (g.stop !== null && !detail) {
              if (
                at === null &&
                (liveChain || g.reason === "closed" ||
                  Date.now() - g.started - elapsed(g.config, g.stop) > 60000)
              ) {
                const [latest] = await get("/api/runs");
                if (latest.id !== g.id) location.reload();
              }
            } else await refresh();
          } catch {
            connected = false;
            paint();
          } finally {
            busy = false;
          }
        }
      },
      g.stop !== null && liveChain ? 8000 : community ? 1400 : 1100,
    );
  $("#timeline").oninput = async (e) => {
    flushFrames();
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
    flushFrames();
    at = null;
    view = r;
    paint();
  });
  on("replay", () => (location.href = site(url(events.at(-1), view.step))));
  on("download", async () => {
    const state = r,
      log = events.slice(),
      a = g ? state : await compute(model, log, state.step, 0, true);
    save("CellWork-" + (g?.id || "local"), {
      ...(g
        ? { ...g, snapshot: undefined, before: undefined }
        : {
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
