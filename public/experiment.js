import {
  $,
  all,
  t,
  q,
  path,
  site,
  isStatic,
  main,
  btn,
  title,
  stat,
  link,
  cap,
  grid,
  set,
  on,
  fmt,
  render,
  chart,
  timeline,
  stepText,
  load,
  get,
  compute,
  checked,
  rule,
  question,
  explanation,
  localLink,
  save,
  copy,
  notice,
  dt,
  error,
} from "./ui.js";
import { indices, W, H, hash } from "./engine.js";
import { wallet } from "./wallet.js";
export async function experiment(shared, id) {
  let runs = [],
    offline = false;
  try {
    runs = await get("/api/runs");
  } catch {
    offline = true;
  }
  if (
    !shared &&
    !q.has("local") &&
    runs[0]?.network &&
    runs[0].network !== "sandbox" &&
    runs[0].stop === null
  )
    shared = true;
  if (shared && !runs.length)
    return main(
      title(
        t("Shared experiment", "公共实验"),
        offline
          ? t("Cannot reach the shared service.", "公共服务暂时无法连接。")
          : t(
              "The first shared run hasn’t started. Try a local run while you wait.",
              "第一代公共实验还没开始。可以先在本地试一试。",
            ),
      ) + link("/?local", t("Local trial", "本地试验")),
    );
  let g = shared
    ? await get("/api/runs/" + (id || runs[0].id) + "?resume=1")
    : null;
  const sandbox = g?.network === "sandbox",
    detail = !!id,
    model = await load(g?.model || q.get("model") || "cw3", g?.sha);
  const mode = !shared
    ? t("Local trial", "本地试验")
    : sandbox
      ? t("Shared sandbox", "共享沙盒")
      : t("Shared experiment", "公共实验");
  const intro = detail
    ? title(
        t("Generation ", "第 ") + id + t("", " 代"),
        mode +
          " · " +
          g.network +
          " · " +
          dt(g.started) +
          " · " +
          (g.stop === null
            ? t("Active", "进行中")
            : dt(g.started + g.stop * g.config.tick)),
      )
    : title(
        t(
          "One pixel against the entire internet.",
          "一个像素，对抗整个互联网。",
        ),
        t(
          "A colony grows from a single cell. How much can you erase before it stops growing back?",
          "一个细胞慢慢长成一群。你能擦掉多少，它才再也长不回来？",
        ),
      );
  let events = g?.events || [],
    r = shared ? await checked(g, model, true) : await compute(model, [], 0),
    view = r;
  const seedView = r;
  let size = 8,
    rect = null,
    armed = false,
    paused = matchMedia("(prefers-reduced-motion: reduce)").matches,
    at = null,
    busy = false,
    sending = false,
    connected = !g || g.synced,
    last = Date.now();
  const local = "/?local&model=" + model.version;
  const url = (e, pos = e?.step ?? view.step) =>
    shared
      ? "/generations/" +
        g.id +
        "/replay?step=" +
        pos +
        "&event=" +
        (e?.seq || 0)
      : localLink(model, events, r.step, e?.seq || 0, pos);
  document.body.classList.add("observatory");
  const tickMs = g?.config.tick || 65;
  const active = model.rule === "excitable-v1";
  const badge = shared ? mode : t("Local experiment", "本地实验");
  const buttonLabel = t("Erase cells", "擦除细胞");
  const strokeLabel =
    shared && !sandbox
      ? t("Review transaction", "核对交易")
      : t("Confirm erasure", "确认擦除");
  const options = [4, 8, 16]
    .map(
      (n) =>
        '<button aria-label="' +
        n +
        " × " +
        n +
        '" aria-pressed="' +
        (n === 8) +
        '">' +
        n +
        "</button>",
    )
    .join("");
  const icon = (d) =>
    '<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' +
    d +
    '"/></svg>';
  const action = detail
    ? btn("start", t("Replay", "回放"), "primary") +
      btn("copy", t("Copy link", "复制链接"))
    : btn("erase", buttonLabel, "primary") +
      btn("clear", t("Cancel", "取消"), "text");
  const readout = (name, id) =>
    `<div><small>${name}</small><output id="${id}">—</output></div>`;
  main(`<div class="stage">
    <div class="statement"><div class="eyebrow"><i></i>${t("Artificial life experiment", "人工生命实验")}</div>
    ${
      detail
        ? intro
        : `<h1>${t("One pixel <br>against the <br>entire internet", "一个像素，<br>对抗整个互联网")}<span>.</span></h1>
    <p>${t("A single cell grows into a colony. Erase part of it and watch what grows back.", "从一个细胞开始。擦掉一部分，看看哪里会重新长出来。")}</p>`
    }
    <div class="instruments">
      ${!detail ? `<div class="toolrack"><label>${t("Eraser", "橡皮擦")}</label><div class="segments">${options}</div><small>px</small></div>` : ""}
      <div class="actions">${action}${!shared ? btn("reset", icon("M3 10a9 9 0 1 1 2 8M3 4v6h6") + t("Reset", "重置"), "reset") : ""}</div>
      <div id="feedback" role="status"></div>
    </div>
    </div>
    <figure class="scope">
      <div class="scope-head"><span class="mono" id="badge">${badge}</span><span class="mono">${model.version.toUpperCase()} &nbsp; / &nbsp; 160 × 96</span></div>
      <div class="instrument"><i></i><i></i><i></i><i></i>${grid("grid", !detail)}</div>
      <figcaption><span id="fig"></span><span class="scale">16 px</span></figcaption>
    </figure>
  </div>
  <div class="ticker">
    <div class="transport">${!shared ? btn("pause", "", "square") + btn("step", icon("M6 5v14l10-7zM19 5v14"), "square") : ""}<span id="position"></span></div>
    ${readout(t("Living cells", "活细胞数"), "live")}${readout(t("Survival time", "存活时间"), "age")}${readout(t("Strokes", "损伤次数"), "damage")}${readout(t("Recoveries", "恢复次数"), "recovery")}
    <div class="trace"><small>${t("Population", "种群数量")}</small><canvas id="spark" width="320" height="62"></canvas></div>
  </div>
  <div class="context"><span id="sync"></span><span id="receipt"></span><span>${detail ? link(local, t("Run a local copy", "运行本地副本")) : shared ? link(local, t("Local trial", "本地试验")) : isStatic ? t("Local trial · No shared server connected", "本地试验 · 尚未连接公共服务") : link("/shared", t("Open shared experiment", "打开共享实验"))}</span></div>
  <section class="journal"><div class="label">01 &nbsp; / &nbsp; ${t("Observation log", "观察日志")}</div>
  <div class="row"><h2>${t("Life over time", "生命的轨迹")}</h2><div class="controls">${btn("back", t("Back to live", "返回实时画面")) + btn("replay", t("Open replay", "打开回放")) + btn("download", t("Download run data", "下载实验数据"), "text")}</div></div>
  <div class="split"><div>${timeline}<small>${t("Living cells by step. Orange lines mark erasures.", "活细胞数随步数的变化。橙线标记擦除。")}</small></div><dl>${stat(t("In selection", "选中细胞"), "", "selected") + stat(t("Latest wound", "最近损伤"), "", "recent") + stat(t("Cells changed", "状态改变"), "", "changes") + stat(t("Excited cells", "兴奋细胞"), "", "signal")}</dl></div>
  <p id="outcome"></p><div id="events"></div><div id="beforeAfter" class="pair" hidden></div></section>
  <section class="split summary"><div><div class="label">02 &nbsp; / &nbsp; ${t("Controlled replay", "对照重放")}</div><h2>${question}</h2></div><div><p>${explanation}</p><p>${rule}</p>${link("/generations", t("Compare models", "比较模型"))}</div></section>
  <section class="split"><div><div class="label">03 &nbsp; / &nbsp; ${t("Mechanism", "生长机制")}</div><h2>${t("Beneath the surface", "细胞内部")}</h2></div><div><p>${active ? t("Each position carries a resource level, an excitation signal and a recovery debt. Bright cells are transmitting a signal. Darker orange tissue is recovering or resting. Removing the core can starve the entire colony.", "每个位置都保存资源、兴奋信号和恢复负荷。明亮细胞正在传递信号，暗橙色组织处于恢复或静息状态。移除核心可能让整个细胞群耗尽资源。") : t("This historical model retains its strongest incoming signal. It can reach a fixed point.", "此历史模型保留接收到的最强信号，可能进入固定点。")}</p><div class="controls">${link("/methods", t("Read the method", "阅读方法"))}${link("/verify" + (g ? "?id=" + g.id : ""), t("Verify the record", "核验记录"))}</div></div></section>`);
  if (!shared) {
    $("#step").title = $("#step").ariaLabel = t("Single step", "单步");
    $("#pause").innerHTML = icon("M8 5v14M16 5v14");
  }
  const spark = $("#spark").getContext("2d");
  function drawTrace() {
    const points = r.history.slice(-140);
    const lo = Math.min(...points.map((a) => a[1])),
      hi = Math.max(...points.map((a) => a[1]));
    spark.clearRect(0, 0, 320, 62);
    spark.beginPath();
    spark.strokeStyle = "#F7931A";
    spark.lineWidth = 2;
    points.forEach(([, v], i) =>
      spark.lineTo(
        (i * 318) / Math.max(1, points.length - 1),
        57 - (51 * (v - lo)) / Math.max(1, hi - lo),
      ),
    );
    spark.stroke();
  }
  const canvas = $("#grid"),
    feedback = (s) => set("feedback", s);
  function preview() {
    render(canvas, view.s, rect || canvas.hover);
    const n = rect ? indices(rect).filter((i) => view.s[i]).length : 0;
    set("selected", detail ? view.step : fmt(n) + t(" cells", " 格"));

    set(
      "fig",
      rect
        ? "X " +
            rect.x +
            "   Y " +
            rect.y +
            "   /   " +
            n +
            t(" live", " 个活细胞")
        : detail
          ? mode
          : t("Select a region to erase", "选择区域进行擦除"),
    );
    if (!detail) {
      set(
        "erase",
        rect
          ? strokeLabel
          : armed
            ? t("Select cells", "选择细胞")
            : buttonLabel,
      );
      $("#erase").disabled =
        !!(rect && !n) ||
        !connected ||
        at !== null ||
        sending ||
        !view.live ||
        g?.stop != null ||
        view.step < (g?.config.open || 0);
      $("#clear").hidden = !armed && !rect;
    }
  }
  function paint() {
    if (!shared && events.length)
      $("#events").onclick = (e) => {
        const a = e.target.closest("a");
        if (a) {
          e.preventDefault();
          location.href = site(
            url(events[events.length - 1 - all("#events a").indexOf(a)]),
          );
        }
      };
    set("changes", active ? fmt(view.changed) : "—");
    set("signal", active ? fmt(view.firing) : "—");
    set(
      "badge",
      !view.live
        ? t("Extinct", "已全灭")
        : at !== null
          ? t("History", "历史")
          : !shared && paused
            ? t("Paused", "暂停")
            : badge,
    );
    drawTrace();
    set("live", fmt(view.live));
    set("position", stepText(view.step));
    set(
      "age",
      ((view.step * tickMs) / 1000).toFixed(2) +
        t(" s", " 秒") +
        (shared && !sandbox ? " ≈" : ""),
    );
    set("damage", view.hits.length);
    set("recovery", view.recovered);
    const h = view.hits.at(-1);
    set(
      "recent",
      h
        ? "−" + h.removed + " · " + h.filled + "/" + h.removed
        : t("None", "暂无"),
    );
    set(
      "outcome",
      !view.live
        ? t(
            "The last living cell is gone. Replay the final steps.",
            "最后一个活细胞消失了。回看最后几步。",
          )
        : g?.reason === "closed"
          ? t("Closed by operator.", "运营方已结束本代。")
          : h
            ? t("Last stroke · ", "最近一笔 · ") +
              (h.end === -1
                ? t("Interrupted", "已中断")
                : h.end == null
                  ? t("Recovery not established", "尚未达到恢复标准")
                  : t("Recovered after ", "恢复耗时 ") +
                    (h.end - h.step) +
                    t(" steps", " 步"))
            : "",
    );
    if (shared && !sandbox && !detail) {
      const pending = JSON.parse(
        localStorage.getItem("cellwork-pending") || "null",
      );
      const tx = pending?.sig || localStorage.getItem("cellwork-last-" + g.id);
      if (tx) {
        const found = events.find((e) => e.tx === tx);
        $("#receipt").innerHTML =
          link(
            "https://explorer.solana.com/tx/" +
              encodeURIComponent(tx) +
              "?cluster=" +
              g.network,
            t("View receipt", "查看回执"),
          ) + (found ? " · " + link(url(found), stepText(found.step)) : "");
      }
    }
    if (shared)
      set(
        "sync",
        connected
          ? g.network + " · " + t("Synchronized", "已同步")
          : t("Sync paused. Last checked ", "同步暂停。上次核对 ") +
              dt(last) +
              " · " +
              (g.error || t("offline", "离线")),
      );
    $("#timeline").max = r.step;
    $("#timeline").value = view.step;
    $("#back").hidden = at === null;
    if (!shared) {
      const toggle = paused ? t("Resume", "继续") : t("Pause", "暂停");
      $("#pause").ariaLabel = $("#pause").title = toggle;
      if ($("#pause").dataset.state !== toggle) {
        $("#pause").dataset.state = toggle;
        $("#pause").innerHTML = icon(
          paused ? "M6 4v16l13-8z" : "M8 5v14M16 5v14",
        );
      }
      $("#pause").disabled = !r.live;
      $("#step").disabled = !r.live;
    }
    chart(r, events, view.step);
    preview();
  }
  function list() {
    const cut = events.findLast((e) => e.removed);
    const figures = $("#beforeAfter");
    figures.hidden = !cut;
    if (cut) {
      figures.innerHTML =
        "<figure>" +
        grid("before") +
        cap(2, t("Before stroke", "擦除前"), "#" + cut.seq) +
        "</figure><figure>" +
        grid("after") +
        cap(3, t("After stroke", "擦除后"), "−" + cut.removed) +
        "</figure>";
      Promise.all([
        compute(model, events.slice(0, cut.seq - 1), cut.step),
        compute(model, events.slice(0, cut.seq), cut.step),
      ]).then(([a, b]) => {
        if (cut === events.findLast((e) => e.removed)) {
          render($("#before"), a.s);
          render($("#after"), b.s);
        }
      });
    }
    $("#events").innerHTML = events.length
      ? events
          .slice()
          .reverse()
          .map(
            (e) =>
              `<div class="entry"><code>#${e.seq} · ${stepText(e.step)}</code><span>(${e.x}, ${e.y}) · ${e.size} × ${e.size} · −${e.removed}</span>${link(url(e), t("Replay this stroke", "回到这一笔"))}</div>`,
          )
          .join("")
      : t(
          "No strokes recorded. Select living cells and erase to create a record.",
          "暂无擦除记录。选中活细胞并擦除，即可生成记录。",
        );
  }
  function clear() {
    rect = null;
    canvas.hover = null;
    armed = false;
    canvas.classList.remove("armed");
    feedback("");
    preview();
  }
  function select(x, y) {
    if (at !== null || sending) return;
    rect = {
      x: Math.max(0, Math.min(W - size, x)),
      y: Math.max(0, Math.min(H - size, y)),
      size,
    };
    preview();
    feedback(
      $("#erase").disabled && connected
        ? t(
            "Move over living cells or wait for the opening step.",
            "请移到活细胞上，或等待开放步数。",
          )
        : t("Selection ready. Confirm below.", "已选中，请在下方确认。"),
    );
  }
  if (!detail) {
    const sizes = all(".segments button");
    sizes.forEach(
      (b) =>
        (b.onclick = () => {
          size = parseInt(b.textContent);
          sizes.forEach((a) => (a.ariaPressed = String(a === b)));
          armed = true;
          canvas.classList.add("armed");
          if (rect) select(rect.x, rect.y);
          else
            feedback(t("Tap or drag on the colony.", "点击或拖动选择细胞。"));
          preview();
        }),
    );
    function pointer(e) {
      const b = canvas.getBoundingClientRect();
      select(
        Math.floor(((e.clientX - b.left) * W) / b.width) - size / 2,
        Math.floor(((e.clientY - b.top) * H) / b.height) - size / 2,
      );
    }
    canvas.onpointerdown = (e) => {
      if (e.pointerType === "touch" && !armed) {
        feedback(t("Choose an eraser size first.", "请先选择橡皮擦尺寸。"));
        return;
      }
      canvas.setPointerCapture(e.pointerId);
      pointer(e);
    };
    canvas.onpointerup = () => {
      armed = false;
      canvas.classList.remove("armed");
    };
    canvas.onpointermove = (e) => {
      if (canvas.hasPointerCapture(e.pointerId)) pointer(e);
      else if (!rect && e.pointerType === "mouse" && at === null) {
        const b = canvas.getBoundingClientRect();
        canvas.hover = {
          x: Math.max(
            0,
            Math.min(
              W - size,
              Math.floor(((e.clientX - b.left) * W) / b.width) - size / 2,
            ),
          ),
          y: Math.max(
            0,
            Math.min(
              H - size,
              Math.floor(((e.clientY - b.top) * H) / b.height) - size / 2,
            ),
          ),
          size,
        };
        preview();
      }
    };
    canvas.onpointerleave = () => {
      canvas.hover = null;
      preview();
    };
    canvas.onkeydown = (e) => {
      if (e.key.startsWith("Arrow")) {
        e.preventDefault();
        select(
          (rect?.x ?? 80 - size / 2) +
            (e.key === "ArrowRight") -
            (e.key === "ArrowLeft"),
          (rect?.y ?? 48 - size / 2) +
            (e.key === "ArrowDown") -
            (e.key === "ArrowUp"),
        );
      }
      if (e.key === "Enter") {
        if (rect) $("#erase").click();
        else select(80 - size / 2, 48 - size / 2);
      }
      if (e.key === "Escape") clear();
    };
    on("clear", clear);
    on("erase", async () => {
      if (sending || at !== null || $("#erase").disabled) return;
      if (!rect) {
        armed = true;
        canvas.classList.add("armed");
        canvas.focus({ preventScroll: true });
        feedback(t("Choose a spot on the colony.", "在细胞群上选择一个位置。"));
        return;
      }
      sending = true;
      preview();
      const e = {
        ...rect,
        step: r.step,
        seq: events.length + 1,
        preview: indices(rect).filter((i) => r.s[i]).length,
      };
      try {
        if (shared) {
          const payload = { ...e, generation: g.id, id: crypto.randomUUID() };
          if (sandbox) await get("/api/stroke", payload);
          else if (!(await wallet(g, payload, feedback))) return;
          clear();
          await refresh();
        } else {
          e.removed = indices(e).filter((i) => r.s[i]).length;
          events.push(e);
          r = view = await compute(model, events, e.step);
          clear();
          feedback(
            t("Removed ", "已擦除 ") +
              e.removed +
              t(" living cells.", " 个活细胞。"),
          );
          list();
        }
      } catch (err) {
        feedback(
          t(
            "Not applied or pending. Check the record before retrying.",
            "未生效或仍在确认，请先检查记录。",
          ),
        );
      } finally {
        sending = false;
        paint();
      }
    });
  } else {
    on("copy", () => copy());
    on("start", () => (location.href = site(url(null, 0))));
  }
  let revision = 0;
  async function refresh() {
    try {
      const update = await get("/api/runs/" + g.id + "?from=" + events.length);
      update.events = events.concat(update.events);
      const next = await checked(update, model, true),
        changed = events.length !== update.events.length;
      g = update;
      r = next;
      events = g.events;
      connected = g.synced;
      if (connected) last = Date.now();
      if (at === null) view = r;
      if (changed) {
        list();
        if (rect) {
          clear();
          feedback(
            t("The record changed. Select again.", "记录已更新，请重新选择。"),
          );
        }
      }
    } catch {
      connected = false;
    }
    paint();
  }
  async function advance() {
    if (busy || sending || !r.live || at !== null) return;
    busy = true;
    const rev = revision;
    try {
      const next = await compute(model, events, r.step + 1);
      if (rev === revision && !sending) r = view = next;
      paint();
    } finally {
      busy = false;
    }
  }
  if (!shared) {
    on("pause", () => {
      paused = !paused;
      at = null;
      view = r;
      paint();
    });
    on("step", () => {
      paused = true;
      at = null;
      advance();
    });
    on("reset", () => {
      if (sending) return;
      revision++;
      paused = true;
      at = null;
      events = [];
      r = view = seedView;
      clear();
      paint();
      list();
    });
    setInterval(() => {
      if (!paused && !document.hidden) advance();
    }, tickMs);
  } else if (g.stop === null)
    setInterval(async () => {
      if (!busy && !sending && !document.hidden) {
        busy = true;
        try {
          await refresh();
        } finally {
          busy = false;
        }
      }
    }, 1100);
  $("#timeline").oninput = async (e) => {
    at = Number(e.target.value);
    const rev = ++revision;
    clear();
    const a = await compute(model, events, at);
    if (rev === revision) {
      view = a;
      paint();
    }
  };
  on("back", () => {
    revision++;
    at = null;
    view = r;
    paint();
  });
  on("replay", () => (location.href = site(url(events.at(-1), view.step))));
  on("download", async () => {
    const state = r,
      log = events.slice(),
      a = await compute(model, log, state.step, 0, true);
    save("CellWork-" + (g?.id || "local"), {
      ...(g || {
        format: "cellwork/1",
        model: model.version,
        sha: await hash(JSON.stringify(model)),
        network: "local",
        step: a.step,
        events: log,
        count: log.length,
        live: a.live,
        recovered: a.recovered,
        damage: a.hits.length,
        stateHash: a.stateHash,
        digest: a.digest,
      }),
      weights: model,
      command: "npm run verify -- run.json",
    });
  });
  paint();
  list();
}
