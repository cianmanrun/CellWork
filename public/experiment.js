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
  let g = shared ? await get("/api/runs/" + (id || runs[0].id)) : null;
  const sandbox = g?.network === "sandbox",
    detail = !!id,
    model = await load(g?.model || q.get("model") || "cw1", g?.sha);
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
    r = shared ? await checked(g, model) : await compute(model, [], 0),
    view = r;
  let size = 16,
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
  const label = t("Erase selection", "擦除选区内的细胞");
  main(
    intro +
      `<div class="experiment"><figure>${grid("grid", !detail)}${cap(1, '<span id="fig"></span>', model.version.toUpperCase())}</figure>
 <aside><div class="row"><h3>${mode}</h3>${shared ? "<code>#" + g.id + "</code>" : btn("reset", t("Reset", "重置"), "text")}</div>
 <p>${detail ? t("Read-only record. Start an independent copy to try another cut.", "只读记录。可在独立副本中尝试其他擦除。") : shared ? (sandbox ? t("Shared on this server only. No blockchain or fees.", "仅在本服务器共享。不写入区块链，不收费。") : g.network + " · " + t("Preview before signing. The colony may change.", "签名前预览，生效时细胞群可能改变。")) : t("Select a region to erase. Your changes stay in this browser.", "选中一块区域，再擦掉里面的细胞。只有你能看到这次变化。")}</p>
 <dl>${stat(t("Grid size", "网格尺寸"), "160 × 96") + stat(t("Living cells", "活细胞数"), "", "live") + stat(detail ? t("Simulation step", "模拟步") : t("In selection", "选区内活细胞"), "", "selected")}</dl>
 ${
   detail
     ? link(local, t("Run a local copy", "运行本地副本")) +
       " · " +
       link("/verify?id=" + id, t("Verify", "核验")) +
       '<div class="controls">' +
       btn("copy", t("Copy link", "复制链接")) +
       btn("start", t("Replay", "回放")) +
       "</div>"
     : `<div class="row tool"><b>${t("Eraser size", "橡皮擦尺寸")}</b><small class="mono">${t("cells", "格")}</small></div>
 <div class="segments">${[4, 8, 16].map((n) => '<button aria-pressed="' + (n === 16) + '">' + n + " × " + n + "</button>").join("")}</div>
 <div class="actions">${btn("erase", shared && !sandbox ? t("Review transaction", "核对交易") : label, "primary") + btn("clear", t("Clear", "取消"), "text")}</div>`
 }
 <div role="status" id="feedback"></div><a class="next" href="${site(shared ? local : isStatic ? "/generations" : "/shared")}">${isStatic ? t("Compare models", "比较模型") : shared ? t("Local trial", "本地试验") : runs[0]?.network === "sandbox" ? t("Open shared sandbox", "打开共享沙盒") : t("Open shared experiment", "打开公共实验")}</a>
 <div id="sync" role="status"></div><div id="receipt"></div></aside></div>
 <section class="split summary"><div><div class="label">${t("Research question", "研究问题")}</div><h2>${question}</h2></div>
 <div><p>${explanation}</p>${link("/methods#recovery", t("Read the method", "阅读方法"))}</div></section>
 <section><div class="row"><h2>${t("Experiment record", "实验记录")}</h2><output id="position"></output></div>
 <div class="controls">${!shared ? btn("pause", "") + btn("step", t("Single step", "单步")) : ""}${btn("back", t("Back to live", "返回实时画面")) + btn("replay", t("Open replay", "打开回放")) + btn("download", t("Download run data", "下载实验数据"), "text")}</div>
 <div class="split"><div>${timeline}<small>${t("Living cells by step · vertical marks indicate strokes.", "活细胞数与模拟步 · 竖线标记擦除。")}</small></div>
 <dl>${stat(t("Survival time", "存活时间"), "", "age") + stat(t("Effective strokes", "有效损伤"), "", "damage") + stat(t("Recoveries", "恢复次数"), "", "recovery") + stat(t("Latest damage", "最近损伤"), "", "recent")}</dl></div>
 <p id="outcome"></p><div id="events"></div><div id="beforeAfter" class="pair" hidden></div><p>${rule}</p></section>
 <section class="split"><h2>${t("After the last cell", "最后一个细胞之后")}</h2><div><p>${t("One seed starts with 255 units of signal. Each step, a small neural network determines how far the signal can spread through neighboring cells. An erasure removes the entire state at each selected position.", "种子携带 255 单位信号。每一步，微型神经网络决定信号能在邻居之间传播多远。擦除会清空选中位置的全部细胞状态。")}</p><p>${t("Zero living cells ends the run. A later model can learn from damaged states, but it cannot change this history.", "活细胞归零，实验结束。下一版模型可以从受损状态学习，但不能更改这次历史。")}</p>${link("/verify" + (g ? "?id=" + g.id : ""), t("Verify the evidence", "核验数据"))}</div></section>`,
  );
  const canvas = $("#grid"),
    feedback = (s) => set("feedback", s);
  function preview() {
    render(canvas, view.s, rect);
    const n = rect ? indices(rect).filter((i) => view.s[i]).length : 0;
    set("selected", detail ? view.step : fmt(n) + t(" cells", " 格"));
    set(
      "fig",
      (rect
        ? "(" + rect.x + ", " + rect.y + ") · " + size + " × " + size
        : stepText(view.step)) +
        " · " +
        (detail ? mode : t("Select a region on the grid", "在网格上选择区域")),
    );
    if (!detail) {
      $("#erase").disabled =
        !rect ||
        !n ||
        !connected ||
        at !== null ||
        sending ||
        !view.live ||
        g?.stop != null ||
        view.step < (g?.config.open || 0);
      $("#clear").disabled = !rect && !armed;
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
    set("live", fmt(view.live));
    set("position", stepText(view.step));
    set(
      "age",
      ((view.step * (g?.config.tick || 125)) / 1000).toFixed(2) +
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
      set("pause", paused ? t("Resume", "继续") : t("Pause", "暂停"));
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
      if (sending || !rect || at !== null || $("#erase").disabled) return;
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
      const next = await checked(update, model),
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
    on("reset", async () => {
      revision++;
      paused = true;
      at = null;
      events = [];
      r = view = await compute(model, [], 0);
      clear();
      paint();
      list();
    });
    setInterval(() => {
      if (!paused && !document.hidden) advance();
    }, 125);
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
