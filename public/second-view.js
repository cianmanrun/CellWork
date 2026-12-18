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
  modelText,
  visualModel,
} from "./ui.js";
import { region } from "./clip.js";
import { delays, horizon } from "./second-cut.js";
import { explorer } from "./records.js";
import { W } from "./engine.js";
const name = (g, n) =>
  "Gen " + generationNumber(g) + " · #" + String(n).padStart(3, "0");
const signed = (n) => (n > 0 ? "+" + n : String(n));
const pane = (letter, text) =>
  `<article><div class="sc-line"><b>${letter} &nbsp; ${text}</b><output></output></div><canvas width="480" height="300" aria-label="${text} colony replay"></canvas><div class="sc-line"><strong></strong><span></span></div></article>`;
const threshold = (n) => (n === null ? "Not reached" : "Step +" + n);
function plot(canvas, base, z, at, total) {
  const ctx = canvas.getContext("2d"),
    w = canvas.width,
    h = canvas.height;
  const x = (i) => 6 + ((w - 12) * i) / horizon,
    y = (v) => h - 8 - ((h - 16) * v) / total;
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = "#110d07";
  ctx.fillRect(x(z.delay), 0, w - x(z.delay), h);
  ctx.setLineDash([8, 10]);
  ctx.lineWidth = 2;
  ctx.strokeStyle = "#555";
  ctx.beginPath();
  ctx.moveTo(0, y(0.9 * total));
  ctx.lineTo(w, y(0.9 * total));
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = "#9c5416";
  ctx.fillRect(x(z.delay) - 1, 0, 2, h);
  ctx.fillStyle = "#888";
  ctx.fillRect(x(at) - 1, 0, 2, h);
  for (const [data, color] of [
    [base, "#f5f3ed"],
    [z.branch, "#f7931a"],
  ]) {
    ctx.strokeStyle = ctx.fillStyle = color;
    ctx.lineWidth = 3;
    ctx.beginPath();
    data.forEach((f, i) => ctx.lineTo(x(i), y(f.filled)));
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x(at), y(data[at].filled), 6, 0, 2 * Math.PI);
    ctx.fill();
  }
}
export async function second() {
  document.title = "CellWork · Second cut";
  main(`<section id="wall"><div id="second">
 <div class="wall-head"><div><h1>Second cut</h1><p>What happens if we erase the same spot twice?</p></div>
 <div class="wall-controls">${link("/live", "All replays")}<select id="sc-cut" aria-label="Source cut" disabled></select></div></div>
 <div id="sc-note" role="status">Reading the source journal…</div>
 <div id="sc-ready" hidden>
 <div id="sc-delays"><span>Repeat after (steps)</span>${delays.map((n) => '<button data-n="' + n + '">+' + n + "</button>").join("")}</div>
 <div class="sc-pair">${pane("A", "One cut") + pane("B", "Two cuts")}</div>
 <div class="sc-line sc-result"><span id="sc-delta"></span><span id="sc-removed"></span><button id="sc-diff" aria-pressed="false">Show differences</button></div>
 <div id="sc-diff-key" hidden>Outlined sites are alive only on that side, within the original erased mask.</div>
 <div id="sc-track"><button id="sc-play">Play</button><input type="range" min="0" max="${horizon}" aria-label="Steps since first impact"><output></output></div>
 <div class="sc-line sc-label"><span>Original sites alive · <strong>A</strong> / <b>B</b></span><span>Dashed line · 90%</span></div>
 <canvas id="sc-graph" width="1920" height="220" aria-label="Occupancy in both branches over 256 steps. Drag to seek."></canvas>
 <div id="sc-marks"></div>
 <div class="sc-line sc-bar"><div><button id="sc-copy">Copy view</button><button id="sc-save">Export trial</button><button id="sc-check">Check file</button><input type="file" accept=".json,application/json" hidden id="sc-file"></div><div id="sc-source"></div></div>
 <div id="sc-check-result" role="status"></div>
 <div class="sc-line sc-head"><h2>Does timing matter?</h2><button id="sc-scan">Test all 7 delays</button></div>
 <p class="sc-explain">Repeat the same cut at seven different times. Each trial starts from the same state and runs for 256 steps after the first cut.</p>
 <div id="sc-table" hidden><div class="sc-row sc-header"><span>Timing</span><span>Erased again</span><span>Threshold</span><span>Mean occupancy</span></div><div id="sc-rows"></div>
 <p class="sc-explain" id="sc-scan-note" role="status"></p></div>
 <div class="wall-note"><h2>How to read this experiment</h2>
 <p>The source cut comes from the public journal. We reconstruct the colony just before that cut, then run two copies of the same neural network in your browser. A receives only the first cut. B repeats the same square once. Both exclude later public cuts. Neither changes the shared colony.</p>
 <p>We count only the sites that were alive immediately before the first cut. The second eraser clears every live cell in the square, including new growth. The threshold is reached when at least 90% of the original sites are alive for three consecutive steps after the last effective cut. Steps are measured from the first cut.</p>
 <p>Mean occupancy averages that share across steps 1–256. An earlier threshold can coexist with a lower average. One case cannot predict what will happen to another wound. A missing threshold means it was not observed within this window.</p>
 <p>Export trial saves both traces, the model and checkpoint hashes, the source event and a SHA-256 digest. Verify checks the source journal. Use Check file to reconstruct the selected trial from its public source and compare the exported traces. Your file stays in this browser. Only the original cut has a transaction.</p></div></div></div></section>`);
  const sel = $("#sc-cut"),
    note = $("#sc-note"),
    body = $("#sc-ready"),
    range = $("#sc-track input"),
    btn = $("#sc-play"),
    graph = $("#sc-graph"),
    scan = $("#sc-scan"),
    ids = new Map();
  let runs;
  try {
    runs = (await get("/api/runs")).filter(
      (g) => g.count > 0 && visualModel(g.model),
    );
  } catch {
    note.innerHTML =
      "Journal unavailable. " + link("/live?second=pick", "Retry");
    return;
  }
  for (const g of runs)
    for (let i = g.count; i > 0; i--) {
      const id = g.id + "." + i;
      ids.set(id, { g, seq: i });
      sel.add(new Option(name(g, i), id));
    }
  if (!ids.size) {
    note.textContent = "This experiment requires a recorded cut.";
    return;
  }
  let diff = q.get("diff") === "1",
    worker,
    seqId = 0,
    at = 0,
    timer = 0,
    run,
    event,
    control,
    base,
    z,
    proof,
    delay,
    dataId,
    rows = new Map(),
    sweeping = false,
    busy = false;
  sel.disabled = false;
  const setNote = () =>
    (note.textContent =
      name(run, event.seq) +
      " · " +
      modelText(run.model) +
      " · " +
      event.removed +
      " erased · Browser experiment · No transaction");
  const sync = () => {
    const u = new URL(location.href);
    if (diff) u.searchParams.set("diff", "1");
    else u.searchParams.delete("diff");
    u.searchParams.set("second", dataId);
    u.searchParams.set("delay", z.delay);
    u.searchParams.set("at", at);
    history.replaceState(null, "", u);
  };
  function stop() {
    clearTimeout(timer);
    timer = 0;
    btn.textContent = at === horizon ? "Replay" : "Play";
  }
  function paint(n) {
    at = Math.max(0, Math.min(horizon, Math.round(n) || 0));
    range.value = at;
    $("#sc-track output").textContent = "+" + at + " / " + horizon;
    const box = { ...region(event), packed: true };
    document.querySelectorAll(".sc-pair article").forEach((node, i) => {
      const f = (i ? z.branch : control)[at];
      const canvas = node.querySelector("canvas");
      render(canvas, f.s, event, null, -1, null, box);
      if (diff) {
        const c = canvas.getContext("2d"),
          other = (i ? control : z.branch)[at].s;
        const scale = canvas.width / box.width;
        c.strokeStyle = "#fff";
        c.lineWidth = 2;
        for (const id of proof.originalSites) {
          const x = (id % W) - box.x,
            y = Math.floor(id / W) - box.y,
            idx = y * box.width + x;
          if (f.s[idx] && !other[idx])
            c.strokeRect(x * scale + 1, y * scale + 1, scale - 2, scale - 2);
        }
      }
      node.querySelector("output").textContent = i
        ? "Repeat +" + z.delay
        : "Control";
      node.querySelector("strong").textContent =
        f.filled + " / " + event.removed + " alive";
      node.querySelector("span").textContent =
        "Threshold · " + threshold(i ? z.healed : base.healed);
    });
    const d = z.branch[at].filled - control[at].filled;
    $("#sc-delta").textContent =
      at < z.delay
        ? "Same state before the repeat"
        : d === 0
          ? "Equal occupancy at +" + at
          : "B has " +
            Math.abs(d) +
            (d < 0 ? " fewer" : " more") +
            " occupied " +
            (Math.abs(d) === 1 ? "site" : "sites") +
            " at +" +
            at;
    $("#sc-removed").textContent =
      "Second cut at +" + z.delay + " · " + z.erased + " erased";
    plot(graph, control, z, at, event.removed);
    btn.textContent = timer ? "Pause" : at === horizon ? "Replay" : "Play";
  }
  const jump = (n) => {
    stop();
    paint(n);
    sync();
  };
  function tick() {
    if (at >= horizon) {
      stop();
      sync();
      return;
    }
    timer = setTimeout(tick, at < z.delay + 4 && at >= z.delay - 4 ? 155 : 48);
    paint(at + 1);
  }
  btn.onclick = () => {
    if (timer) return jump(at);
    if (at === horizon) paint(0);
    tick();
  };
  range.oninput = () => jump(+range.value);
  function seek(ev) {
    const r = graph.getBoundingClientRect();
    jump((horizon * (ev.clientX - r.left)) / r.width);
  }
  graph.onpointerdown = (ev) => {
    graph.setPointerCapture(ev.pointerId);
    seek(ev);
  };
  graph.onpointermove = (ev) => {
    if (graph.hasPointerCapture(ev.pointerId)) seek(ev);
  };
  document.addEventListener("visibilitychange", () => {
    if (document.hidden && timer) jump(at);
  });
  $("#sc-copy").onclick = () => {
    sync();
    copy();
  };
  const msg = $("#sc-check-result");
  $("#sc-diff").onclick = (ev) => {
    diff = !diff;
    ev.currentTarget.setAttribute("aria-pressed", diff);
    ev.currentTarget.textContent = diff
      ? "Hide differences"
      : "Show differences";
    $("#sc-diff-key").hidden = !diff;
    paint(at);
    sync();
  };
  function receipt() {
    return {
      kind: "local-counterfactual",
      run: run.id,
      model: run.model,
      modelSha: run.sha,
      source: event,
      horizon,
      control: base,
      trial: proof,
    };
  }
  $("#sc-save").onclick = () =>
    save("cellwork-second-" + dataId + "-" + z.delay, receipt());
  $("#sc-check").onclick = () => $("#sc-file").click();
  $("#sc-file").onchange = async (ev) => {
    const file = ev.target.files?.[0];
    ev.target.value = "";
    if (!file) return;
    try {
      if (file.size > 524288) throw Error("size");
      const fileData = JSON.parse(await file.text()),
        id = fileData.run + "." + fileData.source.seq,
        d = fileData.trial.delay;
      if (
        fileData.kind !== "local-counterfactual" ||
        !ids.has(id) ||
        !delays.includes(d)
      )
        throw Error("input");
      await open(id, d, d, fileData);
    } catch {
      msg.textContent =
        "Choose an unmodified CellWork second-cut JSON file (up to 512 KB).";
    }
  };
  const mean = (x) =>
    ((x.total * 100) / horizon / event.removed).toFixed(2) + "%";
  function table() {
    const list = $("#sc-rows");
    list.replaceChildren();
    for (const k of [0, ...delays]) {
      const row = k ? rows.get(k) : base;
      const el = document.createElement(k ? "button" : "div");
      el.className = "sc-row";
      el.innerHTML =
        "<span>" +
        (k ? "+" + k : "A") +
        "</span><span>" +
        (k ? (row?.erased ?? "…") : "—") +
        "</span><span>" +
        (row ? (row.healed === null ? "None" : "+" + row.healed) : "…") +
        "</span><span>" +
        (row ? mean(row) : "…") +
        "</span>";
      if (k) {
        el.disabled = !row || sweeping || busy;
        el.setAttribute("aria-pressed", k === z.delay);
        el.onclick = () => choose(k);
      }
      list.append(el);
    }
    $("#sc-scan-note").textContent = sweeping
      ? "Testing delays… " + rows.size + " / 7"
      : "Select a delay to replay it. A is the one-cut control. Timing and threshold use steps since the first cut.";
  }
  function lock(active) {
    busy = active;
    for (const b of document.querySelectorAll("#sc-delays button")) {
      b.disabled = busy || sweeping;
      b.setAttribute("aria-pressed", +b.dataset.n === delay);
    }
    scan.disabled = busy || sweeping;
    if (z && !$("#sc-table").hidden) table();
  }
  function choose(k) {
    if (busy || sweeping) return;
    if (k === z.delay) return jump(k);
    stop();
    msg.textContent = "";
    delay = k;
    lock(true);
    note.textContent = "Running the second cut at +" + k + "…";
    $("#sc-ready").inert = true;
    worker.postMessage({ delay: k, id: ++seqId });
  }
  for (const b of document.querySelectorAll("#sc-delays button"))
    b.onclick = () => choose(+b.dataset.n);
  scan.onclick = () => {
    sweeping = true;
    $("#sc-table").hidden = false;
    lock(false);
    worker.postMessage({ sweep: true });
  };
  function fail() {
    worker?.terminate();
    stop();
    body.hidden = true;
    note.textContent = "Could not replay the source. ";
    const again = document.createElement("button");
    again.textContent = "Retry";
    again.onclick = () => open(dataId, delay);
    note.append(again);
  }
  async function open(id, d = 32, start = null, check = null) {
    msg.textContent = "";
    worker?.terminate();
    stop();
    const ticket = ++seqId;
    dataId = id;
    delay = d;
    sel.value = id;
    body.hidden = true;
    body.inert = false;
    $("#sc-table").hidden = true;
    scan.hidden = false;
    rows.clear();
    sweeping = false;
    z = null;
    lock(true);
    if (!ids.has(id)) {
      note.textContent = "Unknown source. Choose a recorded cut above.";
      return;
    }
    const { g, seq } = ids.get(id);
    note.textContent =
      "Checking the source and running two copies of the model…";
    try {
      const [journal, model, seeds] = await Promise.all([
        get("/api/runs/" + g.id),
        load(g.model, g.sha),
        get(
          "/api/wall/" +
            g.id +
            "?from=" +
            Math.min(g.count, Math.ceil(seq / 16) * 16),
        ),
      ]);
      if (ticket !== seqId) return;
      if (
        journal.id !== g.id ||
        journal.network !== g.network ||
        journal.model !== g.model ||
        journal.sha !== g.sha ||
        journal.events.length !== journal.count
      )
        throw Error("journal");
      run = g;
      event = journal.events[seq - 1];
      delete journal.before;
      if (event.removed === 0) {
        note.textContent =
          "This cut erased no living cells. Choose another cut to measure recovery.";
        return;
      }
      const w = (worker = new Worker(
        new URL("./second-worker.js", import.meta.url),
        { type: "module" },
      ));
      w.onerror = () => {
        if (worker === w) fail();
      };
      w.onmessage = ({ data }) => {
        if (w !== worker || id !== dataId) return;
        if (data.error) return fail();
        if (data.row) {
          rows.set(data.row.delay, data.row);
          table();
          return;
        }
        if (data.complete) {
          sweeping = false;
          scan.hidden = true;
          lock(false);
          return;
        }
        if (data.id !== seqId) return;
        if (data.control) control = data.control;
        z = data.trial;
        proof = data.proof;
        base = data.base;
        const { branch, ...metrics } = z;
        rows.set(z.delay, metrics);
        const marks = $("#sc-marks");
        marks.replaceChildren();
        for (const [txt, t] of [
          ["Impact", 0],
          ["Before repeat", delay - 1],
          ["Repeat", delay],
          ["A threshold", base.healed],
          ["B threshold", z.healed],
          ["End", horizon],
        ]
          .filter((x) => x[1] !== null)
          .sort((a, b) => a[1] - b[1])) {
          const button = document.createElement("button");
          button.textContent = txt + " +" + t;
          button.onclick = () => jump(t);
          marks.append(button);
        }
        $("#sc-source").innerHTML =
          link("/live?map=" + id, "Recovery map") +
          link("/verify?id=" + run.id + "&event=" + seq, "Verify source") +
          explorer(event, g.network);
        if (data.control && check) {
          msg.textContent =
            JSON.stringify(receipt()) === JSON.stringify(check)
              ? "Match · Both traces, source and digest reproduced locally."
              : "Mismatch · The file differs from this reconstruction. Showing the recomputed trial.";
          check = null;
        }
        setNote();
        body.hidden = false;
        body.inert = false;
        lock(false);
        jump(data.control && start !== null ? +start : z.delay);
      };
      w.postMessage({
        init: true,
        id: ticket,
        g: journal,
        model,
        seq,
        seed: seeds[seq],
        delay,
      });
    } catch {
      if (ticket === seqId) fail();
    }
  }
  if (diff) {
    $("#sc-diff").textContent = "Hide differences";
    $("#sc-diff").setAttribute("aria-pressed", "true");
    $("#sc-diff-key").hidden = false;
  }
  sel.onchange = () => open(sel.value, delay);
  const pick =
    ids.has("5.3") && ids.get("5.3").g.network === "mainnet-beta"
      ? "5.3"
      : sel.options[0].value;
  await open(
    q.get("second") === "pick" ? pick : q.get("second"),
    delays.includes(+q.get("delay")) ? +q.get("delay") : 32,
    q.get("at"),
  );
}
