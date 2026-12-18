import { aggregate } from "./token-proof.js";
export const date = (t) =>
  new Date(t * 1000).toISOString().slice(0, 16).replace("T", " ");
export const num = (n, dp = 2) =>
  Number(n).toLocaleString("en-US", { maximumFractionDigits: dp });
export const price = (n) =>
  "$" +
  Number(n).toFixed(
    Math.max(2, Math.min(12, 3 - Math.floor(Math.log10(n || 1)))),
  );
const compact = (n) =>
  n >= 1e6
    ? num(n / 1e6, 2) + "M"
    : n >= 1000
      ? num(n / 1000, 1) + "K"
      : num(n, 0);
export function marketChart(root) {
  const canvas = root.querySelector("canvas"),
    ctx = canvas.getContext("2d"),
    read = root.querySelector("output"),
    note = root.querySelector(".market-message");
  let rows = [],
    events = [],
    period = 60,
    mode = "Area",
    cursor = null,
    centres = [];
  function paint() {
    const w = canvas.clientWidth,
      h = canvas.clientHeight,
      dpr = Math.min(2, window.devicePixelRatio || 1);
    if (!w || !h) return;
    if (
      canvas.width !== Math.round(w * dpr) ||
      canvas.height !== Math.round(h * dpr)
    ) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    if (!rows.length) {
      read.textContent = "";
      return;
    }
    const narrow = w < 600,
      right = w - (narrow ? 82 : 103),
      left = 10,
      top = 29,
      bottom = h - 74;
    const m = rows.length,
      first = rows[0][0],
      end = rows[m - 1][0],
      step = (right - left) / ((end - first) / period + 1);
    const X = (t) => left + ((t - first) / period + 0.5) * step;
    centres = rows.map((a) => X(a[0]));
    const high = Math.max(...rows.map((r) => (mode === "Area" ? r[4] : r[2]))),
      low = Math.min(...rows.map((r) => (mode === "Area" ? r[4] : r[3])));
    const pad = Math.max((high - low) * 0.08, high * 0.001);
    const min = Math.max(0, low - pad),
      max = high + pad;
    const Y = (v) => bottom - ((v - min) / (max - min)) * (bottom - top);
    const text = (s, x, y, color = "#999", align = "left") => {
      ctx.font = (narrow ? 10 : 12) + "px Plex, monospace";
      ctx.fillStyle = color;
      ctx.textAlign = align;
      ctx.fillText(s, x, y);
    };
    const line = (x, y, x2, y2, color, width = 1) => {
      ctx.beginPath();
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.moveTo(x, y);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    };
    for (let i = 0; i < 5; i++) {
      const v = max - (i * (max - min)) / 4;
      line(0, Y(v), right, Y(v), "#1c1c1c");
      text(price(v), w - 1, Y(v) + 4, "#aaa", "right");
    }
    const tickCount = Math.min(narrow ? 3 : 6, m);
    for (let i = 0; i < tickCount; i++) {
      const j =
        tickCount === 1 ? 0 : Math.round((i * (m - 1)) / (tickCount - 1));
      const label = date(rows[j][0]).slice(
        end - first >= 86400 ? 5 : 11,
        end - first >= 86400 ? 10 : 16,
      );
      text(
        label,
        i === 0 ? 0 : i === tickCount - 1 ? right : centres[j],
        h - 5,
        "#aaa",
        !i ? "left" : i === tickCount - 1 ? "right" : "center",
      );
    }
    text("UTC", w - 1, h - 5, "#999", "right");
    const vmax = Math.max(...rows.map((r) => r[5]), 1),
      bar = Math.max(1, Math.min(20, step * 0.68));
    rows.forEach(([t, o, hi, lo, c, v], i) => {
      const x = centres[i];
      ctx.fillStyle = c >= o ? "#83531f" : "#484848";
      ctx.fillRect(x - bar / 2, h - 27, bar, (-v / vmax) * 35);
      if (mode === "Candles") {
        const col = c >= o ? "#f7931a" : "#b2b2b2";
        line(x, Y(hi), x, Y(lo), col, 1.2);
        ctx.fillStyle = col;
        ctx.fillRect(
          x - bar / 2,
          Math.min(Y(o), Y(c)),
          bar,
          Math.max(1, Math.abs(Y(o) - Y(c))),
        );
      }
    });
    if (mode === "Area") {
      ctx.beginPath();
      rows.forEach((r, i) => ctx.lineTo(centres[i], Y(r[4])));
      ctx.strokeStyle = "#f7931a";
      ctx.lineWidth = 2;
      ctx.lineJoin = "round";
      ctx.stroke();
      ctx.lineTo(centres.at(-1), bottom);
      ctx.lineTo(centres[0], bottom);
      ctx.closePath();
      ctx.fillStyle = "#f7931a17";
      ctx.fill();
      ctx.fillStyle = "#f7931a";
      ctx.fillRect(centres.at(-1) - 3, Y(rows.at(-1)[4]) - 3, 6, 6);
    }
    const badges = new Map();
    for (const e of events) {
      const bucket = e.time - (e.time % period);
      if (bucket < first || bucket > end) continue;
      const x = X(bucket);
      const near = [...badges.keys()].find((z) => Math.abs(z - x) < 24);
      badges.set(near ?? x, (badges.get(near ?? x) || 0) + 1);
    }
    for (const [x, n] of badges) {
      line(x, 20, x, bottom, "#82501f");
      text(n > 1 ? "×" + n : "◆", x, 14, "#f7931a", "center");
    }
    const current =
      cursor === null ? m - 1 : Math.max(0, Math.min(m - 1, cursor));
    const [t, o, hi, lo, c, v] = rows[current],
      x = centres[current];
    if (cursor !== null) {
      ctx.setLineDash([3, 4]);
      line(x, 22, x, h - 22, "#888");
      line(0, Y(c), right, Y(c), "#777");
      ctx.setLineDash([]);
      ctx.fillStyle = "#fff";
      ctx.fillRect(x - 3, Y(c) - 3, 6, 6);
    }
    read.replaceChildren();
    for (const [key, value] of [
      ["", date(t) + " UTC"],
      ["O", price(o)],
      ["H", price(hi)],
      ["L", price(lo)],
      ["C", price(c)],
      ["Vol", "$" + compact(v)],
    ]) {
      const s = document.createElement("span");
      s.textContent = (key ? key + " " : "") + value;
      read.append(s);
    }
    const burns = events.filter((e) => e.time - (e.time % period) === t).length;
    if (burns) {
      const b = document.createElement("b");
      b.textContent = burns + " burn" + (burns === 1 ? "" : "s");
      read.append(b);
    }
    canvas.setAttribute(
      "aria-label",
      "USD price. " +
        [...read.children].map((s) => s.textContent).join(", ") +
        ". Use arrow keys to inspect.",
    );
  }
  function move(event) {
    if (!rows.length) return;
    const x = event.clientX - canvas.getBoundingClientRect().left;
    cursor = centres.reduce(
      (best, z, i) =>
        Math.abs(z - x) < Math.abs(centres[best] - x) ? i : best,
      0,
    );
    paint();
  }
  canvas.onpointermove = move;
  canvas.onpointerdown = move;
  canvas.onpointerleave = (e) => {
    if (e.pointerType !== "touch") {
      cursor = null;
      paint();
    }
  };
  canvas.onblur = () => {
    cursor = null;
    paint();
  };
  canvas.onkeydown = (e) => {
    if (
      !rows.length ||
      !["ArrowLeft", "ArrowRight", "Home", "End", "Escape"].includes(e.key)
    )
      return;
    e.preventDefault();
    const last = rows.length - 1;
    cursor =
      e.key === "Escape"
        ? null
        : e.key === "Home"
          ? 0
          : e.key === "End"
            ? last
            : Math.min(
                last,
                Math.max(
                  0,
                  (cursor ?? last) + (e.key === "ArrowLeft" ? -1 : 1),
                ),
              );
    paint();
  };
  new ResizeObserver(paint).observe(canvas);
  document.fonts.ready.then(paint);
  return (data, sec, style, burns, message) => {
    if (period !== sec || !data.length) cursor = null;
    period = sec;
    mode = style;
    events = burns;
    rows = aggregate(data, sec).slice(-180);
    note.textContent = message;
    note.hidden = !message;
    if (!rows.length) centres = [];
    paint();
  };
}
