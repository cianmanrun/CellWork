import { $, all, on, set, fmt } from "./ui.js";
import { W, H, N } from "./engine.js";

// Read the same planes used by the simulator. Never advance a second clock.
export function scopeTools(canvas, active, read, jump, redraw) {
  let x = 80,
    y = 48,
    layer = -1,
    previous = "";
  const detail = $("#detail-grid"),
    ctx = detail.getContext("2d");
  const controls = all(".layers button");
  controls.forEach(
    (el, index) =>
      (el.onclick = () => {
        layer = index - 1;
        controls.forEach((b) => (b.ariaPressed = String(b === el)));
        set(
          "field-note",
          [
            "The colony combines all cell signals in one image.",
            active
              ? "Brighter cells have more energy for growth."
              : "Brighter cells carry a stronger signal.",
            "Bright cells are sending strong signals to their neighbors.",
            "Brighter cells need more rest before they can fire again.",
            "Bright empty sites have accumulated more energy toward a new cell.",
            "Bright cells are under greater repair stress. Stressed neighbors supply less energy.",
          ][index],
        );
        redraw();
      }),
  );
  function point(event) {
    const bounds = event.currentTarget.getBoundingClientRect();
    x = Math.min(
      W - 1,
      Math.max(
        0,
        Math.floor(((event.clientX - bounds.left) * W) / bounds.width),
      ),
    );
    y = Math.min(
      H - 1,
      Math.max(
        0,
        Math.floor(((event.clientY - bounds.top) * H) / bounds.height),
      ),
    );
    if (
      event.currentTarget !== canvas ||
      !canvas.classList.contains("interactive") ||
      event.pointerType === "touch" ||
      canvas.matches(":focus")
    )
      redraw();
  }
  canvas.addEventListener("pointermove", point);
  canvas.addEventListener("pointerdown", point);
  const plane = $("#plane");
  plane.addEventListener("pointermove", point);
  plane.addEventListener("pointerdown", point);
  plane.tabIndex = 0;
  plane.setAttribute("aria-label", "Inspect a cell with the arrow keys");
  plane.addEventListener("keydown", (e) => {
    if (!e.key.startsWith("Arrow")) return;
    e.preventDefault();
    x = Math.max(
      0,
      Math.min(W - 1, x + (e.key === "ArrowRight") - (e.key === "ArrowLeft")),
    );
    y = Math.max(
      0,
      Math.min(H - 1, y + (e.key === "ArrowDown") - (e.key === "ArrowUp")),
    );
    redraw();
  });
  function probe() {
    const state = read().s;
    set(
      "xy",
      "x " + String(x).padStart(3, "0") + "  y " + String(y).padStart(2, "0"),
    );
    const index = y * W + x;
    for (let i = 0; i < controls.length - 1; i++) {
      const n = state[index + i * N];
      set("value" + i, n);
      $("#bar" + i).style.width = (100 * n) / 255 + "%";
    }
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, 130, 130);
    const x0 = Math.max(0, x - 6),
      y0 = Math.max(0, y - 6),
      x1 = Math.min(W, x + 7),
      y1 = Math.min(H, y + 7);
    ctx.drawImage(
      canvas,
      10 * x0,
      10 * y0,
      10 * (x1 - x0),
      10 * (y1 - y0),
      10 * (x0 - x + 6),
      10 * (y0 - y + 6),
      10 * (x1 - x0),
      10 * (y1 - y0),
    );
    ctx.strokeStyle = "#fff";
    ctx.lineWidth = 2;
    ctx.strokeRect(59, 59, 12, 12);
  }
  function update(view, events) {
    const key = [
      events.length,
      view.hits.length,
      view.live === 0,
      view.recovered,
      view.step < 200 ? view.step : Math.floor(view.step / 100),
      view.history.length > 3500,
    ].join("/");
    if (previous === key) return;
    previous = key;
    const log = [[0, "One pixel", "seed"]];
    const milestones = [128, 512, 1024, 2048, 4096, 5000];
    // History can be downsampled on long runs. Label only actual observations.
    let i = 0;
    for (const [step, pop] of view.history) {
      if (pop >= milestones[i]) {
        log.push([step, fmt(pop) + " living cells", "growth"]);
        while (pop >= milestones[i]) i++;
      }
      if (i >= 6) break;
    }
    const hits = new Map(view.hits.map((h) => [h.seq, h]));
    for (const e of events) {
      if (e.step > view.step) break;
      const hit = hits.get(e.seq);
      log.push([
        e.step,
        "Cut #" + e.seq + " · −" + e.removed + " cells",
        "damage",
      ]);
      if (hit?.end >= 0 && hit?.end != null)
        log.push([hit.end, "Cut #" + e.seq + " healed", "repaired"]);
    }
    if (!view.live) log.push([view.step, "Colony extinct", "damage"]);
    const list = log.sort((a, b) => a[0] - b[0]).reverse();
    const el = $("#activity");
    const html = list
      .slice(0, 60)
      .map(
        ([step, name, type]) =>
          `<button type="button" data-at="${step}" class="${type}" title="Inspect step ${step}"><time>${String(step).padStart(5, "0")}</time><i></i><span>${name}</span></button>`,
      )
      .join("");
    if (html !== el.lastMarkup) {
      el.innerHTML = html;
      el.lastMarkup = html;
    }
  }
  on("activity", (e) => {
    const el = e.target.closest("button");
    if (el) jump(+el.dataset.at);
  });
  return { probe, update, layer: () => layer };
}
