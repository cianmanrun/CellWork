import {
  $,
  fmt,
  grid,
  render,
  load,
  compute,
  on,
  set,
  btn,
  link,
  localLink,
  stepText,
} from "./ui.js";
// Same seed and injury time in both runs. No recorded frames or stored outcomes.
export function assay() {
  return `<section id="assay"><div class="label">Lab 3 · Two colonies</div>
 <h2>Can a colony heal and still die?</h2>
 <p>Both colonies start from the same pixel. At step 100, one loses an 8 × 8 square from its center. The other loses a 16 × 16 square. Press Run both to watch the next 300 steps.</p>
 <div class="pair">${[8, 16].map((size, i) => `<figure><div class="row"><h3>${size} × ${size}</h3><output id="assay-live-${i}"></output></div>${grid("assay-" + i)}<figcaption id="assay-status-${i}"></figcaption></figure>`).join("")}</div>
 <input id="assay-time" type="range" min="0" max="400" value="100" aria-label="Paired experiment step">
 <div class="controls">${btn("assay-play", "Run both", "primary") + btn("assay-start", "At injury") + btn("assay-end", "See outcome")}<output id="assay-step"></output></div></section>`;
}
export async function mountAssay() {
  const m = await load("cw3"),
    logs = [8, 16].map((size) => [
      { seq: 1, step: 100, x: 80 - size / 2, y: 48 - size / 2, size },
    ]);
  let at = 100,
    playing = false,
    timer,
    rev = 0;
  function stop() {
    playing = false;
    clearTimeout(timer);
    set("assay-play", "Run both");
  }
  async function draw(step) {
    const stamp = ++rev;
    const pair = await Promise.all(
      logs.map((log) =>
        compute(m, log, step, 0, false, null, null, "assay" + log[0].size),
      ),
    );
    if (stamp !== rev) return;
    at = step;
    $("#assay-time").value = at;
    set("assay-step", stepText(at));
    pair.forEach((r, i) => {
      render($("#assay-" + i), r.s);
      const hit = r.hits[0];
      set("assay-live-" + i, fmt(r.live) + " living");
      const status =
        hit?.end > 0
          ? "Closed at " + stepText(hit.end)
          : hit
            ? "Open wound"
            : "Intact";
      $("#assay-status-" + i).innerHTML =
        "<span>" +
        status +
        (r.live ? "" : " · Extinct at " + stepText(r.step)) +
        "</span>" +
        link(localLink(m, logs[i], 400, 1, at), "Replay without the cut");
    });
    if (step === 400) stop();
    if (playing) timer = setTimeout(() => draw(Math.min(400, step + 2)), 60);
  }
  on("assay-play", () => {
    if (playing) return stop();
    playing = true;
    set("assay-play", "Pause");
    draw(at >= 400 ? 95 : at);
  });
  on("assay-start", () => {
    stop();
    draw(100);
  });
  on("assay-end", () => {
    stop();
    draw(400);
  });
  $("#assay-time").onchange = (e) => {
    stop();
    draw(+e.target.value);
  };
  await draw(100);
}
