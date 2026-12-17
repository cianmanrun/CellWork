import {
  $,
  t,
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
  return `<section id="assay"><div class="label">CW3 / ${t("Paired experiment", "配对实验")}</div>
 <h2>${t("Can a closed wound still be fatal?", "伤口愈合后，还会死亡吗？")}</h2>
 <p>${t("Two colonies. One seed rule. At step 100 the same center loses either 8 × 8 or 16 × 16 cells. Follow both for 300 more steps.", "两组细胞从相同种子出发，在第 100 步分别擦除中心 8 × 8 和 16 × 16 区域。继续观察 300 步。")}</p>
 <div class="pair">${[8, 16].map((size, i) => `<figure><div class="row"><h3>${size} × ${size}</h3><output id="assay-live-${i}"></output></div>${grid("assay-" + i)}<figcaption id="assay-status-${i}"></figcaption></figure>`).join("")}</div>
 <input id="assay-time" type="range" min="0" max="400" value="100" aria-label="${t("Paired experiment step", "配对实验步数")}">
 <div class="controls">${btn("assay-play", t("Run both", "同时运行"), "primary") + btn("assay-start", t("At injury", "回到损伤")) + btn("assay-end", t("See outcome", "查看结果"))}<output id="assay-step"></output></div></section>`;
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
    set("assay-play", t("Run both", "同时运行"));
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
      set("assay-live-" + i, fmt(r.live) + t(" living", " 存活"));
      const status =
        hit?.end > 0
          ? t("Closed at ", "闭合于 ") + stepText(hit.end)
          : hit
            ? t("Open wound", "损伤未恢复")
            : t("Intact", "未受损");
      $("#assay-status-" + i).innerHTML =
        "<span>" +
        status +
        (r.live ? "" : t(" · Extinct at ", " · 全灭于 ") + stepText(r.step)) +
        "</span>" +
        link(
          localLink(m, logs[i], 400, 1, at),
          t("Control replay", "对照回放"),
        );
    });
    if (step === 400) stop();
    if (playing) timer = setTimeout(() => draw(Math.min(400, step + 2)), 60);
  }
  on("assay-play", () => {
    if (playing) return stop();
    playing = true;
    set("assay-play", t("Pause", "暂停"));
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
