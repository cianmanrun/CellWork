import {
  $,
  main,
  link,
  get,
  load,
  copy,
  save,
  render,
  fmt,
  q,
  visualModel,
  generationNumber,
  modelText,
} from "./ui.js";
import { validate } from "./engine.js";
import { reconstruct } from "./compare.js";
import { measure } from "./return-times.js";
import { statusFor, horizon } from "./clip.js";
import { explorer } from "./records.js";
const label = (g, n) =>
  "Gen " + generationNumber(g) + " · #" + String(n).padStart(3, "0");
const plus = (n) => (n === null ? "Not observed" : "+" + fmt(n));
const bound = (n, max) => Math.min(max, Math.max(0, Math.round(n) || 0));
const orange = "#f7931a",
  white = "#f5f3ec";
function drawPlot(c, steps, total, site, at) {
  const ctx = c.getContext("2d"),
    w = c.width,
    h = c.height,
    len = steps.length - 1;
  const x = (i) => 4 + ((w - 8) * i) / Math.max(1, len),
    y = (n) => h - 8 - ((h - 18) * n) / Math.max(1, total);
  ctx.clearRect(0, 0, w, h);
  if (site) {
    ctx.fillStyle = "#252525";
    ctx.fillRect(4, 0, w - 8, h);
    ctx.fillStyle = orange;
    for (let j = 0; j < site.changes.length; j += 2) {
      const l = x(site.changes[j]),
        r = x(site.changes[j + 1] ?? len);
      ctx.fillRect(l, 1, Math.max(2, r - l), h - 2);
    }
  } else {
    ctx.strokeStyle = "#535353";
    ctx.lineWidth = 2;
    ctx.setLineDash([9, 10]);
    ctx.beginPath();
    ctx.moveTo(4, y(total * 0.9));
    ctx.lineTo(w - 4, y(total * 0.9));
    ctx.stroke();
    ctx.setLineDash([]);
    for (const [k, color] of [
      ["returned", orange],
      ["filled", white],
    ]) {
      ctx.strokeStyle = color;
      ctx.lineWidth = 3;
      ctx.beginPath();
      for (const p of steps) ctx.lineTo(x(p.n), y(p[k]));
      ctx.stroke();
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(x(at), y(steps[at][k]), 6, 0, 7);
      ctx.fill();
    }
  }
  ctx.fillStyle = site ? white : "#888";
  ctx.fillRect(x(at) - 1.5, 0, 3, h);
}
export async function recoveryMap() {
  document.title = "CellWork · Recovery map";
  main(`<section id="wall"><div id="rm">
 <div class="wall-head"><div><h1>Recovery map</h1><p>When did each erased pixel first come back?</p></div>
 <div class="wall-controls">${link("/live", "All replays")}<select id="rm-cut" aria-label="Choose a cut" disabled></select></div></div>
 <div id="rm-note" role="status">Reading cut records…</div>
 <div id="rm-study" hidden>
 <div id="rm-board">
 <div><div class="rm-key"><span>Colony replay</span><span id="rm-step"></span></div>
 <canvas id="rm-live" width="480" height="300" aria-label="Original colony with the cut outlined"></canvas></div>
 <div><div class="rm-key"><span>First return</span><span id="rm-size"></span></div>
 <canvas id="rm-grid" width="640" height="640" tabindex="0" aria-label="First return time. Select a pixel or use arrow keys to inspect."></canvas></div>
 <div id="rm-stats"><div class="rm-key">Erased sites</div>
 <dl><div><dt>Alive now</dt><dd id="rm-now"></dd></div><div><dt>Returned at least once</dt><dd id="rm-ever"></dd></div>
 <div><dt>First full frame</dt><dd id="rm-full"></dd></div></dl><div id="rm-outcome"></div></div>
 </div>
 <div class="rm-key rm-legend"><span><i></i>Earlier <i></i>Later <i></i>Still waiting</span><span>Black sites were empty before the cut.</span></div>
 <div id="rm-controls"><button id="rm-play">Play</button><input aria-label="Recovery step" type="range" id="rm-range" min="0" step="1"><output id="rm-at"></output></div>
 <div id="rm-jumps"></div>
 <div class="rm-key"><span><b>Returned at least once</b> &nbsp; Alive now</span><span>90% threshold</span></div>
 <canvas width="1920" height="220" id="rm-plot" aria-label="First returns and current occupancy. Drag to seek."></canvas>
 <div class="rm-key rm-inspect"><strong id="rm-point"></strong><span id="rm-history"></span></div>
 <canvas width="1920" height="24" id="rm-strip" aria-label="Orange intervals show when the selected site was alive"></canvas>
 <p class="rm-tip">Select a square on the map to see when it was alive. Drag either graph to move through the replay.</p>
 <div class="rm-tools"><button id="rm-copy">Copy view</button><button id="rm-save">Export data</button><span id="rm-links"></span></div>
 <div class="wall-note"><h2>What counts as recovery?</h2><p>A pixel can come back and disappear again. Orange counts each erased location once, the first time it lights up. White counts only locations alive at the selected step. Each position tracks a place, not an individual organism.</p>
 <p>Healing requires at least 90% of the erased sites to be alive for three consecutive steps. A full frame requires every site to be alive at once, even for just one step. Neither guarantees permanent survival.</p>
 <p>We reconstruct up to ${fmt(horizon)} steps from impact. After healing, we follow up to 128 additional recorded steps, stopping before the next cut or at the end of the available record. The map uses a logarithmic time scale within this cut. Verify reruns the journal from its seed.</p></div>
 </div></div></section>`);
  const sel = $("#rm-cut"),
    note = $("#rm-note"),
    study = $("#rm-study"),
    grid = $("#rm-grid"),
    range = $("#rm-range"),
    play = $("#rm-play");
  let list;
  try {
    list = (await get("/api/runs")).filter(
      (g) => g.count > 0 && visualModel(g.model),
    );
  } catch {
    note.innerHTML =
      "Could not read the journals. " + link("/live?map=pick", "Try again");
    return;
  }
  const choices = new Map();
  for (const g of list)
    for (let i = g.count; i > 0; i--) {
      const id = g.id + "." + i;
      choices.set(id, { g, seq: i });
      sel.add(new Option(label(g, i), id));
    }
  if (!choices.size) {
    note.textContent = "No cuts recorded yet.";
    return;
  }
  sel.disabled = false;
  let controller,
    timer = 0,
    at = 0,
    focus = 0,
    data,
    studyId;
  const stop = () => {
    clearTimeout(timer);
    timer = 0;
    play.textContent = data && at === data.length ? "Replay" : "Play";
  };
  const sync = () => {
    const url = new URL(location.href);
    url.searchParams.set("map", studyId);
    url.searchParams.set("at", at);
    url.searchParams.set("pixel", focus);
    history.replaceState(null, "", url);
  };
  function paint(n) {
    const { e, box, frames, sites, steps, latest, length } = data;
    at = bound(n, length);
    const f = frames[at + 1],
      s = steps[at],
      selSite = sites[focus];
    range.value = at;
    $("#rm-step").textContent = "Step " + fmt(f.step);
    $("#rm-at").textContent = plus(at) + " / " + fmt(length);
    $("#rm-now").textContent = s.filled + " / " + e.removed;
    $("#rm-ever").textContent = s.returned + " / " + e.removed;
    render($("#rm-live"), f.s, e, null, -1, null, box);
    const c = grid.getContext("2d"),
      w = 640 / e.size;
    c.clearRect(0, 0, 640, 640);
    sites.forEach((p, i) => {
      const x = (i % e.size) * w,
        y = Math.floor(i / e.size) * w;
      const visible = p.first !== null && p.first <= at,
        k = visible ? Math.log1p(p.first) / Math.log1p(latest) : 0;
      c.fillStyle = !p.erased
        ? "#000"
        : visible
          ? "rgb(" +
            [255 - 45 * k, 216 - 150 * k, 141 - 132 * k].join(",") +
            ")"
          : "#303030";
      c.fillRect(x + 2, y + 2, w - 4, w - 4);
      if (!p.erased) {
        c.fillStyle = "#444";
        c.fillRect(x + w / 2 - 2, y + w / 2 - 2, 4, 4);
      }
      if (i === focus) {
        c.lineWidth = 5;
        c.strokeStyle = white;
        c.strokeRect(x + 3, y + 3, w - 6, w - 6);
      }
    });
    const state = selSite.erased
      ? f.s[selSite.offset]
        ? "Alive"
        : "Empty"
      : "Outside sample";
    $("#rm-point").textContent =
      "(" + selSite.x + ", " + selSite.y + ") · " + state;
    $("#rm-history").textContent = selSite.erased
      ? "First return: " +
        plus(selSite.first) +
        " · " +
        Math.ceil(selSite.changes.length / 2) +
        (Math.ceil(selSite.changes.length / 2) === 1
          ? " live interval"
          : " live intervals")
      : "Empty before impact";
    drawPlot($("#rm-plot"), steps, e.removed, null, at);
    drawPlot($("#rm-strip"), steps, e.removed, selSite, at);
    play.textContent = timer ? "Pause" : at === length ? "Replay" : "Play";
  }
  function jump(n) {
    stop();
    paint(n);
    sync();
  }
  function tick() {
    if (at >= data.length) {
      stop();
      sync();
      return;
    }
    timer = setTimeout(tick, Math.min(320, Math.max(24, 12500 / data.length)));
    paint(at + 1);
  }
  play.onclick = () => {
    if (timer) return jump(at);
    if (at === data.length) paint(0);
    tick();
  };
  range.oninput = () => jump(+range.value);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden && timer) jump(at);
  });
  for (const el of [grid, $("#rm-plot"), $("#rm-strip")]) {
    function seek(ev) {
      const r = el.getBoundingClientRect(),
        x = (ev.clientX - r.left) / r.width,
        y = (ev.clientY - r.top) / r.height;
      if (el === grid) {
        const w = data.e.size;
        focus =
          bound(Math.floor(y * w), w - 1) * w + bound(Math.floor(x * w), w - 1);
        paint(at);
        sync();
      } else jump(x * data.length);
    }
    el.onpointerdown = (ev) => {
      el.setPointerCapture(ev.pointerId);
      seek(ev);
    };
    el.onpointermove = (ev) => {
      if (el.hasPointerCapture(ev.pointerId)) seek(ev);
    };
  }
  grid.onkeydown = (ev) => {
    const w = data.e.size,
      delta = { ArrowRight: 1, ArrowLeft: -1, ArrowUp: -w, ArrowDown: w }[
        ev.key
      ];
    if (!delta) return;
    ev.preventDefault();
    focus = bound(focus + delta, w * w - 1);
    paint(at);
    sync();
  };
  $("#rm-copy").onclick = () => {
    sync();
    copy();
  };
  $("#rm-save").onclick = () => {
    const { e, g, steps, sites, end } = data;
    save("cellwork-recovery-" + studyId, {
      version: 1,
      run: g.id,
      generation: generationNumber(g),
      network: g.network,
      model: g.model,
      sha: g.sha,
      cut: e,
      healedAt: end > 0 ? end - e.step : null,
      firstFull: data.full,
      units:
        "Steps relative to impact. Changes alternate alive and empty, starting alive. Null means not observed.",
      steps,
      sites: sites.map(({ offset, ...s }) => s),
    });
  };
  async function open(id, requested, pixel) {
    stop();
    controller?.abort();
    controller = new AbortController();
    const { signal } = controller;
    study.hidden = true;
    data = null;
    studyId = id;
    sel.value = id;
    note.textContent = "Checking the model and reconstructing this cut…";
    const choice = choices.get(id);
    if (!choice) {
      note.textContent = "Cut unavailable. Choose a recorded cut above.";
      return;
    }
    const { g: run, seq } = choice;
    try {
      const [g, model, seeds] = await Promise.all([
        get("/api/runs/" + run.id),
        load(run.model, run.sha),
        get(
          "/api/wall/" +
            run.id +
            "?from=" +
            Math.min(run.count, Math.ceil(seq / 16) * 16),
        ),
      ]);
      if (signal.aborted) return;
      if (
        g.id !== run.id ||
        g.sha !== run.sha ||
        g.network !== run.network ||
        g.model !== run.model ||
        g.count !== g.events.length
      )
        throw Error("journal");
      validate(g.events, g.step);
      delete g.before;
      const e = g.events[seq - 1];
      if (!e || (!seeds[seq] && e.step > 4096)) throw Error("missing");
      const result = await reconstruct(g, e, model, seeds[seq], signal, true);
      if (signal.aborted) return;
      const a = measure(e, result.frames);
      data = { ...result, ...a };
      const heal = result.end > 0 ? result.end - e.step : null;
      const len = result.length;
      note.textContent = [
        label(g, seq),
        modelText(g.model),
        fmt(e.removed) + " erased",
        statusFor(e, result, g),
        result.nextCut
          ? "Stopped before next cut"
          : "Observed through " + plus(len),
      ].join(" · ");
      $("#rm-size").textContent = e.size + " × " + e.size;
      $("#rm-full").textContent = plus(a.full);
      $("#rm-full").classList.toggle("unseen", a.full === null);
      $("#rm-outcome").textContent = !e.removed
        ? "No living sites were erased."
        : heal !== null
          ? a.steps[heal].filled +
            " of " +
            e.removed +
            " sites were alive at healing (" +
            plus(heal) +
            ")."
          : "No confirmed healing in this window.";
      const jumps = $("#rm-jumps");
      jumps.replaceChildren();
      for (const [text, k] of [
        ["Impact", 0],
        ["First return", a.earliest],
        ["Half returned", a.half],
        [
          "All returned",
          a.steps.at(-1).returned === e.removed && e.removed ? a.latest : null,
        ],
        ["Healed", heal],
        ["Full", a.full],
        ["End", len],
      ]
        .filter((x) => x[1] !== null)
        .sort((a, b) => a[1] - b[1])) {
        const b = document.createElement("button");
        b.textContent = text + " " + plus(k);
        b.onclick = () => jump(k);
        jumps.append(b);
      }
      if (
        result.ongoing ||
        (heal !== null &&
          len < heal + 128 &&
          !result.nextCut &&
          g.stop === null)
      ) {
        const b = document.createElement("button");
        b.textContent = "Refresh";
        b.onclick = () => open(id, at, focus);
        jumps.append(b);
      }
      $("#rm-links").innerHTML =
        link("/live?second=" + id, "Second cut") +
        link("/live?compare=" + id, "Compare") +
        link(
          "/generations/" + g.id + "/replay?step=" + e.step + "&event=" + seq,
          "Full replay",
        ) +
        link("/verify?id=" + g.id + "&event=" + seq, "Verify") +
        explorer(e, g.network);
      range.max = len;
      range.disabled = play.disabled = !len;
      focus =
        pixel !== null && pixel !== undefined
          ? bound(+pixel, a.sites.length - 1)
          : Math.max(
              0,
              a.sites.findIndex((s) => s.erased && s.first === a.latest),
            );
      study.hidden = false;
      jump(requested == null ? (heal ?? len) : +requested);
    } catch {
      if (signal.aborted) return;
      study.hidden = true;
      note.textContent = "Could not reconstruct this cut. ";
      const retry = document.createElement("button");
      retry.textContent = "Retry";
      retry.onclick = () => open(id, requested, pixel);
      note.append(retry);
    }
  }
  sel.onchange = () => open(sel.value);
  const pick =
    choices.has("5.3") && choices.get("5.3").g.network === "mainnet-beta"
      ? "5.3"
      : sel.options[0].value;
  await open(
    q.get("map") === "pick" ? pick : q.get("map"),
    q.get("at"),
    q.get("pixel"),
  );
}
