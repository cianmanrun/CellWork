import {
  $,
  main,
  link,
  fmt,
  q,
  get,
  load,
  copy,
  save,
  render,
  generationNumber,
  visualModel,
} from "./ui.js";
import { footprint, horizon, limit } from "./atlas-core.js";
import { W, H, indices, valid } from "./engine.js";
import { explorer } from "./records.js";

const tag = (n) => "#" + String(n).padStart(3, "0");
const coords = (p) => p.x + ", " + p.y;
const pairPane = (id, label) =>
  `<article><div><b>${label}</b><output id="at-${id}-read"></output></div><canvas id="at-${id}" width="480" height="300" aria-label="${label} replay"></canvas><div><span id="at-${id}-sites"></span><strong id="at-${id}-heal"></strong></div></article>`;
const rowButton = (id, label) =>
  '<button id="at-' + id + '">' + label + "</button>";
export async function openAtlas() {
  document.title = "CellWork · Cut atlas";
  main(`<section id="wall"><div id="atlas">
 <div class="wall-head"><div><h1>Cut atlas</h1><p>Where did the colony get hit twice?</p></div>
 <div class="wall-controls">${link("/live", "All replays")}<select id="at-gen" aria-label="Generation and cut range" disabled></select>${rowButton("refresh", "Refresh")}</div></div>
 <div id="at-status" role="status">Reading the cut journal…</div>
 <div id="at-body" hidden>
 <div id="at-metrics"></div>
 <div id="at-layout">
 <div><div class="at-line"><span id="at-mode">Erased sites</span><span>160 × 96</span></div>
 <canvas id="at-grid" width="1600" height="960" tabindex="0" aria-label="Colony before this cut. Select a marked cut, or move the test square with the arrow keys."></canvas>
 <div class="at-line at-legend"><span><i></i>Once</span><span><i></i>Repeated</span><span><i></i>Selected</span><span id="at-coords"></span></div>
 <div id="at-strip" aria-label="Cuts in chronological order"></div></div>
 <aside><div class="at-line"><b id="at-name"></b><div>${rowButton("prev", "Prev")} ${rowButton("next", "Next")}</div></div>
 <div id="at-detail"></div><div id="at-refs"></div>
 <div class="at-test"><h2>Move the cut</h2><p>Keep the size and starting state. Change only the location.</p>
 <div>${rowButton("match", "Match cell count")} ${rowButton("custom", "Pick a spot")}</div>
 <small id="at-help" role="status"></small></div></aside></div>
 <div id="at-result" hidden>
 <div class="at-line"><h2>Same moment, different places</h2>${rowButton("clear", "Back to atlas")}</div>
 <p id="at-summary"></p>
 <div class="at-pair">${pairPane("a", "A · Original position")}${pairPane("b", "B · Moved cut")}</div>
 <div id="at-player">${rowButton("play", "Play")}<input id="at-time" type="range" min="0" max="256" value="0" aria-label="Steps after impact"><output id="at-step"></output></div>
 <div class="at-line"><span>Erased sites alive again (%)</span><span>Dashed line · 90%</span></div>
 <canvas id="at-chart" width="1800" height="245" aria-label="Original and moved occupancy curves"></canvas>
 <div class="at-line"><span class="at-key">A · Original</span><span class="at-key">B · Moved</span><span>+256 steps</span></div>
 <div class="at-tools">${rowButton("export", "Export trial")} ${rowButton("verify", "Check trial file")}<input id="at-file" type="file" accept=".json,application/json" hidden><output id="at-check"></output></div>
 </div>
 <div class="at-tools">${rowButton("copy", "Copy view")} ${rowButton("save", "Export atlas")}<span id="at-bound"></span></div>
 <div class="wall-note"><h2>What counts as a repeat?</h2><p>Each map covers the listed cuts in one generation. A site counts only if it was alive just before it was erased. If it grew back and was erased again, it turns white. Empty parts of a brush never count. The dim background shows the colony just before the selected cut.</p>
 <h2>How is a match chosen?</h2><p>We look for a non-overlapping square of the same size containing exactly as many living sites. We choose the farthest match before running either trial. Ties go to the topmost, then leftmost square. You can also choose a location yourself.</p>
 <p>Both trials use the same saved state and model. They exclude later public cuts. Recovery means at least 90% of each cut’s erased sites were alive for three consecutive steps. A trial ends at +256. A slower repair may still finish later. Matching the count does not match the shape or the surrounding cells.</p>
 <p>These browser experiments cost nothing and do not touch the shared colony. Check a trial by opening its saved view, running it again and selecting the exported JSON. ${link("/methods#locations", "Read the method")}</p></div>
 </div></div></section>`);
  const grid = $("#at-grid"),
    status = $("#at-status"),
    help = $("#at-help"),
    sel = $("#at-gen"),
    root = $("#at-body"),
    result = $("#at-result");
  let gen,
    rows,
    selected,
    raw,
    best,
    proposed,
    mode = false,
    trial,
    worker,
    heat,
    revision = 0,
    pending = 0,
    timer,
    source,
    position;
  const params =
    q.get("atlas") === "pick"
      ? []
      : (q.get("atlas")?.split(".").map(Number) ?? []);
  const say = (text) => {
    status.textContent = text;
    status.hidden = !text;
  };
  const controls = (busy) => {
    for (const b of ["match", "custom"])
      $("#at-" + b).disabled =
        busy || !selected?.removed || (b === "match" && !best);
  };
  controls(true);
  function stop() {
    clearInterval(timer);
    timer = null;
    $("#at-play").textContent = "Play";
  }
  function clear() {
    stop();
    trial = null;
    result.hidden = true;
    mode = false;
    proposed = null;
    position = null;
    $("#at-check").textContent = "";
    $("#at-custom").setAttribute("aria-pressed", "false");
    $("#at-mode").textContent = "Erased sites";
    $(".at-legend").classList.remove("at-moving");
  }
  function url() {
    if (!selected) return;
    const u = new URL(location.href);
    u.search = "";
    u.hash = "";
    u.searchParams.set("atlas", gen.id + "." + selected.seq);
    if (trial) {
      u.searchParams.set("move", position.x + "," + position.y);
      u.searchParams.set("at", $("#at-time").value);
    }
    history.replaceState(null, "", u);
  }
  function draw() {
    if (!raw) return;
    render(grid, raw);
    const c = grid.getContext("2d");
    c.fillStyle = mode ? "#00000040" : "#000000a8";
    c.fillRect(0, 0, 1600, 960);
    if (!mode)
      heat.hits.forEach((count, i) => {
        if (!count) return;
        c.fillStyle = count > 1 ? "#fff8e7" : "#ff941c";
        c.fillRect((i % W) * 10 + 0.5, Math.floor(i / W) * 10 + 0.5, 9, 9);
      });
    function outline(p, color, dashed) {
      c.lineWidth = 3;
      c.strokeStyle = color;
      c.setLineDash(dashed ? [10, 6] : []);
      c.strokeRect(
        p.x * 10 - 2,
        p.y * 10 - 2,
        selected.size * 10 + 4,
        selected.size * 10 + 4,
      );
      c.setLineDash([]);
    }
    outline(selected, "#fff", true);
    if (proposed) outline(proposed, "#ff991c", false);
    $("#at-coords").textContent =
      (mode ? "B " : "A ") + coords(proposed || selected);
  }
  function updateSource(row, direct = false) {
    if (!row) return;
    clear();
    selected = row;
    raw = null;
    best = null;
    controls(true);
    help.textContent = "Checking the saved state…";
    $("#at-name").textContent =
      "Gen " + generationNumber(gen) + " · " + tag(row.seq);
    $("#at-prev").disabled = row === rows[0];
    $("#at-next").disabled = row === rows.at(-1);
    for (const el of $("#at-strip").children)
      el.setAttribute("aria-pressed", String(+el.dataset.seq === row.seq));
    const repeat = row.sites.filter((i) => heat.hits[i] > 1).length;
    const values = [
      ["Step", fmt(row.step)],
      ["Top left", coords(row)],
      ["Brush", row.size + " × " + row.size],
      ["Alive inside", row.removed + " / " + row.size ** 2],
      ["On repeated sites", repeat],
    ];
    $("#at-detail").innerHTML = values
      .map(([a, b]) => "<div><span>" + a + "</span><b>" + b + "</b></div>")
      .join("");
    $("#at-refs").innerHTML =
      link("/live?ripple=" + gen.id + "." + row.seq, "Ripple map") +
        link("/live?map=" + gen.id + "." + row.seq, "Recovery map") +
      link("/live?second=" + gen.id + "." + row.seq, "Second cut") +
      link("/verify?id=" + gen.id + "&event=" + row.seq, "Verify") +
      explorer(row, gen.network);
    grid.getContext("2d").clearRect(0, 0, 1600, 960);
    if (!direct) url();
    worker.postMessage({ action: "select", seq: row.seq, ticket: ++pending });
  }
  function helpDefault() {
    help.textContent = !selected.removed
      ? "This cut hit no living cells. Choose a different cut."
      : best
        ? "Exact match available at " + coords(best) + "."
        : "No separate location has the same live count. Pick another spot.";
  }
  function runAt(p) {
    if (!raw || !selected.removed || !valid({ ...selected, ...p })) return;
    if (p.x === selected.x && p.y === selected.y) {
      help.textContent = "Choose a different position from A.";
      return;
    }
    if (!indices({ ...selected, ...p }).some((i) => raw[i])) {
      help.textContent = "No live cells here. Try another position.";
      return;
    }
    clear();
    $(".at-legend").classList.add("at-moving");
    mode = true;
    proposed = position = p;
    controls(true);
    draw();
    help.textContent = "Running both branches for 256 steps…";
    $("#at-mode").textContent = "A · Original   /   B · Moved";
    worker.postMessage({
      action: "trial",
      ticket: ++pending,
      seq: selected.seq,
      pos: p,
    });
  }
  function chart(t) {
    const canvas = $("#at-chart"),
      c = canvas.getContext("2d"),
      x = (i) => 6 + (1788 * i) / horizon;
    c.clearRect(0, 0, 1800, 245);
    c.strokeStyle = "#747474";
    c.setLineDash([9, 9]);
    c.lineWidth = 2;
    c.strokeRect(0, 30, 1800, 0);
    c.setLineDash([]);
    for (const [k, color] of [
      ["a", "#e7e7e7"],
      ["b", "#ff941c"],
    ]) {
      const r = trial[k],
        y = (i) => 230 - (222 * r.curve[i]) / r.removed;
      c.strokeStyle = c.fillStyle = color;
      c.lineWidth = 4;
      c.beginPath();
      r.curve.forEach((v, i) => c.lineTo(x(i), y(i)));
      c.stroke();
      c.beginPath();
      c.arc(x(t), y(t), 7, 0, Math.PI * 2);
      c.fill();
    }
    c.fillStyle = "#888";
    c.fillRect(x(t), 0, 2, 245);
  }
  function seek(t, write = true) {
    if (!trial) return;
    $("#at-time").value = t;
    $("#at-step").textContent = "+" + t + " / 256";
    for (const k of ["a", "b"]) {
      const r = trial[k];
      render($("#at-" + k), r.frames[t], r.cut, null, -1, null, {
        ...r.box,
        packed: true,
      });
      $("#at-" + k + "-read").textContent =
        r.curve[t] + " / " + r.removed + " alive";
      $("#at-" + k + "-sites").textContent =
        coords(r.cut) + " · " + r.removed + " erased";
      $("#at-" + k + "-heal").textContent = r.extinct
        ? "Extinct"
        : r.healed === null
          ? "Open at +256"
          : "Healed +" + r.healed;
    }
    chart(t);
    if (write) url();
  }
  let deep = true;
  function receive({ data: d }) {
    if (d.ticket !== pending) return;
    if (d.error) {
      clear();
      controls(false);
      help.textContent = "Could not verify this trial.";
      if (!raw) {
        root.hidden = true;
        say("Checkpoint check failed. Refresh to try again.");
      }
      return;
    }
    if (d.rows) {
      rows = d.rows;
      heat = footprint(rows);
      root.hidden = false;
      say("");
      $("#at-metrics").innerHTML = [
        [rows.length, "Cuts"],
        [heat.total, "Cells erased"],
        [heat.distinct, "Distinct sites"],
        [heat.repeat, "Sites hit again"],
      ]
        .map(
          ([n, label]) =>
            "<div><b>" + fmt(n) + "</b><span>" + label + "</span></div>",
        )
        .join("");
      $("#at-bound").textContent =
        tag(rows[0].seq) +
        " – " +
        tag(rows.at(-1).seq) +
        " · Checkpoint hashes checked";
      const strip = $("#at-strip");
      strip.innerHTML = "";
      for (const r of rows) {
        const b = document.createElement("button");
        b.dataset.seq = r.seq;
        b.textContent = tag(r.seq);
        b.onclick = () => updateSource(r);
        strip.append(b);
      }
      const row =
        deep && gen.id === params[0] && rows.find((r) => r.seq === params[1]);
      if (deep && params.length && !row)
        say("Requested cut unavailable. Showing the latest cut in this range.");
      updateSource(row || rows.at(-1), !!row);
      return;
    }
    if (d.raw) {
      raw = d.raw;
      best = d.best;
      controls(false);
      helpDefault();
      draw();
      const launch = deep && gen.id === params[0] && selected.seq === params[1];
      deep = false;
      if (launch && /^\d{1,3},\d{1,3}$/.test(q.get("move") || "")) {
        const [x, y] = q.get("move").split(",").map(Number);
        runAt({ x, y });
      }
      return;
    }
    trial = d;
    controls(false);
    result.hidden = false;
    const { a, b } = d;
    const equal = a.removed === b.removed;
    $("#at-summary").textContent =
      (equal
        ? "Both cuts erased " + a.removed + " cells. "
        : "The cuts erased different numbers of cells. ") +
      (a.healed === null || b.healed === null
        ? "At least one cut did not meet the recovery threshold within 256 steps."
        : a.healed === b.healed
          ? "Both reached the threshold at +" + a.healed + "."
          : "The moved cut healed " +
            Math.abs(b.healed - a.healed) +
            " steps " +
            (b.healed > a.healed ? "later." : "earlier."));
    help.textContent = "Trial complete. Compare the two replays below.";
    const t = Number(q.get("at"));
    seek(source && Number.isInteger(t) && t >= 0 && t <= horizon ? t : 0);
    result.scrollIntoView({ block: "start", behavior: "instant" });
    source = false;
  }
  async function selectRange() {
    const ticket = ++revision;
    worker?.terminate();
    pending++;
    clear();
    root.hidden = true;
    say("Checking cut coordinates and saved states…");
    const [id, first, last] = sel.value.split(":").map(Number);
    try {
      const g = await get("/api/runs/" + id);
      const ref = runs.find((r) => r.id === id);
      if (
        g.id !== id ||
        g.network !== ref.network ||
        g.sha !== ref.sha ||
        g.model !== ref.model ||
        g.count !== g.events.length ||
        last > g.count
      )
        throw Error();
      const model = await load(g.model, g.sha),
        seeds = {};
      for (let end = last; end >= first; end -= 16) {
        if (ticket !== revision) return;
        Object.assign(seeds, await get("/api/wall/" + id + "?from=" + end));
      }
      if (ticket !== revision) return;
      gen = g;
      delete g.before;
      delete g.snapshot;
      worker = new Worker(new URL("./atlas-worker.js", import.meta.url), {
        type: "module",
      });
      worker.onmessage = receive;
      worker.onerror = () => {
        say("Atlas worker stopped. Use Refresh to retry.");
        root.hidden = true;
      };
      worker.postMessage({
        action: "init",
        model,
        g,
        seeds,
        first,
        last,
        ticket: ++pending,
      });
    } catch {
      if (ticket === revision)
        say("Could not load the full range. Refresh to retry.");
    }
  }
  let runs;
  $("#at-refresh").onclick = () => location.reload();
  try {
    runs = (await get("/api/runs")).filter(
      (g) =>
        visualModel(g.model) &&
        g.count > 0 &&
        g.count <= 100000 &&
        Number.isInteger(g.count),
    );
  } catch {
    say("Journal unavailable. Refresh to retry.");
    return;
  }
  if (!runs.length) {
    say("No cuts have been recorded yet.");
    return;
  }
  for (const g of runs) {
    for (
      let first = 1 + limit * Math.floor((g.count - 1) / limit);
      first >= 1;
      first -= limit
    ) {
      const end = Math.min(first + limit - 1, g.count);
      const option = new Option(
        "Generation " +
          generationNumber(g) +
          (g.count > limit ? " · " + tag(first) + "–" + tag(end) : ""),
        [g.id, first, end].join(":"),
      );
      sel.add(option);
      if (g.id === params[0] && params[1] >= first && params[1] <= end)
        option.selected = true;
    }
  }
  source = q.has("move");
  sel.disabled = false;
  sel.onchange = () => {
    deep = source = false;
    selectRange();
  };
  $("#at-prev").onclick = () => updateSource(rows[rows.indexOf(selected) - 1]);
  $("#at-next").onclick = () => updateSource(rows[rows.indexOf(selected) + 1]);
  $("#at-match").onclick = () => {
    source = false;
    runAt(best);
  };
  $("#at-custom").onclick = () => {
    if (mode && !trial) {
      $("#at-clear").click();
      return;
    }
    clear();
    $(".at-legend").classList.add("at-moving");
    mode = true;
    source = false;
    proposed = best || { x: selected.x, y: selected.y };
    $("#at-custom").setAttribute("aria-pressed", "true");
    $("#at-mode").textContent = "Tap the colony to run B";
    help.textContent = "Tap a new spot, or use arrows and Enter. Esc cancels.";
    url();
    draw();
    grid.focus({ preventScroll: true });
    grid.scrollIntoView({ block: "center" });
  };
  $("#at-clear").onclick = () => {
    clear();
    draw();
    url();
    helpDefault();
    grid.scrollIntoView({ block: "center" });
  };
  function clamp(p) {
    return {
      x: Math.min(W - selected.size, Math.max(0, p.x)),
      y: Math.min(H - selected.size, Math.max(0, p.y)),
    };
  }
  function point(ev) {
    const r = grid.getBoundingClientRect();
    return {
      x: Math.floor(((ev.clientX - r.left) * W) / r.width),
      y: Math.floor(((ev.clientY - r.top) * H) / r.height),
    };
  }
  const center = (p) =>
    clamp({ x: p.x - selected.size / 2, y: p.y - selected.size / 2 });
  grid.onpointermove = (ev) => {
    if (mode && !trial && raw && !$("#at-custom").disabled) {
      proposed = center(point(ev));
      draw();
    }
  };
  grid.onclick = (ev) => {
    if (!raw) return;
    const p = point(ev);
    if (mode) {
      if (!$("#at-custom").disabled) runAt(center(p));
      return;
    }
    const candidates = rows.filter(
      (r) =>
        p.x >= r.x && p.y >= r.y && p.x < r.x + r.size && p.y < r.y + r.size,
    );
    if (candidates.length)
      updateSource(
        candidates[(candidates.indexOf(selected) + 1) % candidates.length],
      );
    else help.textContent = "Select a marked square or choose Pick a spot.";
  };
  grid.onkeydown = (ev) => {
    if (!raw) return;
    if (ev.key === "Escape") return $("#at-clear").click();
    if (!mode) {
      if (ev.key === "ArrowLeft" || ev.key === "ArrowRight") {
        ev.preventDefault();
        $(ev.key === "ArrowLeft" ? "#at-prev" : "#at-next").click();
      }
      return;
    }
    if (trial || $("#at-custom").disabled) return;
    if (ev.key === "Enter") return runAt(proposed);
    if (ev.key.startsWith("Arrow")) {
      ev.preventDefault();
      const k = ev.key;
      proposed = clamp({
        x: proposed.x + (k === "ArrowRight") - (k === "ArrowLeft"),
        y: proposed.y + (k === "ArrowDown") - (k === "ArrowUp"),
      });
      draw();
    }
  };
  $("#at-play").onclick = () => {
    if (timer) {
      stop();
      url();
      return;
    }
    if (+$("#at-time").value >= horizon) seek(0);
    $("#at-play").textContent = "Pause";
    timer = setInterval(() => {
      const t = +$("#at-time").value + 1;
      seek(t, false);
      if (t >= horizon) {
        stop();
        url();
      }
    }, 50);
  };
  $("#at-time").oninput = (ev) => {
    stop();
    seek(+ev.target.value, false);
  };
  $("#at-time").onchange = url;
  $("#at-chart").onclick = (e) => {
    stop();
    seek(Math.round((horizon * e.offsetX) / e.currentTarget.clientWidth));
  };
  $("#at-copy").onclick = () => {
    stop();
    url();
    copy();
  };
  $("#at-save").onclick = () =>
    save("cellwork-atlas-" + gen.id + "-" + rows[0].seq, {
      version: 1,
      run: gen.id,
      modelHash: gen.sha,
      width: W,
      height: H,
      siteIndex: "y * width + x",
      rows,
    });
  $("#at-export").onclick = () =>
    save("cellwork-location-" + gen.id + "-" + selected.seq, {
      ...trial.receipt,
    });
  $("#at-verify").onclick = () => $("#at-file").click();
  $("#at-file").onchange = async (ev) => {
    const f = ev.target.files[0];
    ev.target.value = "";
    if (!f) return;
    const msg = $("#at-check"),
      ref = trial;
    try {
      if (f.size > 100000) throw Error();
      const data = JSON.parse(await f.text());
      if (trial !== ref) return;
      if (JSON.stringify(data) !== JSON.stringify(ref.receipt)) throw Error();
      msg.textContent = "Exact match for this trial.";
    } catch {
      msg.textContent = "File does not match the current trial.";
    }
  };
  await selectRange();
}
