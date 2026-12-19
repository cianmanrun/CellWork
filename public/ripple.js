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
  generationNumber,
  visualModel,
} from "./ui.js";
import { W, H, N } from "./engine.js";
import { steps, categories, distance, matches } from "./ripple-core.js";
import { paint } from "./ripple-paint.js";
import { explorer } from "./records.js";

const modeLabels = {
  now: "Different now",
  life: "Alive vs empty",
  arrival: "First difference",
};
const keys = { now: "outside", life: "visible", arrival: "unique" };
const legend = {
  now: "<i></i> State only <i></i> Alive only with cut <i></i> Alive only without cut",
  life: "<i></i> Alive only with cut <i></i> Alive only without cut",
  arrival: "First difference at +0 <em></em> +256",
};
const number = (g, n) =>
  "Gen " + generationNumber(g) + " · #" + String(n).padStart(3, "0");
const btn = (id, label) =>
  '<button type="button" id="rp-' + id + '">' + label + "</button>";
const select = (k, text) =>
  "<label>" + text + ' <select disabled id="rp-' + k + '"></select></label>';
const panel = (
  k,
) => `<article id="rp-pane-${k}"><div class="rp-line"><b id="rp-title-${k}"></b><span id="rp-erased-${k}"></span></div>
 <canvas width="1600" height="960" id="rp-map-${k}" tabindex="0" aria-label="Difference map ${k}. Select a site by tapping or using the arrow keys."></canvas>
 <div class="rp-read"><div><strong id="rp-value-${k}"></strong><small id="rp-label-${k}"></small></div><div><strong id="rp-far-${k}"></strong><small>Max reach so far</small></div><div><strong id="rp-heal-${k}"></strong><small>Recovery time</small></div></div>
 <div id="rp-links-${k}" class="rp-links"></div>
 <div id="rp-inspect-${k}" class="rp-inspect" hidden></div></article>`;
function plot(canvas, data, at, mode) {
  const c = canvas.getContext("2d"),
    w = canvas.width,
    h = canvas.height,
    key = keys[mode];
  const maximum = Math.max(
      1,
      ...data.flatMap((r) => r.series.map((s) => s[key])),
    ),
    x = (t) => 9 + ((w - 18) * t) / steps,
    y = (v) => h - 12 - ((h - 28) * v) / maximum;
  c.clearRect(0, 0, w, h);
  for (let i = 0; i <= 4; i++) {
    c.fillStyle = "#282828";
    c.fillRect(x(i * 64), 8, 2, h - 16);
  }
  c.fillStyle = "#666";
  c.fillRect(x(at) - 1, 0, 2, h);
  data.forEach((r, j) => {
    c.strokeStyle = c.fillStyle = j ? "#fb961a" : "#eee";
    c.beginPath();
    c.lineWidth = 4;
    r.series.forEach((s, i) => c.lineTo(x(i), y(s[key])));
    c.stroke();
    c.beginPath();
    c.arc(x(at), y(r.series[at][key]), 7, 0, Math.PI * 2);
    c.fill();
  });
  $("#rp-max").textContent = "0 – " + fmt(maximum) + " sites";
}
export async function ripple() {
  document.title = "CellWork · Ripple map";
  main(`<section id="wall"><div id="rp">
 <div class="wall-head"><div><h1>Ripple map</h1><p>How far does a cut travel after the wound closes?</p></div>
 <div class="wall-controls">${link("/live", "All replays")}${link("/methods#ripple", "Method")}</div></div>
 <p class="rp-intro">Start two copies of the colony at the same instant. Make the recorded cut in one and skip it in the other. See where they diverge over the next 256 steps.</p>
 <div class="rp-line rp-selects">${select("a", "A")}${select("b", "Compare with")} <div>${btn("pair", "Try #001 vs #011")} ${btn("refresh", "Refresh")}</div></div>
 <div id="rp-note" role="status">Reading the journal…</div>
 <div id="rp-ready" hidden>
 <div class="rp-line rp-switch"><div>${Object.entries(modeLabels)
   .map(([id, t]) => btn(id, t))
   .join(" ")}</div><div id="rp-key"></div></div>
 <div id="rp-panels">${panel("a")}${panel("b")}</div>
 <div id="rp-slider">${btn("play", "Play")}<input type="range" min="0" max="256" id="rp-time" aria-label="Steps after the original cut"><output id="rp-at"></output></div>
 <div id="rp-jumps"></div>
 <div class="rp-line rp-axis"><span id="rp-axis"></span><span id="rp-max"></span></div>
 <canvas id="rp-plot" width="1900" height="240" aria-label="Outside the cut, steps 0 to 256. Use the time slider to inspect exact values."></canvas>
 <div class="rp-line rp-axis"><span>Impact</span><span>+64</span><span>+128</span><span>+192</span><span>+256</span></div>
 <div id="rp-story"></div>
 <div class="rp-tools">${btn("copy", "Copy view")}${btn("image", "Save map")}${btn("save", "Export data")}${btn("check", "Check file")}<input id="rp-file" type="file" hidden accept=".json,application/json"><output id="rp-checked" role="status"></output></div>
 <div class="wall-note"><h2>Reading the map</h2>
 <p>Each panel compares one cut with its own untouched copy. The dashed box marks the brush. Numbers and curves count only sites outside it. Tap a pixel to see when it first differed. Both panels use the same coordinates and time since impact.</p>
 <p><b>Different now</b> checks every stored channel at this step. Orange means the two sites agree on being alive or empty but their internal states differ. <b>Alive vs empty</b> keeps only differences in occupancy. <b>First difference</b> keeps a cumulative record, including sites that later became identical.</p>
 <p>Reach is the greatest distance seen so far from the brush, measured in horizontal, vertical or diagonal grid moves. Recovery requires at least 90% of the erased sites to be alive for three consecutive steps. “Open” means the threshold was not met by +256. The injury rule may affect neighboring sites immediately.</p>
 <p>These are browser replays. No later cuts are applied, no wallet is needed and no events are added to the public run. Each source starts from its own checkpoint. Comparing different cuts is descriptive and does not isolate a single cause.</p></div>
 </div></div></section>`);
  const A = $("#rp-a"),
    B = $("#rp-b"),
    note = $("#rp-note"),
    ready = $("#rp-ready"),
    time = $("#rp-time");
  const ids = new Map(),
    cache = new Map(),
    tasks = new Set(),
    journals = new Map();
  let epoch = 0,
    mode = Object.hasOwn(keys, q.get("layer")) ? q.get("layer") : "now",
    at = /^\d{1,3}$/.test(q.get("at")) ? Math.min(steps, +q.get("at")) : steps;
  let pin =
      /^\d{1,5}$/.test(q.get("site")) && +q.get("site") < N
        ? +q.get("site")
        : -1,
    results = [],
    timer;
  const entries = () => results.map((r, i) => [r, i ? "b" : "a"]);
  function stop() {
    clearInterval(timer);
    timer = null;
    $("#rp-play").textContent = "Play";
  }
  function write() {
    if (ready.hidden) return;
    const u = new URL(location.href);
    u.search = "";
    u.hash = "";
    u.searchParams.set("ripple", A.value);
    if (B.value) u.searchParams.set("with", B.value);
    u.searchParams.set("at", at);
    if (mode !== "now") u.searchParams.set("layer", mode);
    if (pin !== -1) u.searchParams.set("site", pin);
    history.replaceState(null, "", u);
  }
  function set(t) {
    note.textContent = t;
    note.hidden = !t;
  }
  function inspect() {
    for (const [r, k] of entries()) {
      const target = $("#rp-inspect-" + k);
      target.hidden = pin < 0;
      if (pin < 0) continue;
      const seen = (t) => (t < 0 ? "never" : "+" + t);
      const first = r.first[pin],
        life = r.firstLife[pin],
        d = distance(pin, r.report.source);
      target.textContent =
        "(" +
        (pin % W) +
        ", " +
        Math.floor(pin / W) +
        ") · " +
        (d ? d + " moves away" : "inside brush") +
        " · " +
        categories[r.frames[at * N + pin]] +
        " · First difference " +
        seen(first) +
        " · First occupancy split " +
        seen(life) +
        " ";
      if (first >= 0) {
        const b = document.createElement("button");
        b.textContent = "Jump to +" + first;
        b.onclick = () => seek(first);
        target.append(b);
      }
      const clear = document.createElement("button");
      clear.textContent = "Clear";
      clear.onclick = () => {
        pin = -1;
        seek(at);
      };
      target.append(clear);
    }
  }
  function paintFrame() {
    for (const [r, k] of entries()) {
      paint($("#rp-map-" + k), r, at, mode, pin);
      const s = r.series[at];
      $("#rp-value-" + k).textContent = fmt(s[keys[mode]]);
      $("#rp-far-" + k).textContent = s.reach + " px";
      $("#rp-label-" + k).textContent =
        mode === "now"
          ? "Sites different"
          : mode === "life"
            ? "Alive vs empty"
            : "Ever different";
    }
    inspect();
    time.value = at;
    $("#rp-at").textContent = "+" + at + " / 256";
    plot($("#rp-plot"), results, at, mode);
    $("#rp-story").textContent = entries()
      .map(([r, k]) => {
        const s = r.series[at];
        return (
          k.toUpperCase() +
          " · " +
          fmt(s.outside) +
          " sites differ outside the brush at +" +
          at +
          ". Of these, " +
          fmt(s.visible) +
          " differ in occupancy and " +
          fmt(s.outside - s.visible) +
          " in state only."
        );
      })
      .join("  ");
  }
  function seek(t, save = true) {
    stop();
    at = Math.max(0, Math.min(steps, t));
    paintFrame();
    if (save) write();
  }
  function layer() {
    for (const id in modeLabels)
      $("#rp-" + id).setAttribute("aria-pressed", String(mode === id));
    $("#rp-key").className = mode;
    $("#rp-key").innerHTML = legend[mode];
    $("#rp-axis").textContent = modeLabels[mode] + " · Outside the brush";
    const j = $("#rp-jumps");
    j.replaceChildren();
    const jump = (txt, t) => {
      const el = document.createElement("button");
      el.textContent = txt;
      el.onclick = () => seek(t);
      j.append(el);
    };
    jump("Impact", 0);
    for (const [r, k] of entries()) {
      if (r.report.source.removed && r.healed !== null)
        jump(k.toUpperCase() + " healed +" + r.healed, r.healed);
      if (mode !== "arrival") {
        const peak = mode === "life" ? r.peakLife : r.peak;
        if (r.series[peak][keys[mode]])
          jump(k.toUpperCase() + " peak +" + peak, peak);
      }
    }
    jump("End", steps);
    seek(at);
  }
  function download() {
    const canvas = document.createElement("canvas"),
      c = canvas.getContext("2d");
    canvas.width = results.length * 1680 + 40;
    canvas.height = 1270;
    c.fillStyle = "#000";
    c.fillRect(0, 0, canvas.width, canvas.height);
    c.fillStyle = "#f7931a";
    c.font = "42px monospace";
    c.fillText(
      "CellWork   /   Ripple map   /   " + modeLabels[mode] + "   /   +" + at,
      60,
      66,
    );
    for (const [r, k] of entries()) {
      const left = k === "a" ? 60 : 1740;
      c.drawImage($("#rp-map-" + k), left, 168);
      c.fillStyle = "#eee";
      c.font = "36px monospace";
      c.fillText(
        $("#rp-title-" + k).textContent +
          "    " +
          $("#rp-erased-" + k).textContent,
        left,
        138,
      );
      c.fillText(
        fmt(r.series[at][keys[mode]]) +
          " sites outside the brush    /    cellwork.network",
        left,
        1186,
      );
    }
    c.fillStyle = "#aaa";
    c.font = "26px monospace";
    c.fillText(
      mode === "arrival"
        ? "Earlier differences are lighter."
        : "Ivory = alive only with cut. Blue = alive only without cut." +
            (mode === "now" ? " Orange = state only." : ""),
      60,
      1240,
    );
    const a = document.createElement("a");
    a.href = canvas.toDataURL("image/png");
    a.download = "CellWork-Ripple-" + A.value + "-" + at + ".png";
    a.click();
  }
  for (const k of ["a", "b"]) {
    const grid = $("#rp-map-" + k);
    grid.onclick = (ev) => {
      const box = grid.getBoundingClientRect();
      pin =
        Math.max(
          0,
          Math.min(
            H - 1,
            Math.floor(((ev.clientY - box.top) * H) / box.height),
          ),
        ) *
          W +
        Math.max(
          0,
          Math.min(
            W - 1,
            Math.floor(((ev.clientX - box.left) * W) / box.width),
          ),
        );
      seek(at);
    };
    grid.onkeydown = (ev) => {
      if (ev.key === "Escape") {
        pin = -1;
        seek(at);
        return;
      }
      if (!ev.key.startsWith("Arrow")) return;
      ev.preventDefault();
      const i = pin < 0 ? Math.floor(H / 2) * W + W / 2 : pin,
        x = i % W,
        y = Math.floor(i / W);
      pin =
        Math.max(
          0,
          Math.min(
            H - 1,
            y + (ev.key === "ArrowDown") - (ev.key === "ArrowUp"),
          ),
        ) *
          W +
        Math.max(
          0,
          Math.min(
            W - 1,
            x + (ev.key === "ArrowRight") - (ev.key === "ArrowLeft"),
          ),
        );
      seek(at);
    };
  }
  function cancel() {
    for (const cancel of tasks) cancel();
    tasks.clear();
    stop();
  }
  async function run(id, ticket, progress) {
    if (cache.has(id)) return cache.get(id);
    const { g, seq } = ids.get(id);
    if (!journals.has(g.id))
      journals.set(
        g.id,
        Promise.all([get("/api/runs/" + g.id), load(g.model, g.sha)]),
      );
    const [[journal, model], seeds] = await Promise.all([
      journals.get(g.id),
      get(
        "/api/wall/" +
          g.id +
          "?from=" +
          Math.min(g.count, 16 * Math.ceil(seq / 16)),
      ),
    ]);
    if (
      ticket !== epoch ||
      journal.id !== g.id ||
      journal.sha !== g.sha ||
      journal.network !== g.network ||
      journal.model !== g.model ||
      journal.events.length !== journal.count ||
      !seeds[seq]
    )
      throw Error();
    return new Promise((resolve, reject) => {
      const w = new Worker(new URL("./ripple-worker.js", import.meta.url), {
        type: "module",
      });
      const close = () => {
        w.terminate();
        tasks.delete(abort);
      };
      const abort = () => {
        close();
        reject(Error());
      };
      tasks.add(abort);
      w.onerror = abort;
      w.onmessage = ({ data }) => {
        if (ticket !== epoch || data.error) return abort();
        if (data.progress !== undefined) return progress(data.progress);
        close();
        if (cache.size >= 3) cache.delete(cache.keys().next().value);
        cache.set(id, data.result);
        resolve(data.result);
      };
      const { events, step, sha } = journal;
      w.postMessage({
        model,
        g: { id: g.id, events, step, sha },
        seq,
        seed: seeds[seq],
      });
    });
  }
  async function show() {
    const ticket = ++epoch;
    cancel();
    ready.hidden = true;
    $("#rp-checked").textContent = "";
    if (A.value === B.value) B.value = "";
    for (const o of B.options) o.disabled = o.value === A.value;
    const list = [A.value, B.value].filter(Boolean),
      progress = [0, 0];
    set("Checking saved states and running paired replays…");
    try {
      const pair = await Promise.all(
        list.map((id, i) =>
          run(id, ticket, (t) => {
            progress[i] = t;
            set(
              "Computing " +
                progress
                  .slice(0, list.length)
                  .map((n, j) => (j ? "B" : "A") + " +" + n)
                  .join(" · ") +
                " of 256 steps…",
            );
          }),
        ),
      );
      if (ticket !== epoch) return;
      results = pair;
      $("#rp-panels").classList.toggle("paired", pair.length > 1);
      $("#rp-pane-b").hidden = pair.length === 1;
      for (const [r, k] of entries()) {
        const { g, seq } = ids.get(list[k === "a" ? 0 : 1]),
          e = r.report.source;
        $("#rp-title-" + k).textContent =
          k.toUpperCase() + " · " + number(g, seq);
        $("#rp-erased-" + k).textContent =
          e.size + " × " + e.size + " · " + e.removed + " erased";
        $("#rp-heal-" + k).textContent = !e.removed
          ? "No hit"
          : r.healed === null
            ? "Open"
            : "+" + r.healed;
        $("#rp-links-" + k).innerHTML =
          link("/live?map=" + g.id + "." + seq, "Recovery map") +
          link("/live?atlas=" + g.id + "." + seq, "Atlas") +
          link("/verify?id=" + g.id + "&event=" + seq, "Verify") +
          explorer(e, g.network);
      }
      set(
        pair.some((r) => !r.report.source.removed)
          ? "A cut hit no living cells. Its traces are identical."
          : "",
      );
      ready.hidden = false;
      layer();
    } catch {
      if (ticket === epoch) {
        cancel();
        journals.clear();
        set("Could not check the journal or checkpoint. Refresh to retry.");
      }
    }
  }
  $("#rp-refresh").onclick = () => location.reload();
  $("#rp-pair").disabled = true;
  let runs;
  try {
    runs = (await get("/api/runs")).filter(
      (r) =>
        visualModel(r.model) &&
        Number.isInteger(r.count) &&
        r.count > 0 &&
        r.count <= 100000,
    );
  } catch {
    set("Journal unavailable. Refresh to try again.");
    return;
  }
  if (!runs.length) {
    set("No recorded cuts yet.");
    return;
  }
  B.add(new Option("No comparison", ""));
  for (const g of runs)
    for (let seq = g.count; seq >= 1; seq--) {
      const id = g.id + "." + seq;
      ids.set(id, { g, seq });
      for (const el of [A, B]) el.add(new Option(number(g, seq), id));
    }
  const example =
    ids.get("5.11")?.g.network === "mainnet-beta" && ids.has("5.1");
  $("#rp-pair").hidden = !example;
  $("#rp-pair").disabled = !example;
  $("#rp-pair").onclick = () => {
    B.disabled = false;
    A.value = "5.1";
    B.value = "5.11";
    pin = -1;
    mode = "now";
    at = steps;
    show();
  };
  const requested = q.get("ripple"),
    compare = q.get("with");
  if (ids.has(requested)) A.value = requested;
  if (ids.has(compare)) B.value = compare;
  for (const el of [A, B]) {
    el.disabled = false;
    el.onchange = () => {
      pin = -1;
      show();
    };
  }
  for (const k in modeLabels)
    $("#rp-" + k).onclick = () => {
      mode = k;
      layer();
    };
  time.oninput = () => seek(+time.value, false);
  time.onchange = write;
  $("#rp-plot").onclick = (ev) =>
    seek(
      Math.round(
        (steps *
          ((ev.offsetX / ev.currentTarget.clientWidth) *
            ev.currentTarget.width -
            9)) /
          (ev.currentTarget.width - 18),
      ),
    );
  $("#rp-play").onclick = () => {
    if (timer) {
      stop();
      write();
      return;
    }
    if (at === steps) seek(0);
    $("#rp-play").textContent = "Pause";
    timer = setInterval(() => {
      at++;
      paintFrame();
      if (at >= steps) {
        stop();
        write();
      }
    }, 65);
  };
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      stop();
      write();
    }
  });
  $("#rp-copy").onclick = () => {
    stop();
    write();
    copy();
  };
  $("#rp-image").onclick = () => {
    stop();
    write();
    download();
  };
  $("#rp-save").onclick = () =>
    save(
      "cellwork-ripple-" + A.value,
      results.map((r) => r.report),
    );
  $("#rp-check").onclick = () => $("#rp-file").click();
  $("#rp-file").onchange = async (ev) => {
    const f = ev.target.files[0],
      ticket = epoch;
    if (!f) return;
    ev.target.value = "";
    let ok = false;
    try {
      if (f.size < 400000) {
        const d = JSON.parse(await f.text());
        ok =
          Array.isArray(d) &&
          d.length === results.length &&
          results.every((r, i) => matches(r, d[i]));
      }
    } catch {}
    if (ticket === epoch)
      $("#rp-checked").textContent = ok
        ? "Exact match for the selected replays."
        : "File does not match the current selection.";
  };
  if (
    (requested && requested !== "pick" && !ids.has(requested)) ||
    (compare && (!ids.has(compare) || compare === requested))
  ) {
    A.selectedIndex = -1;
    B.value = "";
    B.disabled = true;
    A.onchange = () => {
      B.disabled = false;
      pin = -1;
      show();
    };
    set("This comparison is unavailable. Choose a recorded cut to start.");
    return;
  }
  await show();
}
