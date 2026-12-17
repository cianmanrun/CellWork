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
  save,
  copy,
  notice,
  dt,
  error,
  manifest,
  esc,
} from "./ui.js";
import { assay, mountAssay } from "./assay.js";
import { Colony, indices, hash, validate, N, features } from "./engine.js";
const cp = t("Copy link", "复制链接"),
  verifyTitle = t("Verify a run", "核验实验"),
  gen = t("Generation", "世代"),
  living = t("Living cells", "活细胞数"),
  steps = t(" steps", " 步");
const empty = isStatic
  ? t(
      "This edition runs in your browser. The shared ledger is offline. Compare the models below.",
      "此版本在浏览器内运行。公共账本未接入，可在下方比较不同模型。",
    )
  : t(
      "The first shared run hasn’t started. Try a local run while you wait.",
      "第一代公共实验还没开始。可以先在本地试一试。",
    );
export async function archive() {
  const runs = await get("/api/runs");
  const choices = (await manifest()).models
    .map((m) => m.id)
    .filter((v) => /^cw[0-9]+$/.test(v))
    .reverse();
  const options = (index) =>
    choices
      .map(
        (id, i) =>
          '<option value="' +
          id +
          '" ' +
          (i === index ? "selected" : "") +
          ">" +
          id.toUpperCase() +
          "</option>",
      )
      .join("");
  main(
    title(
      t("Generations", "世代"),
      t(
        "One seed per run. Death closes a record permanently.",
        "每代只播种一次。死亡后，这一代的记录永久封存。",
      ),
    ) +
      `<div class="row"><label for="filter">${t("Shared records", "共享记录")}</label><select id="filter"><option>${t("All runs", "全部")}</option><option>${t("Active", "进行中")}</option><option>${t("Ended", "已结束")}</option></select></div>
 <div id="records"></div>${assay()}<section><h2>${t("Compare two models", "比较两个模型")}</h2><p>${t("Replay identical cuts across rule families. CW3 learns from CW2 injuries. Compare survival and wound closure, not brightness.", "在同一网格上重放相同损伤。CW3 从 CW2 的受损状态学习。比较存活和伤口修复，亮度不代表强弱。")}</p>
 <div class="controls"><select id="sample" aria-label="${t("Damage series", "损伤序列")}"><option>${t("Held-out stroke", "留出测试")}</option><option>${t("Training strokes", "训练样本")}</option>${runs.map((g) => "<option>" + gen + " " + g.id + "</option>").join("")}</select>
 <select id="left" aria-label="A">${options(1)}</select><select id="right" aria-label="B">${options(0)}</select>${btn("compare", t("Run comparison", "运行对比"), "primary")}</div><div id="results" class="pair"></div></section>`,
  );
  function list() {
    const f = $("#filter").selectedIndex;
    $("#records").innerHTML =
      runs
        .filter((g) => !f || (g.stop === null ? 1 : 2) === f)
        .map(
          (g) =>
            `<section class="split"><div><h3>${link("/generations/" + g.id, gen + " " + g.id)} · ${g.model.toUpperCase()}</h3><p>${g.network} · ${g.stop === null ? t("Active", "进行中") : g.reason === "extinct" ? t("Extinct", "已全灭") : t("Closed", "已封存")} · ${g.synced ? t("Indexed", "已索引") : t("Sync pending", "等待同步")}</p><code>${dt(g.started)}<br>${g.stop === null ? stepText(g.step) : dt(g.started + g.stop * g.config.tick)}</code></div><div><dl>${stat(t("Age", "存活时间"), ((g.step * g.config.tick) / 1000).toFixed(2) + " s") + stat(t("Damage / recovery", "损伤 / 恢复"), g.damage + " / " + g.recovered) + stat(living, fmt(g.live))}</dl><div class="controls">${link("/verify?id=" + g.id, t("Check evidence", "核验记录"))}<button data-id="${g.id}" class="text">${cp}</button></div></div></section>`,
        )
        .join("") ||
      "<p>" +
        (runs.length ? t("No matching records.", "无相符记录。") : empty) +
        "</p>";
    all("[data-id]").forEach(
      (b) =>
        (b.onclick = () =>
          copy(location.origin + site("/generations/" + b.dataset.id))),
    );
  }
  $("#filter").closest(".row").hidden = isStatic;
  $("#filter").onchange = list;
  list();
  mountAssay().catch(() =>
    notice(t("Paired experiment unavailable", "配对实验暂不可用")),
  );
  on("compare", async () => {
    try {
      const data = await manifest(),
        i = $("#sample").selectedIndex;
      let log = i === 0 ? data.holdout : data.trainEvents,
        end = 100;
      if (i > 1) {
        const g = await get("/api/runs/" + runs[i - 2].id);
        await checked(g, await load(g.model, g.sha));
        log = g.events;
        end = g.step;
      }
      $("#results").innerHTML = "";
      for (const side of ["left", "right"]) {
        const m = await load($("#" + side).value),
          r = await compute(m, log, end);
        $("#results").insertAdjacentHTML(
          "beforeend",
          `<figure>${grid(side + "grid")}${cap(2, m.version.toUpperCase(), stepText(r.step))}<dl>${stat(living, r.live) + stat(t("Minimum after first damage", "初次受损后最低值"), r.hits.length ? r.min : "—") + stat(t("Recovered / damage", "恢复 / 损伤"), r.recovered + " / " + r.hits.length) + stat(t("Time to recovery", "恢复耗时"), r.hits.map((h) => (h.end > 0 ? h.end - h.step + steps : "—")).join(", ") || "—")}</dl></figure>`,
        );
        render($("#" + side + "grid"), r.s);
      }
    } catch {
      notice(t("Comparison inputs unavailable.", "缺少对比输入。"));
    }
  });
}
export async function replay(id) {
  let model, events, end, g;
  if (id) {
    g = await get("/api/runs/" + id);
    model = await load(g.model, g.sha);
    await checked(g, model);
    events = g.events;
    end = g.step;
  } else {
    const [v, n, log] = JSON.parse(atob(location.hash.slice(1)));
    model = await load(v);
    end = n;
    events = log.map(([step, x, y, size], i) => ({
      seq: i + 1,
      step,
      x,
      y,
      size,
    }));
    validate(events, end);
    if (end > 1_000_000 || events.length > 5000)
      throw Error("Shared file too large");
  }
  let at = Math.max(0, Math.min(end, Math.floor(+q.get("step") || 0))),
    seq = Number(q.get("event") || 0),
    diff = false,
    timer,
    rev = 0;
  if (!Number.isSafeInteger(seq) || (seq && !events[seq - 1]))
    throw Error("gap");
  const a = t("Recorded replay", "历史回放"),
    b = t("Local simulation", "本地推演");
  main(
    title(question, explanation) +
      `<div class="row"><label>${id ? gen + " " + id : t("Local trial", "本地试验")} · ${model.version.toUpperCase()}</label><select id="which" aria-label="${t("Stroke", "擦除事件")}"><option value="0">${t("Keep all strokes", "保留所有操作")}</option>${events.map((e) => '<option value="' + e.seq + '">#' + e.seq + " · " + stepText(e.step) + " · (" + e.x + ", " + e.y + ")</option>").join("")}</select>${btn("copy", cp, "text")}</div>
 <div class="controls"><button class="mobile" id="switch">${t("Switch view", "切换视图")}</button></div>
 <div id="pair" data-view="a" class="pair"><figure>${grid("a")}${cap(2, a, "A")}<output id="ra"></output></figure><figure>${grid("b")}${cap(3, b, "B")}<output id="rb"></output></figure></div>
 <div class="controls">${btn("play", "", "primary") + btn("prev", "−1") + btn("next", "+1")}<select id="speed" aria-label="${t("Speed", "速度")}"><option>1×</option><option>2×</option><option>4×</option><option>16×</option></select>${btn("align", t("Go to stroke", "定位擦除")) + btn("diff", t("Difference map", "差异图"))}<output id="pos"></output></div>
 ${timeline}<p id="delta"></p><p>${t("Only A follows the full record. B assumes all later actions would still occur at their original positions and steps. Orange marks more resource in B, white more in A. Gray marks equal resource with different excitation or recovery debt.", "只有 A 遵循完整记录。B 假设后续操作仍在原位置、原步数发生。橙色表示 B 的资源更多，白色表示 A 的资源更多。灰色表示资源相同，但兴奋或恢复负荷不同。")}</p>
 ${link(id ? "/generations/" + id : "/?local", t("Back to experiment", "返回实验"))}`,
  );
  const full = await compute(model, events, end);
  $("#which").value = seq;
  $("#timeline").max = end;
  function pause() {
    clearInterval(timer);
    timer = null;
    set("play", t("Play", "播放"));
  }
  async function draw(step) {
    at = Math.max(0, Math.min(end, step));
    const n = ++rev;
    const [l, r] = await Promise.all([
      compute(model, events, at),
      compute(model, events, at, seq),
    ]);
    if (n !== rev) return;
    render($("#a"), l.s);
    render($("#b"), r.s, null, diff ? l.s : null);
    for (const [i, v] of [
      ["ra", l],
      ["rb", r],
    ])
      set(
        i,
        fmt(v.live) +
          " · " +
          t("Recovered ", "已恢复 ") +
          v.recovered +
          "/" +
          v.hits.length +
          (v.live ? "" : t(" · Extinct", " · 已全灭")),
      );
    set("pos", stepText(at));
    set(
      "delta",
      (seq
        ? t("B omits stroke #", "B 跳过第 ") + seq + t("", " 笔")
        : t("No omission", "未跳过任何操作")) +
        " · Δ " +
        living +
        " " +
        (r.live - l.live) +
        " · " +
        t("Unequal states ", "状态不同的位置 ") +
        r.s
          .subarray(0, N)
          .reduce(
            (n, v, i) =>
              n +
              Number(
                v !== l.s[i] ||
                  r.s[N + i] !== l.s[N + i] ||
                  r.s[2 * N + i] !== l.s[2 * N + i],
              ),
            0,
          ),
    );
    $("#timeline").value = at;
    $("#align").disabled = !seq;
    $("#prev").disabled = !at;
    $("#next").disabled = at === end;
    chart(full, events, at);
    history.replaceState(
      null,
      "",
      site(path + "?step=" + at + "&event=" + seq) + location.hash,
    );
    if (at === end) pause();
  }
  on("copy", () => copy());
  on(
    "switch",
    () =>
      ($("#pair").dataset.view = $("#pair").dataset.view === "a" ? "b" : "a"),
  );
  on("align", () => draw(events[seq - 1].step));
  on("diff", () => {
    $("#diff").ariaPressed = String((diff = !diff));
    draw(at);
  });
  on("prev", () => {
    pause();
    draw(at - 1);
  });
  on("next", () => {
    pause();
    draw(at + 1);
  });
  on("play", () => {
    if (timer) return pause();
    if (at === end) at = 0;
    set("play", t("Pause", "暂停"));
    timer = setInterval(() => draw(at + parseInt($("#speed").value)), 140);
  });
  $("#which").onchange = (e) => {
    seq = +e.target.value;
    pause();
    draw(events[seq - 1]?.step ?? at);
  };
  $("#timeline").oninput = (e) => {
    pause();
    draw(+e.target.value);
  };
  pause();
  await draw(at);
}
export async function methods() {
  const text = (id, h, en, cn, extra = "") =>
    `<section id="${id}"><h2>${h}</h2><p>${t(en, cn)}</p>${extra}</section>`;
  const paper = link(
      "https://distill.pub/2020/growing-ca/",
      "Growing Neural Cellular Automata",
    ),
    demo = link(
      "https://davidpreichert.github.io/neural-ca/demo.html",
      t("independent demonstration", "独立交互演示"),
    );
  main(
    title(
      t("Methods", "方法"),
      t(
        "A field guide to one pixel, its eight neighbors and the limits of repair.",
        "从一个像素和八个邻居开始，探索修复的极限。",
      ),
    ) +
      `<div class="controls">${["Local rule", "Damage", "Recovery", "Replay", "Training"].map((v, i) => link("#" + ["rule", "damage", "recovery", "replay", "training"][i], t(v, ["局部规则", "损伤", "恢复", "重放", "训练"][i]))).join(" · ")}</div>` +
      text(
        "rule",
        t("How far can a cell see?", "一个细胞能看多远？"),
        "In " +
          paper +
          ", each cell reads only its own state and its eight neighbors. CellWork uses that same locality with a different learning task. Select a point below. The numbers are hidden signal values. Orange means a value above zero. Step once to see the center change.",
        "在 " +
          paper +
          " 中，每个细胞只读取自身和八个邻居。CellWork 采用相同的局部范围，但学习任务不同。点击下图，数字表示内部信号，橙色表示信号大于零。单步观察中心值如何变化。",
        `<div class="pair"><figure>${grid("lab", true)}${cap(4, t("An independent copy", "独立副本"), "CW3")}</figure><div><code id="probe"></code><div id="zoom"></div><output id="measure"></output></div></div><div class="controls">${btn("once", t("Single step", "单步")) + btn("grow", t("Run 32 steps", "运行 32 步")) + btn("hole", t("Punch hole", "打孔")) + btn("half", t("Cut in half", "切半")) + btn("reset", t("Reset", "重置"))}</div>`,
      ) +
      text(
        "damage",
        t("Why might a gap close?", "缺口为什么可能合上？"),
        "CW3 gives each cell three bytes of state. Its resource feeds nearby growth. Excitation consumes extra resource and produces a refractory debt that inhibits the next pulse. A trained 4–12–2 ReLU network reads living neighbors, local resistance, excited neighbors and debt. It predicts transmission cost and firing drive. A cut clears all three channels. Try the " +
          demo +
          " for a different learned repair task.",
        "CW3 每个位置保存三通道状态。资源供给生长，兴奋消耗更多资源并产生抑制再次兴奋的恢复负荷。经过训练的 4–12–2 ReLU 网络读取活邻居数、局部阻力、兴奋邻居数和恢复负荷，预测传播代价和兴奋驱动。擦除清空三个通道。也可以尝试另一种学习修复的" +
          demo +
          "。",
      ) +
      text(
        "recovery",
        t("What counts as recovery?", "怎样才算恢复？"),
        rule +
          " The denominator includes only positions alive immediately before the cut. A new effective cut that overlaps them interrupts an unfinished measurement. Regaining population does not prove the same signal pattern returned. No living cells ends the run permanently. A cell lives only while its resource exceeds zero. At 233 or above it retains its resource. Removing every such core cell can cause delayed collapse even after a wound closes.",
        rule +
          " 分母只包含擦除前仍存活的选中位置。新有效损伤覆盖这些位置时，中断未结束的测量。数量恢复不代表信号分布完全恢复。没有活细胞时这一代永久结束。资源大于零时细胞存活，达到 233 的核心细胞保留资源。即使伤口已合上，失去全部核心仍可能导致延迟全灭。",
      ) +
      text(
        "replay",
        t("How can everyone reproduce a run?", "所有人如何复现同一代？"),
        "The seed and integer Q10 weights define a deterministic rule. A fixed seed produces the resistance field once. There are no random draws during growth. Update the whole grid, then erase in sequence order. Local time is 65 ms per step, sandbox time defaults to 250 ms. Solana uses finalized slot offsets from initialization plus one. Slot durations are estimates. After reconnecting, clients replay the missing records and compare SHA-256 digests before enabling edits.",
        "种子和 Q10 整数权重确定演算规则。固定种子生成一次阻力场，生长中不抽取随机数。先整网更新，再按序号擦除。本地每步 65 毫秒，沙盒默认 250 毫秒。Solana 使用最终确认槽位与初始化槽位之差加一。槽位时长为估计值。重连后客户端重放缺失记录并核对 SHA-256 摘要，再开放操作。",
        "<p>" +
          t(
            "A Bitcoin inscription can preserve weights, initialization and rule source. Solana can order erasures. The browser computes the grid. A sandbox record makes neither chain claim. Inspect the source for each run.",
            "比特币铭文可保存权重、初始条件和规则源码。Solana 可记录擦除顺序。网格由浏览器计算。沙盒记录没有上链。可逐代检查来源。",
          ) +
          " " +
          link("/verify", t("Verify", "核验")) +
          "</p>",
      ) +
      text(
        "training",
        t(
          "Can the next model survive the same damage?",
          "下一版能挺过同样的损伤吗？",
        ),
        "CW3 trains all network weights on local transport and activation targets, including the edges of two damaged CW2 states. CW1 fits a readout on 4,000 generated local transport examples. CW2 additionally learns from two living, damaged CW1 states at steps 48 and 52. These are controlled training runs. Their boundaries are sampled more often and assigned a lower target cost. A separate cut at step 55 tests generalization. Larger colonies alone do not establish better repair.",
        "CW3 使用局部传播和激活目标训练全部网络权重，包含两次 CW2 受损边界样本。CW1 用 4,000 条生成的局部传播样本拟合输出层。CW2 还从 CW1 第 48 和 52 步受损但仍存活的状态学习。这些状态来自受控训练。受损边缘的样本被重复采样，目标传播代价更低。第 55 步的另一种擦法用于留出测试。更大的细胞群本身不代表修复能力更强。",
        link("/generations", t("Compare models", "比较模型")),
      ),
  );
  let c = new Colony(await load()),
    x = 80,
    y = 48;
  const canvas = $("#lab");
  function draw() {
    x = Math.max(1, Math.min(158, x));
    y = Math.max(1, Math.min(94, y));
    render(canvas, c.s, { x: x - 1, y: y - 1, size: 3 });
    set(
      "probe",
      "(" +
        x +
        ", " +
        y +
        ") · " +
        stepText(c.step) +
        " · " +
        living +
        " " +
        c.live,
    );
    const ids = indices({ x: x - 1, y: y - 1, size: 3 });
    $("#zoom").innerHTML = ids
      .map(
        (i) =>
          '<button class="' +
          (c.s[i] ? "on" : "") +
          '">' +
          c.s[i] +
          "</button>",
      )
      .join("");
    all("#zoom button").forEach(
      (b, j) =>
        (b.onclick = () => {
          x = ids[j] % 160;
          y = Math.floor(ids[j] / 160);
          draw();
        }),
    );
    const f = features(c.s, y * 160 + x);
    set(
      "measure",
      t("Active neighbors ", "活跃邻居 ") +
        f.n +
        "/8 · " +
        t("Resistance ", "阻力 ") +
        c.env[y * 160 + x] +
        " · " +
        t("Excitation ", "兴奋 ") +
        c.s[N + y * 160 + x] +
        " · " +
        t("Debt ", "恢复负荷 ") +
        c.s[2 * N + y * 160 + x],
    );
  }
  canvas.onclick = (e) => {
    const b = canvas.getBoundingClientRect();
    x = Math.floor(((e.clientX - b.left) * 160) / b.width);
    y = Math.floor(((e.clientY - b.top) * 96) / b.height);
    draw();
  };
  canvas.onkeydown = (e) => {
    if (e.key.startsWith("Arrow")) {
      e.preventDefault();
      x += (e.key === "ArrowRight") - (e.key === "ArrowLeft");
      y += (e.key === "ArrowDown") - (e.key === "ArrowUp");
      draw();
    }
  };
  on("once", () => {
    c.tick();
    draw();
  });
  on("grow", () => {
    for (let i = 0; i < 32; i++) c.tick();
    draw();
  });
  on("hole", () => {
    c.erase(
      indices({
        x: Math.min(144, Math.max(0, x - 8)),
        y: Math.min(80, Math.max(0, y - 8)),
        size: 16,
      }),
    );
    draw();
  });
  on("half", () => {
    c.erase(Array.from(c.s.keys()).filter((i) => i % 160 >= 80));
    draw();
  });
  on("reset", () => {
    c = new Colony(c.m);
    x = 80;
    y = 48;
    draw();
  });
  draw();
}
export async function verify() {
  main(
    title(
      verifyTitle,
      t(
        "Check the model, ordered erasures and final state independently in this browser.",
        "在浏览器中独立核对模型、有序擦除与最终状态。",
      ),
    ) +
      `<form id="lookup" class="controls"><input aria-label="${gen}" placeholder="${t("Generation or transaction", "世代编号或交易签名")}" required maxlength="130"><button>${t("Find record", "查询记录")}</button></form>
 <div class="controls">${btn("import", t("Open run file", "打开实验文件"))}<input hidden type="file" id="file" accept=".json">${btn("local", t("Check local model", "核验本地模型"), "text")}</div><div id="evidence" role="status"></div>`,
  );
  const panel = $("#evidence");
  async function show(g) {
    const m = await load(g?.model || "cw3"),
      sha = await hash(JSON.stringify(m)),
      seed = new Colony(m);
    const data = g || {
      sha,
      model: m.version,
      network: "local",
      events: [],
      step: 0,
    };
    const tag = (v) => '<code class="hash">' + esc(v) + "</code>";
    const net = esc(data.network);
    const inscription = (await get("/inscriptions.json"))[m.version];
    const bitcoin = inscription
      ? link(
          "https://ordinals.com/content/" + encodeURIComponent(inscription.id),
          esc(inscription.id),
        ) +
        " · Bitcoin mainnet · " +
        Number(inscription.bytes) +
        " B " +
        tag(inscription.sha) +
        t(
          "Operator checked against ord. Recheck the original bytes with the CLI.",
          "运营方已通过 ord 核对。可用命令行再次复核原始字节。",
        )
      : t(
          "No verified public inscription is associated with this model. The source above is distributed with this site.",
          "此模型尚无经过核实的公开铭文。上述源码随本站分发。",
        );
    panel.innerHTML = `<section class="split"><div><div class="label">01 / ${t("Source", "来源")}</div><h2>${m.version.toUpperCase()} · ${net}</h2><p>${t("Weights and initialization", "权重与初始条件")} · ${JSON.stringify(m).length} B · ${link("/" + m.version + ".json", "JSON")} · ${link("/engine.js", m.rule)}</p>${tag(sha)}<p>${t("Initial state", "初始状态")} · ${fmt(seed.s.length)} B</p>${tag(await hash(seed.s))}</div><div><div class="label">02 / Bitcoin</div><p>${bitcoin}</p>${link("/models.json", t("Training manifest", "训练清单"))}</div></section>`;
    if (!g) {
      panel.insertAdjacentHTML(
        "beforeend",
        "<p>" +
          t(
            "Local model hash matches the training manifest. Import a run file for event verification.",
            "本地模型散列与训练清单相符。导入实验文件可核验事件。",
          ) +
          "</p>",
      );
      return;
    }
    const validator = g.network === "local" && !!g.config?.init;
    const sol =
      validator || ["devnet", "testnet", "mainnet-beta"].includes(g.network);
    panel.insertAdjacentHTML(
      "beforeend",
      `<section><div class="label">03 / ${t("Event ledger", "事件账本")}</div><h3>${net} · ${stepText(Number(g.step))}</h3>${sol ? tag(g.config.program) : "<p>" + t("Offchain run. No Solana transaction.", "链下实验，没有 Solana 交易。") + "</p>"}<div id="events"></div></section><section><div class="label">04 / SHA-256</div>${t("Expected from record", "记录中的期望值")}${tag(g.digest)}<div class="controls">${btn("check", t("Recompute locally", "本地复算"), "primary") + btn("download", t("Download run data", "下载实验数据"))}</div><p id="result">${t("Not checked", "尚未核验")}</p><div class="controls"><label for="checkpoint">${t("Inspect step", "检查步数")}</label><input type="number" min="0" max="${Number(g.step)}" id="checkpoint" value="${Number(g.step)}">${btn("inspect", t("Compute step digest", "计算此步摘要"))}</div><code id="partial" class="hash"></code></section>`,
    );
    $("#events").innerHTML =
      g.events
        .map(
          (e) =>
            '<div class="entry"><code>#' +
            Number(e.seq) +
            " · " +
            stepText(Number(e.step)) +
            " · (" +
            Number(e.x) +
            ", " +
            Number(e.y) +
            ") · " +
            Number(e.size) +
            " × " +
            Number(e.size) +
            "</code>" +
            (sol
              ? (validator
                  ? esc(e.tx)
                  : link(
                      "https://explorer.solana.com/tx/" +
                        encodeURIComponent(e.tx) +
                        "?cluster=" +
                        g.network,
                      esc(e.tx),
                    )) +
                " · " +
                t("Slot ", "槽位 ") +
                Number(e.slot) +
                " · " +
                t("Indexed as finalized", "索引为最终确认")
              : esc(e.id || "local")) +
            "</div>",
        )
        .join("") || t("No strokes.", "暂无擦除。");
    on("inspect", async () => {
      const n = Number($("#checkpoint").value);
      if (!Number.isSafeInteger(n) || n < 0 || n > g.step)
        return notice(t("Step outside record", "超出记录范围"));
      try {
        const v = await compute(m, g.events, n, 0, true);
        set(
          "partial",
          stepText(v.step) +
            " · " +
            living +
            " " +
            fmt(v.live) +
            " · SHA-256 " +
            v.digest +
            " · " +
            t("Locally computed", "本地计算"),
        );
      } catch {
        fail();
      }
    });
    on("download", () =>
      save("CellWork-run", {
        ...g,
        weights: m,
        command: "npm run verify -- run.json",
      }),
    );
    on("check", async () => {
      try {
        const a = await compute(m, g.events, g.step, 0, true);
        set("result", t("Computed ", "复算值 ") + a.digest);
        if (
          sha !== g.sha ||
          (g.weights && JSON.stringify(g.weights) !== JSON.stringify(m))
        )
          throw Error("model");
        await checked(g, m);
        $("#result").append(
          document.createElement("br"),
          t(
            "Model, sequence and state match this record. This does not authenticate the chain source.",
            "模型、顺序和状态与记录相符。链上来源仍需单独核对。",
          ),
        );
      } catch {
        $("#result").append(
          document.createElement("br"),
          t(
            "Mismatch or incomplete record. Check the model, sequence and state.",
            "核验不符或记录缺失，请检查模型、顺序与状态。",
          ),
        );
      }
    });
  }
  const fail = () =>
    (panel.textContent = t(
      "Record unavailable or malformed. Check the generation, transaction or file.",
      "记录不可用或格式错误，请核对世代、交易或文件。",
    ));
  async function find(v) {
    try {
      const id = /^[0-9]+$/.test(v)
        ? Number(v)
        : (await get("/api/find?tx=" + encodeURIComponent(v))).id;
      await show(await get("/api/runs/" + id));
      history.replaceState(null, "", site("/verify?id=" + id));
    } catch {
      fail();
    }
  }
  $("#lookup").hidden = isStatic;
  $("#lookup").onsubmit = (e) => {
    e.preventDefault();
    find($("#lookup input").value.trim());
  };
  on("local", () => show());
  on("import", () => $("#file").click());
  $("#file").onchange = async (e) => {
    try {
      const f = e.target.files[0];
      if (f.size > 16000000) throw Error();
      const g = JSON.parse(await f.text());
      validate(g.events, g.step);
      await show(g);
    } catch {
      fail();
    }
  };
  if (!isStatic && q.has("id")) return find(q.get("id"));
  const runs = await get("/api/runs").catch(() => []);
  return runs.length ? find(String(runs[0].id)) : show();
}
