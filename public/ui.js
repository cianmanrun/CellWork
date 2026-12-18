import { differsAt } from "./difference.js";
import { hash, W, H } from "./engine.js";
export const $ = (s) => document.querySelector(s),
  all = (s) => [...document.querySelectorAll(s)];
const pages = document.documentElement.hasAttribute("data-pages");
const service =
  document.querySelector('meta[name="cellwork-service"]')?.content || "";
export const isStatic = pages && !service;
export const hosted = pages && !!service;
export const networkLabel = (n) =>
  ({
    "mainnet-beta": "Solana mainnet",
    community: "Archived community run",
    local: "Local run",
    sandbox: "Sandbox",
    testnet: "Solana Testnet",
    devnet: "Solana Devnet",
  })[n] || "Unknown network";
export const bitcoinBlock = (id) =>
  id === "cw5" ? "Bitcoin block 980,626" : "Bitcoin inscription";

const base = pages ? new URL(".", import.meta.url).pathname.slice(0, -1) : "";
export function site(url) {
  if (!pages || !url.startsWith("/")) return url;
  const dynamic = url.match(/^\/generations\/(\d+)(\/replay)?([?#].*)?$/);
  if (dynamic)
    return (
      base +
      (dynamic[2] ? "/replay/" : "/generations/") +
      "?run=" +
      dynamic[1] +
      (dynamic[3] ? dynamic[3].replace(/^\?/, "&") : "")
    );
  const route = url.replace(
    /^\/(token|training|live|models|methods|shared|generations|privacy|verify|replay)(?=[?#]|$)/,
    "/$1/",
  );
  return base + route;
}
export const q = new URLSearchParams(location.search),
  pathname = location.pathname.slice(base.length).replace(/\/$/, "") || "/",
  path =
    pages &&
    /^(\/generations|\/replay)$/.test(pathname) &&
    /^[1-9][0-9]{0,8}$/.test(q.get("run") || "")
      ? "/generations/" +
        q.get("run") +
        (pathname === "/replay" ? "/replay" : "")
      : pathname;
export const fmt = (v) => Number(v).toLocaleString("en-US"),
  dt = (v) => new Date(v).toISOString().slice(0, 19).replace("T", " ") + " UTC";
export const esc = (s) =>
  String(s).replace(/[<>"'&]/g, (a) => "&#" + a.charCodeAt(0) + ";");
export const link = (url, label) =>
  '<a href="' + esc(site(url)) + '">' + label + "</a>";
export const btn = (id, label, cls = "") =>
  '<button id="' + id + '" class="' + cls + '">' + label + "</button>";
export const stat = (name, value, id = "") =>
  "<div><dt>" + name + '</dt><dd id="' + id + '">' + value + "</dd></div>";
export const title = (h, p = "") =>
  "<h1>" + h + '</h1><p class="lead">' + p + "</p>";
export const cap = (n, txt, meta) =>
  '<figcaption class="caption"><span><i>' +
  "Fig. " +
  n +
  "</i>" +
  txt +
  "</span><code>" +
  meta +
  "</code></figcaption>";
export const grid = (id, interactive = false) =>
  '<canvas id="' +
  id +
  '" width="1600" height="960" ' +
  (interactive
    ? 'class="interactive" tabindex="0" role="application"'
    : 'role="img"') +
  ' aria-label="' +
  "Colony grid" +
  '"></canvas>';
export const main = (html) => {
  $("main").innerHTML = html;
};
export const set = (id, value) => {
  const node = $("#" + id);
  if (node.textContent !== String(value)) node.textContent = value;
};
export const on = (id, fn) => {
  $("#" + id).onclick = fn;
};
let timeout;
export function notice(msg) {
  set("notice", msg);
  clearTimeout(timeout);
  timeout = setTimeout(() => set("notice", ""), 4200);
}
export async function copy(url = location.href, confirmation = "Link copied") {
  try {
    await navigator.clipboard.writeText(url);
    notice(confirmation);
  } catch {
    prompt("Copy", url);
  }
}
export function save(filename, data) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob([JSON.stringify(data)], { type: "application/json" }),
  );
  a.download = filename + ".json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
export async function get(url, body, signal) {
  if (isStatic && url.startsWith("/api/")) {
    if (!body && url === "/api/runs") return [];
    if (!body && url === "/api/identity") return get("/links.json");
    throw Error("offline");
  }
  const request = () =>
    fetch(service && url.startsWith("/api/") ? service + url : site(url), {
      signal: signal
        ? AbortSignal.any([signal, AbortSignal.timeout(3500)])
        : AbortSignal.timeout(12000),
      ...(url === "/api/identity" ? { cache: "no-store" } : {}),
      ...(body
        ? {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body),
          }
        : {}),
    });
  // A transient gateway failure should not strand a reader on the pause
  // screen. Never repeat a POST or retry a failed integrity check.
  const retryable = hosted && !body && url.startsWith("/api/runs");
  let r;
  try {
    r = await request();
  } catch (error) {
    if (!retryable || !navigator.onLine) throw error;
  }
  if (retryable && (!r || [502, 503, 504].includes(r.status))) {
    await new Promise((resolve) => setTimeout(resolve, 650));
    r = await request();
  }
  const j = await r.json();
  if (!r.ok) throw Object.assign(Error(j.error), { code: j.code });
  if (
    url === "/api/runs" &&
    Array.isArray(j) &&
    (hosted || j.some((run) => run.network === "mainnet-beta"))
  ) {
    return j.filter((run) => run.network === "mainnet-beta");
  }
  return j;
}
let worker,
  id = 0;
const pending = new Map();
export function compute(
  model,
  events,
  step,
  skip = 0,
  verify = false,
  fast = false,
  snapshot = null,
  scope = "",
  progress = null,
) {
  if (!worker) {
    worker = new Worker(site("/worker.js"), { type: "module" });
    worker.onmessage = ({ data }) => {
      const [resolve, reject, report] = pending.get(data.id);
      if (data.progress !== undefined) {
        report?.(data.progress);
        return;
      }
      pending.delete(data.id);
      if (data.error) reject(Error(data.error));
      else resolve(data.result);
    };
    worker.onerror = () => {
      for (const [, p] of pending) p[1](Error("worker"));
      pending.clear();
      worker.terminate();
      worker = null;
    };
  }
  return new Promise((resolve, reject) => {
    pending.set(++id, [resolve, reject, progress]);
    worker.postMessage({
      id,
      model,
      events,
      step,
      skip,
      verify,
      fast,
      snapshot,
      scope,
      progress: !!progress,
    });
  });
}
export const manifest = () => get("/models.json");
export async function load(id = "cw3", sha) {
  const expected = (await manifest()).models.find((m) => m.id === id)?.sha;
  if (!expected || (sha && sha !== expected)) throw Error("hash");
  const model = await get("/" + id + ".json");
  if ((await hash(JSON.stringify(model))) !== expected) throw Error("hash");
  return model;
}
const colors = Array.from({ length: 256 }, (_, a) => {
  const ramp = [
    [82, 28, 5],
    [156, 53, 5],
    [223, 82, 9],
    [247, 130, 17],
    [255, 175, 39],
    [255, 227, 144],
    [255, 249, 213],
  ];
  const z = (a / 255) * (ramp.length - 1),
    i = Math.min(ramp.length - 2, Math.floor(z));
  return (
    "rgb(" +
    ramp[i]
      .map((c, j) => Math.round(c + (ramp[i + 1][j] - c) * (z - i)))
      .join(",") +
    ")"
  );
});
export function render(
  canvas,
  s,
  rect = null,
  diff = null,
  layer = -1,
  inspect = null,
  crop = null,
) {
  const ctx = canvas.getContext("2d"),
    n = W * H,
    stride = crop?.packed ? crop.width * crop.height : n,
    active = s.length >= stride * 3;
  let pixel = 0;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.save();
  if (crop) ctx.translate(-crop.x * 10, -crop.y * 10);
  for (
    let i = crop ? crop.y * W + crop.x : 0;
    i < (crop ? (crop.y + crop.height - 1) * W + crop.x + crop.width : n);
    i++
  ) {
    if (crop && (i % W < crop.x || i % W >= crop.x + crop.width)) continue;
    const at = crop?.packed ? pixel++ : i,
      value = s[at];
    if (layer >= 0) {
      const magnitude = s[i + layer * n];
      if (magnitude) {
        ctx.fillStyle = colors[magnitude];
        ctx.fillRect(
          (i % W) * 10 + 0.55,
          Math.floor(i / W) * 10 + 0.55,
          8.9,
          8.9,
        );
      }
      continue;
    }
    if (diff ? !differsAt(s, diff, i, n) : !value) continue;
    const pulse = active ? s[at + stride] : 0,
      rest = active ? s[at + 2 * stride] : 0;
    const brightness = Math.min(
      255,
      Math.max(5, Math.floor(38 + value * 0.46 + pulse * 0.67 - rest * 0.16)),
    );
    ctx.fillStyle = diff
      ? diff[i] === value
        ? "#8d929b"
        : diff[i] > value
          ? "#fff"
          : "#f7931a"
      : colors[brightness];
    const size = active
      ? Math.min(9.7, 5.8 + value * 0.012 + pulse * 0.008)
      : 9;
    const pad = (10 - size) / 2;
    ctx.fillRect((i % W) * 10 + pad, Math.floor(i / W) * 10 + pad, size, size);
  }
  inspect?.();
  if (rect) {
    const box = [rect.x * 10, rect.y * 10, rect.size * 10, rect.size * 10];
    ctx.strokeStyle = "#fff";
    ctx.lineWidth = 3;
    ctx.setLineDash([9, 6]);
    ctx.strokeRect(...box);
    ctx.setLineDash([]);
  }
  ctx.restore();
}
export function chart(r, events, at) {
  const c = $("#chart"),
    ctx = c.getContext("2d"),
    max = r.history.reduce((n, h) => Math.max(n, h[1]), 1),
    x = (v) => (v / Math.max(1, r.step)) * 1196 + 2,
    y = (v) => 215 - (v / max) * 201;
  ctx.clearRect(0, 0, 1200, 225);
  ctx.beginPath();
  ctx.strokeStyle = "#c6c8c9";
  ctx.lineWidth = 3;
  let prior = 1;
  for (const [step, n] of r.history) {
    ctx.lineTo(x(step), y(prior));
    ctx.lineTo(x(step), y(n));
    prior = n;
  }
  ctx.lineTo(x(r.step), y(prior));
  ctx.stroke();
  ctx.lineTo(x(r.step), 225);
  ctx.lineTo(0, 225);
  ctx.closePath();
  ctx.fillStyle = "rgba(189,193,201,0.085)";
  ctx.fill();
  ctx.fillStyle = "#f7931a";
  for (const e of events) ctx.fillRect(x(e.step) - 2, 0, 4, 224);
  ctx.fillStyle = "white";
  ctx.fillRect(x(at) - 1, 1, 2, 223);
}
export const timeline =
  '<canvas width="1200" height="225" id="chart" aria-label="' +
  "Living cells by step. Orange lines mark strokes." +
  '"></canvas><input id="timeline" type="range" min="0" aria-label="' +
  "Simulation step" +
  '">';
export const stepText = (n) => "Step " + fmt(n) + "";
// Bitcoin release numbers are public labels, independent of immutable
// model keys, filenames, hashes and the Solana generation counter.
// Keep the archived shape study verifiable without rendering it.
// Three pre-mainnet records precede the public experiment. Never renumber signed bytes.
export const generationNumber = (g) =>
  g.network === "mainnet-beta" && g.id >= 4 ? g.id - 3 : g.id;
export const generationLabel = (g) => "Generation " + generationNumber(g);
export const visualModel = (id) => id !== "cw4";
export function archivedStudy() {
  main(
    title(
      "Archived research model",
      "This model is available for verification only.",
    ) +
      link("/verify?model=cw4", "Verify archived weights") +
      " · " +
      link("/generations#compare-models", "Compare available models"),
  );
}
const releases = new Map([["cw5", "CW1"]]);
export const modelText = (id) =>
  releases.get(id) ||
  (/^cw[1-9][0-9]*$/.test(id) ? "Lab " + id.slice(2) : "Unknown model");
export function error(e) {
  console.warn(e.message);
  main(
    title(
      "The experiment is paused",
      e.message === "hash"
        ? "Model integrity check failed."
        : "The record, model or connection is unavailable. No missing steps were invented.",
    ) +
      btn("retry", "Retry") +
      " " +
      link("/", "Experiment"),
  );
  on("retry", () => location.reload());
}
export const rule =
  "A cut counts as healed when cells refill at least 90% of the missing spots for three steps in a row.";
export const question = "What if you skipped one cut?";
export const explanation =
  "A shows what happened. B skips the cut you choose. Move the slider to see whether that one cut changed the fate of the colony.";
export function localLink(model, events, end, seq, step) {
  return (
    "/replay?step=" +
    step +
    "&event=" +
    seq +
    "#" +
    btoa(
      JSON.stringify([
        model.version,
        end,
        events.map((e) => [e.step, e.x, e.y, e.size]),
      ]),
    )
  );
}
function sameCounts(events, hits) {
  const counts = new Map(hits.map((h) => [h.seq, h.removed]));
  return events.every((e) => (counts.get(e.seq) || 0) === e.removed);
}
export async function checked(g, m, fast = false, progress = null) {
  if (
    g.count !== g.events.length ||
    g.events.some((e) => e.generation !== (g.config?.wireGeneration ?? g.id))
  )
    throw Error("gap");
  const r = await compute(
    m,
    g.events,
    g.step,
    0,
    true,
    fast,
    fast ? g.snapshot : null,
    // A shared model can drive many distinct journals. Archive reads must
    // never replace the live run's cursor, even when the weights match.
    fast ? JSON.stringify([g.network, g.id, g.config?.state, g.sha]) : "",
    progress,
  );
  if (
    r.digest !== g.digest ||
    r.stateHash !== g.stateHash ||
    r.live !== g.live ||
    r.step !== g.step ||
    r.recovered !== g.recovered ||
    r.hits.length !== g.damage ||
    !sameCounts(g.events, r.hits)
  )
    throw Error("hash");
  return r;
}
