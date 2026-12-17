import { hash, W, H } from "./engine.js";
export const $ = (s) => document.querySelector(s),
  all = (s) => [...document.querySelectorAll(s)];
const pages = document.documentElement.hasAttribute("data-pages");
const service =
  document.querySelector('meta[name="cellwork-service"]')?.content || "";
export const isStatic = pages && !service;
const base = pages ? new URL(".", import.meta.url).pathname.slice(0, -1) : "";
export function site(url) {
  if (!pages || !url.startsWith("/")) return url;
  const dynamic = url.match(/^\/generations\/(\d+)(\/replay)?(\?.*)?$/);
  if (dynamic)
    return (
      base +
      (dynamic[2] ? "/replay/" : "/generations/") +
      "?run=" +
      dynamic[1] +
      (dynamic[3] ? "&" + dynamic[3].slice(1) : "")
    );
  const route = url.replace(
    /^\/(methods|shared|generations|privacy|verify|replay)(?=[?#]|$)/,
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
export const zh = localStorage.getItem("language") === "zh",
  t = (en, cn) => (zh ? cn : en);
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
  t("Fig. ", "图 ") +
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
  t("Colony grid", "细胞网格") +
  '"></canvas>';
export const main = (html) => {
  $("main").innerHTML = html;
};
export const set = (id, value) => {
  $("#" + id).textContent = value;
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
export async function copy(url = location.href) {
  try {
    await navigator.clipboard.writeText(url);
    notice(t("Link copied", "链接已复制"));
  } catch {
    prompt(t("Copy link", "复制链接"), url);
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
export async function get(url, body) {
  if (isStatic && url.startsWith("/api/")) {
    if (!body && url === "/api/runs") return [];
    if (!body && url === "/api/identity") return get("/links.json");
    throw Error("offline");
  }
  const r = await fetch(
    service && url.startsWith("/api/") ? service + url : site(url),
    {
      signal: AbortSignal.timeout(12000),
      ...(body
        ? {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body),
          }
        : {}),
    },
  );
  const j = await r.json();
  if (!r.ok) throw Error(j.error);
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
) {
  if (!worker) {
    worker = new Worker(site("/worker.js"), { type: "module" });
    worker.onmessage = ({ data }) => {
      const [resolve, reject] = pending.get(data.id);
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
    pending.set(++id, [resolve, reject]);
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
export function render(canvas, s, rect = null, diff = null) {
  const ctx = canvas.getContext("2d"),
    n = W * H,
    active = s.length === n * 3;
  ctx.clearRect(0, 0, 1600, 960);
  for (let i = 0; i < n; i++) {
    const value = s[i];
    if (
      diff
        ? value === diff[i] &&
          (!active ||
            (s[i + n] === diff[i + n] && s[i + 2 * n] === diff[i + 2 * n]))
        : !value
    )
      continue;
    const pulse = active ? s[i + n] : 0,
      rest = active ? s[i + 2 * n] : 0;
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
  if (rect) {
    const box = [rect.x * 10, rect.y * 10, rect.size * 10, rect.size * 10];
    ctx.fillStyle = "#0008";
    ctx.fillRect(...box);
    ctx.strokeStyle = "#fff";
    ctx.lineWidth = 3;
    ctx.setLineDash([9, 6]);
    ctx.strokeRect(...box);
    ctx.setLineDash([]);
  }
}
export function chart(r, events, at) {
  const c = $("#chart"),
    ctx = c.getContext("2d"),
    max = r.history.reduce((n, h) => Math.max(n, h[1]), 1),
    x = (v) => (v / Math.max(1, r.step)) * 1196 + 2,
    y = (v) => 215 - (v / max) * 201;
  ctx.clearRect(0, 0, 1200, 225);
  ctx.beginPath();
  ctx.strokeStyle = "#aaa";
  ctx.lineWidth = 3;
  let prior = 1;
  for (const [step, n] of r.history) {
    ctx.lineTo(x(step), y(prior));
    ctx.lineTo(x(step), y(n));
    prior = n;
  }
  ctx.lineTo(x(r.step), y(prior));
  ctx.stroke();
  ctx.fillStyle = "#f7931a";
  for (const e of events) ctx.fillRect(x(e.step) - 2, 0, 4, 224);
  ctx.fillStyle = "white";
  ctx.fillRect(x(at) - 1, 1, 2, 223);
}
export const timeline =
  '<canvas width="1200" height="225" id="chart" aria-label="' +
  t(
    "Living cells by step. Orange lines mark strokes.",
    "活细胞数量随步数变化。橙线标记擦除。",
  ) +
  '"></canvas><input id="timeline" type="range" min="0" aria-label="' +
  t("Simulation step", "模拟步") +
  '">';
export const stepText = (n) => t("Step ", "第 ") + fmt(n) + t("", " 步");
export const modelText = (m) => m.toUpperCase();
export function error(e) {
  console.warn(e.message);
  main(
    title(
      t("The experiment is paused", "实验已暂停"),
      e.message === "hash"
        ? t("Model integrity check failed.", "模型完整性检查失败。")
        : t(
            "The record, model or connection is unavailable. No missing steps were invented.",
            "无法获取记录、模型或连接。缺失的步骤不会被填补。",
          ),
    ) +
      btn("retry", t("Retry", "重试")) +
      " " +
      link("/", t("Experiment", "实验")),
  );
  on("retry", () => location.reload());
}
export const rule = t(
  "A stroke recovers when at least 90% of the cells it removed are occupied for three consecutive steps.",
  "被擦掉的位置至少有 90% 连续三步重新存活，才算恢复。",
);
export const question = t("What did this stroke change?", "这一笔改变了什么？");
export const explanation = t(
  "Replay the same run twice. Keep every event in the first replay. In the second, skip just the stroke you selected. Compare the two colonies at the same step.",
  "把同一场实验放两遍。第一遍保留所有操作，第二遍只跳过你选中的这一笔。停在同一步，看看两群细胞差在哪里。",
);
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
export async function checked(g, m, fast = false) {
  if (
    g.count !== g.events.length ||
    g.events.some((e) => e.generation !== g.id)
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
