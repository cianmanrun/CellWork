import {
  $,
  main,
  fmt,
  link,
  copy,
  save,
  get,
  load,
  render,
  q,
  modelText,
  generationNumber,
  visualModel,
} from "./ui.js";
import { validate } from "./engine.js";
import { region, speed, statusFor } from "./clip.js";

import { shortAddress } from "./attribution.js";
import { explorer } from "./records.js";

const cutName = (n) => "#" + String(n).padStart(3, "0");
const key = (g, n) => g.id + "." + n;
const name = (g, n) => "Gen " + generationNumber(g) + " · " + cutName(n);
const pane = (side) => `<div class="pair-view">
<div class="pair-picker"><b>${side}</b><select aria-label="Cut ${side}"></select><span class="cw-id"></span></div>
<div class="wall-scope"><canvas width="480" height="300" role="img" aria-label="Neighborhood of cut ${side}"></canvas>
<span class="phase"></span><span class="frame"></span></div>
<div class="readings"><strong></strong><span></span></div><div class="sources"></div><div class="credit"></div></div>`;

export function reconstruct(g, e, model, seed, signal, follow = false) {
  return new Promise((resolve, reject) => {
    if (signal.aborted) return reject(Error("canceled"));
    const worker = new Worker(new URL("./wall-worker.js", import.meta.url), {
      type: "module",
    });
    const stop = () => {
      worker.terminate();
      signal.removeEventListener("abort", fail);
    };
    const fail = () => {
      stop();
      reject(Error("replay"));
    };
    signal.addEventListener("abort", fail, { once: true });
    worker.onerror = fail;
    worker.onmessage = ({ data }) => {
      if (data.error) return fail();
      stop();
      resolve({
        ...data,
        g,
        e,
        box: { ...region(e), packed: true },
        length: data.frames.length - 2,
      });
    };
    worker.postMessage({
      g,
      model,
      follow,
      seqs: [e.seq],
      seeds: { [e.seq]: seed },
    });
  });
}

function plot(items, max) {
  const c = $("#repair-plot"),
    w = c.width,
    h = c.height,
    ctx = c.getContext("2d");
  ctx.clearRect(0, 0, w, h);
  const y = (value) => h - 5 - value * (h - 10),
    x = (i) => 3 + ((w - 6) * i) / Math.max(1, max);
  ctx.lineWidth = 2;
  ctx.strokeStyle = "#666";
  ctx.setLineDash([7, 8]);
  ctx.beginPath();
  ctx.moveTo(0, y(0.9));
  ctx.lineTo(w, y(0.9));
  ctx.stroke();
  ctx.setLineDash([]);
  items.forEach(({ frames, e }, idx) => {
    if (!e.removed) return;
    ctx.strokeStyle = idx ? "#eee" : "#f7931a";
    ctx.lineWidth = 4;
    ctx.beginPath();
    frames
      .slice(1)
      .forEach((f, i) => ctx.lineTo(x(i), y(f.filled / e.removed)));
    ctx.stroke();
    ctx.fillStyle = ctx.strokeStyle;
    ctx.beginPath();
    ctx.arc(
      x(frames.length - 2),
      y(frames.at(-1).filled / e.removed),
      5,
      0,
      Math.PI * 2,
    );
    ctx.fill();
  });
}

export async function compare() {
  main(`<div id="wall"><div class="wall-head"><div><h1>Compare cuts</h1>
  <p>Two wounds, one clock. Step zero is the moment of each cut.</p></div>
  <div class="wall-controls">${link("/live", "All replays")}<button id="copy-pair" disabled>Copy link</button></div></div>
  <div id="compare-note" role="status">Reading the journals…</div>
  <div class="pair-views" hidden>${pane("A")}${pane("B")}</div>
  <div id="compare-result" hidden>
  <div class="wall-transport"><button id="t-play">Play</button><input id="t-step" type="range" min="-1" aria-label="Steps after impact"><output id="t-label" for="t-step"></output></div>
  <div class="pair-actions"><div id="targets"></div><button id="export-pair">Export data</button></div>
  <div class="curve-title"><h2>Recovery by step</h2><span>90% threshold</span></div>
  <div class="curve"><canvas id="repair-plot" width="1800" height="220" role="img" aria-label="Fraction of erased sites alive at each step, orange for A and white for B"></canvas><i></i></div>
  <div class="axis"><span>Impact</span><span id="t-end"></span></div>
  <div class="wall-note"><h2>Reading the comparison</h2>
  <p>Each line tracks the share of erased cells that are alive again. Healing requires at least 90% for three consecutive steps. Each view holds its last recorded frame when its line ends. An overlapping cut interrupts the measurement.</p>
  <p>The two clips start from separate states. Their recovery times describe those particular wounds. Size alone cannot explain the difference. Use Verify to check either journal from the original seed.</p></div></div></div>`);
  const note = $("#compare-note"),
    views = $(".pair-views"),
    controls = $("#compare-result"),
    panes = [...views.children],
    selectors = panes.map((p) => p.querySelector("select")),
    slider = $("#t-step"),
    play = $("#t-play"),
    share = $("#copy-pair");
  const retry = (message) => {
    note.textContent = message + " ";
    const b = document.createElement("button");
    b.textContent = "Retry";
    b.onclick = () => location.reload();
    note.append(b);
  };
  let runs;
  try {
    runs = (await get("/api/runs")).filter(
      (g) => visualModel(g.model) && g.count > 0,
    );
  } catch {
    return retry("Could not read the journals.");
  }
  const choices = new Map();
  for (const run of runs)
    for (let i = run.count; i > 0; i--)
      choices.set(key(run, i), { run, seq: i });
  if (choices.size < 2) {
    note.textContent = "Two recorded cuts are needed for a comparison.";
    return;
  }
  const requested = q.get("compare").split(",");
  // The first published long/short recovery study, only when both records exist.
  const featured = ["5.3", "5.10"];
  const available = [...choices.keys()];
  const fallback = featured.every(
    (k) => choices.get(k)?.run.network === "mainnet-beta",
  )
    ? featured
    : available;
  let pair = q.get("compare") === "pair" ? fallback.slice(0, 2) : requested;
  if (pair.length === 1) pair.push(fallback.find((k) => k !== pair[0]));
  if (
    pair.length !== 2 ||
    pair[0] === pair[1] ||
    !pair.every((k) => choices.has(k))
  ) {
    note.innerHTML =
      "That pair is unavailable. " +
      link("/live?compare=pair", "Open a different pair");
    return;
  }
  for (const [i, select] of selectors.entries()) {
    for (const [id, { run, seq }] of choices)
      select.add(new Option(name(run, seq), id));
    select.value = pair[i];
  }
  views.hidden = false;
  const cache = new Map();
  let timer = 0,
    controller,
    items,
    max,
    step;
  function stop() {
    clearTimeout(timer);
    timer = 0;
    play.textContent = step === max ? "Replay" : "Play";
  }
  function sync() {
    const url = new URL(location.href);
    url.searchParams.set("compare", pair.join(","));
    url.searchParams.set("at", step);
    history.replaceState(null, "", url.href.replace("%2C", ","));
  }
  function paint(n) {
    step = Math.max(-1, Math.min(max, n));
    slider.value = step;
    $("#t-label").textContent =
      step < 0 ? "Before" : "+" + fmt(step) + " / " + fmt(max);
    $(".curve i").style.left =
      (100 * Math.max(0, step)) / Math.max(1, max) + "%";
    items.forEach(({ frames, length, box, e }, i) => {
      const node = panes[i],
        f = frames[Math.min(length, step) + 1];
      render(node.querySelector("canvas"), f.s, e, null, -1, null, box);
      node.querySelector(".phase").textContent =
        step < 0
          ? "Before"
          : step === 0
            ? "Erased"
            : step > length
              ? "Held at +" + length
              : "+" + step;
      node.querySelector(".frame").textContent = "Step " + fmt(f.step);
      node.querySelector(".readings strong").textContent =
        step < 0
          ? fmt(e.removed) + " cells at risk"
          : !e.removed
            ? "No cells erased"
            : f.filled + " / " + e.removed + " filled";
    });
    play.textContent = timer ? "Pause" : step === max ? "Replay" : "Play";
  }
  function run(n) {
    if (n >= max) {
      stop();
      paint(max);
      sync();
      return;
    }
    timer = setTimeout(
      () => run(n + 1),
      n < 1 ? 650 : n < 6 ? 170 : speed(max),
    );
    paint(n);
  }
  const jump = (n) => {
    stop();
    paint(n);
    sync();
  };
  play.onclick = () => (timer ? jump(step) : run(step >= max ? -1 : step));
  slider.oninput = () => {
    stop();
    paint(+slider.value);
  };
  slider.onchange = sync;
  const graph = $("#repair-plot");
  const seek = (event) => {
    const { left, width } = graph.getBoundingClientRect();
    stop();
    paint(Math.max(0, Math.round((max * (event.clientX - left)) / width)));
  };
  graph.onpointerdown = (event) => {
    graph.setPointerCapture(event.pointerId);
    seek(event);
  };
  graph.onpointermove = (event) => {
    if (graph.hasPointerCapture(event.pointerId)) seek(event);
  };
  graph.onlostpointercapture = sync;
  graph.title = "Drag to inspect a step";
  share.onclick = () => {
    sync();
    copy();
  };
  document.addEventListener("visibilitychange", () => {
    if (document.hidden && timer) jump(step);
  });

  async function update(at) {
    stop();
    controller?.abort();
    const current = new URL(location.href);
    current.searchParams.set("compare", pair.join(","));
    current.searchParams.set("at", Number.isSafeInteger(at) ? at : 0);
    history.replaceState(null, "", current);
    controller = new AbortController();
    const { signal } = controller;
    controls.hidden = true;
    share.disabled = true;
    views.classList.add("reading");
    note.textContent = "Checking model weights and reconstructing both cuts…";
    for (const [i, s] of selectors.entries())
      for (const opt of s.options) opt.disabled = opt.value === pair[1 - i];
    const journals = new Map(),
      weights = new Map(),
      batches = new Map();
    async function read(id) {
      if (cache.has(id)) return cache.get(id);
      const { run, seq } = choices.get(id);
      if (!journals.has(run.id))
        journals.set(
          run.id,
          get("/api/runs/" + run.id).then((g) => {
            if (
              g.id !== run.id ||
              g.network !== run.network ||
              g.sha !== run.sha ||
              g.model !== run.model ||
              g.events.length !== g.count
            )
              throw Error("journal");
            validate(g.events, g.step);
            delete g.before;
            return g;
          }),
        );
      if (!weights.has(run.sha)) weights.set(run.sha, load(run.model, run.sha));
      const end = Math.min(run.count, Math.ceil(seq / 16) * 16),
        batch = key(run, end);
      if (!batches.has(batch))
        batches.set(batch, get("/api/wall/" + run.id + "?from=" + end));
      const [g, m, seeds] = await Promise.all([
        journals.get(run.id),
        weights.get(run.sha),
        batches.get(batch),
      ]);
      const e = g.events[seq - 1];
      if (e?.seq !== seq || (!seeds[seq] && e.step > 4096))
        throw Error("checkpoint");
      const item = await reconstruct(g, e, m, seeds[seq], signal);
      if (!item.ongoing && !signal.aborted) {
        cache.set(id, item);
        if (cache.size > 4) cache.delete(cache.keys().next().value);
      }
      return item;
    }
    try {
      const loaded = await Promise.all(pair.map(read));
      if (signal.aborted) return;
      items = loaded;
      max = Math.max(...items.map((v) => v.length));
      slider.max = max;
      $("#t-end").textContent = "+" + fmt(max) + " steps";
      const targets = $("#targets");
      targets.replaceChildren();
      const marks = new Map([
        [-1, "Before"],
        [0, "Impact"],
      ]);
      items.forEach((item, i) => {
        const { g, e, end, length } = item,
          node = panes[i];
        node.querySelector(".cw-id").textContent = modelText(g.model);
        node.querySelector(".readings span").textContent =
          end > 0 ? "Healed at +" + fmt(length) : statusFor(e, item, g);
        node.querySelector(".sources").innerHTML =
          `<span>${e.size} × ${e.size} px · ${e.removed ? "−" : ""}${e.removed} cells</span>${link("/live?map=" + g.id + "." + e.seq, "Map")}${link("/verify?id=" + g.id + "&event=" + e.seq, "Verify")}${explorer(e, g.network)}`;
        node.querySelector(".credit").textContent = e.actor
          ? e.actor === g.config?.researchActor
            ? "CellWork research"
            : shortAddress(e.actor)
          : "Guest";
        if (length)
          marks.set(
            length,
            (marks.has(length) ? "A+B" : i ? "B" : "A") + " +" + fmt(length),
          );
      });
      for (const [pos, title] of [...marks].sort((a, b) => a[0] - b[0])) {
        const b = document.createElement("button");
        b.textContent = title;
        b.onclick = () => jump(pos);
        targets.append(b);
      }
      if (items.every((i) => i.end > 0)) {
        const [a, b] = items.map((i) => i.length);
        note.textContent =
          a === b
            ? "Both wounds healed in " + a + " steps."
            : (a > b ? "A" : "B") +
              " took " +
              (Math.max(a, b) / Math.min(a, b)).toFixed(2) +
              "× as many steps to heal as " +
              (a > b ? "B" : "A") +
              ".";
      } else
        note.textContent = "The time ratio requires two confirmed recoveries.";
      if (items.some((item) => item.ongoing)) {
        const refresh = document.createElement("button");
        refresh.textContent = "Refresh recovery";
        refresh.onclick = () => update(step);
        targets.append(refresh);
      }
      $("#export-pair").onclick = () =>
        save("cellwork-" + pair.join("-"), {
          version: 1,
          source: location.origin,
          threshold: 0.9,
          consecutiveSteps: 3,
          cuts: items.map((item) => {
            const { g, e, end, frames } = item;
            return {
              generation: generationNumber(g),
              run: g.id,
              network: g.network,
              model: g.model,
              sha256: g.sha,
              event: e,
              status: statusFor(e, item, g),
              healedAfter: end > 0 ? end - e.step : null,
              filledFromImpact: frames.slice(1).map((f) => f.filled),
            };
          }),
        });
      views.classList.remove("reading");
      controls.hidden = false;
      share.disabled = false;
      plot(items, max);
      jump(Number.isSafeInteger(at) ? at : 0);
    } catch {
      if (signal.aborted) return;
      controller.abort();
      retry(
        "Could not reconstruct this pair. Check the connection or choose another cut.",
      );
    }
  }
  for (const s of selectors)
    s.onchange = () => {
      pair = selectors.map((el) => el.value);
      update(0);
    };
  await update(Number(q.get("at")));
}
