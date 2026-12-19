import { countDifferences } from "./difference.js";
import { readReveal } from "./bitcoin-proof.js";
import { receiptProof } from "./evidence.js";
import { elapsed } from "./clock.js";
import {
  $,
  modelText,
  generationLabel,
  visualModel,
  archivedStudy,
  all,
  q,
  path,
  site,
  isStatic,
  hosted,
  networkLabel,
  bitcoinBlock,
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
const cp = "Copy link",
  verifyTitle = "Verify a model or run",
  gen = "Generation",
  living = "Living cells",
  steps = " steps";
const empty = isStatic
  ? "There are no public generations to browse yet. The two colonies below run in your browser. You can start the experiment now."
  : "The first shared run hasn’t started. Try a local run while you wait.";
export async function archive() {
  const runs = (await get("/api/runs")).filter((g) => visualModel(g.model));
  const choices = (await manifest()).models
    .map((m) => m.id)
    .filter((v) => visualModel(v) && /^cw[0-9]+$/.test(v))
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
          modelText(id) +
          "</option>",
      )
      .join("");
  main(
    title(
      "Generations",
      "Each generation starts with one cell. Each lifetime gets a new number. A model can live through several generations. CW1 is the first model inscribed on Bitcoin.",
    ) +
      `<div class="row"><label for="filter">Shared records</label><select id="filter"><option>All runs</option><option>Active</option><option>Ended</option></select></div>
 <div id="records"></div>${assay()}<section id="compare-models"><h2>Compare two models</h2><p>CW1 is the model inscribed on Bitcoin. Lab 1, Lab 2 and Lab 3 are earlier research models. Compare CW1 with its parent, Lab 3, or pick another pair. Both get the same cuts at the same steps.</p>
 <div class="controls"><select id="sample" aria-label="Damage series"><option>Test cut · Step 55</option><option>Lab training cuts · Steps 48 and 52</option>${runs.map((g) => "<option>" + generationLabel(g) + "</option>").join("")}</select>
 <select id="left" aria-label="First model">${options(choices.indexOf("cw3"))}</select><select id="right" aria-label="Second model">${options(choices.indexOf("cw5"))}</select>${btn("compare", "Run comparison", "primary")}</div><p id="comparison-state" role="status"></p><div id="results" class="pair"></div></section>`,
  );
  function list() {
    const f = $("#filter").selectedIndex;
    $("#records").innerHTML =
      runs
        .filter((g) => !f || (g.stop === null ? 1 : 2) === f)
        .map(
          (g) =>
            `<section class="split"><div><h3>${link("/generations/" + g.id, generationLabel(g))} · ${modelText(g.model)}</h3><p>${esc(networkLabel(g.network))} · ${g.stop === null ? "Active" : g.reason === "extinct" ? "Extinct" : "Closed"} · ${g.synced ? "Indexed" : "Sync pending"}</p><code>${dt(g.started)}<br>${g.stop === null ? stepText(g.step) : (g.network==="mainnet-beta"?"Ended at step "+fmt(g.stop):dt(g.started + elapsed(g.config, g.stop)))}</code></div><div><dl>${stat(g.network==="mainnet-beta"?"Model steps":"Age", g.network==="mainnet-beta"?fmt(g.step):(elapsed(g.config, g.step) / 1000).toFixed(2) + " s") + stat("Damage / recovery", g.damage + " / " + g.recovered) + stat(living, fmt(g.live))}</dl><div class="controls">${g.reason==="extinct"?link("/generations/"+g.id+"#death-summary","Death report"):""}${link("/verify?id=" + g.id, "Check evidence")}<button data-id="${g.id}" class="text">${cp}</button></div></div></section>`,
        )
        .join("") ||
      "<p>" + (runs.length ? "No matching records." : empty) + "</p>";
    all("[data-id]").forEach(
      (b) =>
        (b.onclick = () =>
          copy(location.origin + site("/generations/" + b.dataset.id))),
    );
  }
  $("#filter").closest(".row").hidden = isStatic;
  $("#filter").onchange = list;
  list();
  mountAssay().catch(() => notice("Paired experiment unavailable"));
  const compareControls = all("#compare-models select");
  const resetComparison = () => {
    $("#results").replaceChildren();
    const same = $("#left").value === $("#right").value;
    $("#compare").disabled = same;
    set("comparison-state", same ? "Choose two different models." : "");
  };
  for (const control of compareControls) control.onchange = resetComparison;
  on("compare", async () => {
    if ($("#left").value === $("#right").value) return resetComparison();
    for (const control of [...compareControls, $("#compare")])
      control.disabled = true;
    $("#results").replaceChildren();
    set("comparison-state", "Running both models from one cell…");
    try {
      const data = await manifest(),
        i = $("#sample").selectedIndex;
      let log = i === 0 ? data.holdout : data.trainEvents,
        end = 100;
      if (i > 1) {
        const g = await get("/api/runs/" + runs[i - 2].id);
        if (!visualModel(g.model)) throw Error("archived");
        await checked(g, await load(g.model, g.sha), false, (step) =>
          set(
            "comparison-state",
            "Checking " +
              generationLabel(g) +
              " · " +
              fmt(step) +
              " / " +
              fmt(g.step) +
              " steps",
          ),
        );
        log = g.events;
        end = g.step;
      }
      const pair = await Promise.all(
        ["left", "right"].map(async (side) => {
          const id = $("#" + side).value;
          if (!visualModel(id)) throw Error("archived");
          const m = await load(id);
          return { side, m, r: await compute(m, log, end) };
        }),
      );
      for (const { side, m, r } of pair) {
        $("#results").insertAdjacentHTML(
          "beforeend",
          `<figure>${grid(side + "grid")}${cap(side === "left" ? 2 : 3, modelText(m.version), stepText(r.step))}<dl>${stat(living, fmt(r.live)) + stat("Lowest count after a cut", r.hits.length ? fmt(r.min) : "—") + stat("Healed / total cuts", r.recovered + " / " + r.hits.length) + stat("Steps to heal", r.hits.map((h) => (h.end > 0 ? h.end - h.step + steps : "—")).join(", ") || "—")}</dl></figure>`,
        );
        render($("#" + side + "grid"), r.s);
      }
      set(
        "comparison-state",
        log.length
          ? fmt(log.length) +
              (log.length === 1 ? " cut" : " cuts") +
              " · Results through step " +
              fmt(end) +
              ". Only cuts that hit living cells count toward recovery."
          : "No recorded cuts. Both models grew without damage.",
      );
    } catch {
      $("#results").replaceChildren();
      set(
        "comparison-state",
        "Could not verify the comparison inputs. Try again.",
      );
    } finally {
      for (const control of [...compareControls, $("#compare")])
        control.disabled = false;
    }
  });
  if (
    q.get("left") !== q.get("right") &&
    choices.includes(q.get("left")) &&
    choices.includes(q.get("right"))
  ) {
    $("#left").value = q.get("left");
    $("#right").value = q.get("right");
    $("#compare").click();
    $("#compare-models").scrollIntoView();
  }
}
export async function replay(id) {
  let model, events, end, g, head;
  if (id) {
    g = await get("/api/runs/" + id + "?resume=1");
    if (!visualModel(g.model)) return archivedStudy();
    model = await load(g.model, g.sha);
    head = await checked(g, model, true);
    events = g.events;
    end = g.step;
  } else {
    const [v, n, log] = JSON.parse(atob(location.hash.slice(1)));
    if (!visualModel(v)) return archivedStudy();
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
  const uncut = events.length === 0;
  const a = uncut ? "Growth from one cell" : "All cuts",
    b = "Your comparison";
  main(
    (uncut
      ? title(
          "Growth replay",
          "No cuts were recorded in this snapshot. Scrub the timeline to see how the colony grew from its seed.",
        )
      : title(question, explanation)) +
      `<div class="row"><label>${id ? generationLabel(g) : "Local trial"} · ${modelText(model.version)}</label><select id="which" aria-label="Stroke"><option value="0">Keep every cut</option>${events.map((e) => '<option value="' + e.seq + '">#' + e.seq + " · " + stepText(e.step) + " · (" + e.x + ", " + e.y + ")</option>").join("")}</select>${btn("copy", cp, "text")}</div>
 <div class="controls"><button class="mobile" id="switch">Switch view</button></div>
 <div id="pair" data-view="a" class="pair"><figure>${grid("a")}${cap(2, a, "A")}<output id="ra"></output></figure><figure>${grid("b")}${cap(3, b, "B")}<output id="rb"></output></figure></div>
 <div class="controls">${btn("play", "", "primary") + btn("prev", "−1") + btn("next", "+1")}<select id="speed" aria-label="Speed"><option>1×</option><option>2×</option><option>4×</option><option>16×</option></select>${btn("align", "Jump to cut") + btn("diff", "Difference map")}<output id="pos"></output></div>
 ${timeline}<p id="delta"></p><p>Both colonies start with the same pixel. Every later cut stays in the same place and happens at the same time. Turn on the difference map to see where B has more energy (orange) or less (white). Gray marks a change in another channel, such as excitation, rest, growth or stress.</p>
 ${link(id ? "/generations/" + id : "/?local", "Back to experiment")}`,
  );
  if (uncut) {
    for (const selector of [
      "#which",
      "#switch",
      "#align",
      "#diff",
      "#pair figure:last-child",
      "#delta + p",
    ]) {
      $(selector).hidden = true;
    }
    $("#pair").classList.add("growth-replay");
  }
  const full = head || (await compute(model, events, end));
  $("#which").value = seq;
  $("#timeline").max = end;
  function pause() {
    clearInterval(timer);
    timer = null;
    set("play", "Play");
  }
  async function draw(step) {
    at = Math.max(0, Math.min(end, step));
    const n = ++rev;
    if (at > 1000) set("pos", "Replaying to step " + fmt(at) + "…");
    const baseline = compute(model, events, at);
    const [l, r] = await Promise.all([
      baseline,
      seq ? compute(model, events, at, seq) : baseline,
    ]);
    if (n !== rev) return;
    render($("#a"), l.s);
    if (!uncut) render($("#b"), r.s, null, diff ? l.s : null);
    for (const [i, v] of [
      ["ra", l],
      ["rb", r],
    ])
      set(
        i,
        fmt(v.live) +
          " living · Healed " +
          v.recovered +
          "/" +
          v.hits.length +
          (v.live ? "" : " · Extinct"),
      );
    set("pos", stepText(at));
    const difference = r.live - l.live;
    if (uncut) $("#ra").hidden = true;
    set(
      "delta",
      uncut
        ? fmt(l.live) + " living cells at step " + fmt(at) + "."
        : (seq ? "B skips cut #" + seq + ". " : "No omission. ") +
            (difference
              ? "B has " +
                fmt(Math.abs(difference)) +
                (difference > 0 ? " more" : " fewer") +
                (Math.abs(difference) === 1
                  ? " living cell."
                  : " living cells.")
              : "Both colonies have the same number of living cells.") +
            " Grid positions that differ · " +
            (seq ? countDifferences(l.s, r.s, N) : 0),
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
    set("play", "Pause");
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
  const text = (id, h, description, extra = "") =>
    `<section id="${id}"><h2>${h}</h2><p>${description}</p>${extra}</section>`;
  const paper = link(
      "https://distill.pub/2020/growing-ca/",
      "Growing Neural Cellular Automata",
    ),
    demo = link(
      "https://davidpreichert.github.io/neural-ca/demo.html",
      "independent demonstration",
    );
  main(
    title(
      "How it works",
      "How does a colony repair a hole when no single cell can see the whole thing? Try growing one step at a time.",
    ) +
      `<div class="controls">${["Growth", "Damage", "Recovery", "Replay", "Training"].map((v, i) => link("#" + ["rule", "damage", "recovery", "replay", "training"][i], v)).join(" · ")}</div>` +
      text(
        "rule",
        "How far can a cell see?",
        "Press <strong>Run 32 steps</strong> to grow a colony. Select a cell to see how much energy it and its eight neighbors have. A zero is an empty spot. Punch a hole, then advance a step at a time to watch the edge change. This idea of learning from nearby cells comes from " +
          paper +
          ".",
        `<div class="pair"><figure>${grid("lab", true)}${cap(4, "An independent copy", "Lab 3")}</figure><div><code id="probe"></code><div id="zoom"></div><output id="measure"></output></div></div><div class="controls">${btn("once", "Single step") + btn("grow", "Run 32 steps") + btn("hole", "Punch hole") + btn("half", "Cut in half") + btn("reset", "Reset")}</div>`,
      ) +
      text(
        "ripple",
        "What remains after the wound heals?",
        "Ripple map restores two copies of the saved state just before a recorded cut. One copy receives that cut, the other skips it. Neither receives later events. At each of 257 frames, we compare the stored bytes across every cell channel. A site counts only once, even if several channels differ. Occupancy differences are the subset where one cell is alive and the other is empty. We exclude the entire brush square from all outside counts. First difference records the earliest unequal step at each coordinate. Reach is the maximum Chebyshev distance from the square observed so far. This comparison concerns the stored simulation state. It does not establish damage, permanence or causation between separate cuts.",
        isStatic ? "" : link("/live?ripple=pick", "Open Ripple map"),
      ) +
      text(
        "locations",
        "Does location change recovery?",
        "The cut atlas counts only sites that were alive immediately before each cut. It checks saved states against the model and the preceding event journal. A repeated site was erased more than once within the displayed range. Trials restore one starting state twice. One cut stays in place and one moves. The automatic match chooses the farthest non-overlapping square with the same brush size and living count, breaking ties by row then column. Both branches run without later cuts for 256 steps. Each reports recovery at the end of the first three consecutive steps with at least 90% of its erased sites alive. Open trials are not assigned a recovery time. These are controlled replays, not additional Solana events.",
        link("/live?atlas=pick", "Explore the cut atlas"),
      ) +
      text(
        "damage",
        "Why might a gap close?",
        "CW1 adds two quantities to the three shown in the Lab 3 demonstration above. Growth measures energy collected by empty sites. Stress stays in surviving cells at the rim. A second 7–12–1 network uses the direction and strength of local energy, density, excitation, stress and resistance to control how fast new cells appear. No site can grow without a living neighbor.</p><p>Cells at the edge can pass energy into empty spots. Sending a pulse costs energy and leaves a cell less able to fire again straight away. The eraser clears every channel at once.</p><p>In Lab 3, each of these three values fits in one byte. A trained 4–12–2 ReLU network reads living neighbors, local resistance, excited neighbors and recovery debt. It predicts transmission cost and firing drive. See the " +
          demo +
          " for a different learned repair task.",
      ) +
      text(
        "recovery",
        "What counts as recovery?",
        rule +
          " For example, if you erase 64 cells, at least 58 of those spots must fill back in. If a new cut removes cells in the same area before that happens, the first measurement stops.</p><p>A healed gap can still be fatal. A cell is alive above zero energy. In Lab 3, cells with at least 233 units can hold on to their energy. Erase all of them and the remaining colony can collapse even after it has filled the hole.",
      ) +
      text(
        "replay",
        "How can everyone reproduce a run?",
        "Start with the same pixel and repeat the same cuts at the same steps. You should get exactly the same colony. Download the run on the experiment page and open it in Verify to try this yourself.</p><p>The starting seed fixes the resistance of every spot. Updates use integer Q10 weights, with no random draws during growth. Each step updates the grid before applying cuts in order. The shared colony advances one step per finalized Solana slot, starting at step one in its initialization slot. Slot durations are estimates. On reconnect, the browser replays missing cuts and checks SHA-256 fingerprints before enabling edits.",
        "<p>" +
          "Bitcoin block 980,626 stores the CW1 network, its seed and its update rules. Solana mainnet records the cuts in order. CellWork pays the network fee. You sign only to authorize the selected cut, which publishes your wallet address. The shared server and your browser compute growth and repair from the same record." +
          " " +
          link("/verify", "Verify") +
          "</p>",
      ) +
      text(
        "training",
        "Can the next model survive the same damage?",
        "The training examples include cells along the edges of old wounds. The model sees those cells more often and learns a lower cost for passing energy across the gap. To test whether that helps, compare the two models on a cut that neither saw during training.</p><p>Lab 1 learned its output layer from 4,000 generated examples. Lab 2 also used injured Lab 1 colonies from steps 48 and 52. Lab 3 trained all layers on energy transfer and activation, including two injured Lab 2 states. The separate test cut happens at step 55.</p><p>CW1 builds on Lab 3 and learns how to move energy across the edges of damaged tissue. Eight historical cuts supplied training data. Three more were held back to test recovery.",
        link("/training", "Explore the CW1 training record") +
          " · " +
          link("/generations#compare-models", "Compare models"),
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
      "Active neighbors " +
        f.n +
        "/8 · " +
        "Resistance " +
        c.env[y * 160 + x] +
        " · " +
        "Excitation " +
        c.s[N + y * 160 + x] +
        " · " +
        "Debt " +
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
      "Check the model stored on Bitcoin or replay a generation from its Solana record. Your browser computes the result from the first cell.",
    ) +
      `<form id="lookup" class="controls"><input aria-label="${gen}" placeholder="Generation or transaction" required maxlength="130"><button>Find record</button></form>
 <div class="controls">${btn("import", "Open run file")}<input hidden type="file" id="file" accept=".json">${btn("local", "Check model only", "text")}</div><div id="evidence" role="status"></div>`,
  );
  const panel = $("#evidence");
  async function show(g, focus = Number(q.get("event"))) {
    const session = Symbol();
    panel.session = session;
    const report = (name) => (step) => {
      if (panel.session === session)
        set(
          name,
          "Replaying step " +
            fmt(step) +
            " of " +
            fmt(g.step) +
            " · " +
            Math.floor((step / g.step) * 100) +
            "%",
        );
    };
    const m = await load(g?.model || q.get("model") || "cw5"),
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
    const net = esc(networkLabel(data.network));
    const inscription = (await get("/inscriptions.json"))[m.version];
    const bitcoin = inscription
      ? link(
          "https://ordinals.com/content/" + encodeURIComponent(inscription.id),
          esc(inscription.id),
        ) +
        " · " +
        bitcoinBlock(m.version) +
        " · " +
        Number(inscription.bytes) +
        " B " +
        tag(inscription.sha) +
        link(
          "https://mempool.space/tx/" + inscription.id.slice(0, -2),
          "Reveal transaction",
        ) +
        " · Read the witness from two public Bitcoin explorers and compare its SHA-256 locally."
      : "This research model is available for comparison. It has no registered Bitcoin inscription.";
    panel.innerHTML = `<section class="split"><div><div class="label">01 / Source</div><h2>${modelText(m.version)}${g ? " · " + net : inscription ? " · Bitcoin mainnet" : ""}</h2><p>Source ID · <code>${esc(m.version)}</code>${m.version === "cw5" ? " · CW1 is the first Bitcoin release. The original ID is preserved in the inscription." : " · Research model"}</p><p>Weights and initialization · ${JSON.stringify(m).length} B · ${link("/" + m.version + ".json", "JSON")} · ${link(["cw1", "cw2", "cw3", "cw4"].includes(m.version) ? "/engine-v1.js" : "/engine.js", esc(m.rule))}</p>${tag(sha)}<p>Initial state · ${fmt(seed.s.length)} B</p>${tag(await hash(seed.s))}</div><div><div class="label">02 / Bitcoin</div><p>${bitcoin}</p>${link("/models.json", "Training manifest")}</div></section>`;
    if (inscription) {
      panel.insertAdjacentHTML(
        "beforeend",
        '<div class="controls">' +
          btn("read-witness", "Verify Bitcoin payload", "primary") +
          btn("confirm-payload", "Check inscription file") +
          '<input hidden type="file" id="inscribed-file"><output id="file-check">Download the Bitcoin content above, then compare its bytes here.</output></div>',
      );
      on("read-witness", async () => {
        const b = $("#read-witness");
        b.disabled = true;
        set(
          "file-check",
          "Checking the reveal on mempool.space and Blockstream…",
        );
        try {
          const { height, payload } = await readReveal(inscription);
          if (panel.session !== session) return;
          const model = JSON.parse(new TextDecoder().decode(payload)).model;
          if ((await hash(JSON.stringify(model))) !== sha)
            throw Error("Model mismatch");
          set(
            "file-check",
            "Both explorers report block " +
              fmt(height) +
              ". Payload and model fingerprints match. For independent inclusion verification, use your own node.",
          );
        } catch {
          if (panel.session === session)
            set(
              "file-check",
              "Could not verify both sources. Retry or use your own Bitcoin node.",
            );
        } finally {
          b.disabled = false;
        }
      });
      on("confirm-payload", () => $("#inscribed-file").click());
      $("#inscribed-file").onchange = async (e) => {
        const file = e.target.files[0];
        if (!file) return;
        const ok =
          file.size === inscription.bytes &&
          (await hash(new Uint8Array(await file.arrayBuffer()))) ===
            inscription.sha;
        set(
          "file-check",
          ok
            ? "Exact match with the registered inscription payload."
            : "Different bytes. Do not rely on this file.",
        );
      };
    }
    if (!g) {
      panel.insertAdjacentHTML(
        "beforeend",
        "<p>" +
          "The model matches the training record. Use Find record to inspect a generation or a Solana transaction." +
          "</p>",
      );
      if (!isStatic) {
        const runs = await get("/api/runs").catch(() => []);
        const run = runs.find(
          (row) => row.network === "mainnet-beta" && row.model === m.version,
        );
        if (run && panel.session === session)
          panel.insertAdjacentHTML(
            "beforeend",
            '<p class="proof-link">' +
              link(
                "/verify?id=" + run.id,
                "Verify " + generationLabel(run) + " on Solana mainnet",
              ) +
              "</p>",
          );
      }
      return;
    }
    const validator = g.network === "local" && !!g.config?.init;
    const sol =
      validator || ["devnet", "testnet", "mainnet-beta"].includes(g.network);
    panel.insertAdjacentHTML(
      "beforeend",
      `<section><div class="label">03 / Recorded cuts</div><h3>${g.network==="mainnet-beta"?esc(generationLabel(g))+" · ":""}${net} · ${stepText(Number(g.step))}</h3>${sol ? tag(g.config.program) : "<p>" + "Offchain run. No Solana transaction." + "</p>"}<div id="events"></div></section><section><div class="label">04 / Compare fingerprints</div>SHA-256 fingerprint from the file${tag(g.digest)}<div class="controls">${btn("check", "Recompute locally", "primary") + btn("download", "Download run data")}</div><p id="result">Not checked</p><div class="controls"><label for="checkpoint">Inspect step</label><input type="number" min="0" max="${Number(g.step)}" id="checkpoint" value="${Number(g.step)}">${btn("inspect", "Compute step digest")}</div><code id="partial" class="hash"></code></section>`,
    );
    if (g.network === "mainnet-beta" && g.config?.init) {
      $("#events").insertAdjacentHTML(
        "beforebegin",
        "<details><summary>Raw Solana identifiers</summary><p>Database run ID " + Number(g.id) + " · Program counter " + Number(g.config.wireGeneration ?? g.id) + ". The first public run followed three research runs. Verify the original value against its unique state account.</p></details><p>" +
          link(
            "https://explorer.solana.com/tx/" +
              encodeURIComponent(g.config.init),
            "Initialization",
          ) +
          " · " +
          link(
            "https://explorer.solana.com/address/" +
              encodeURIComponent(g.config.state),
            "Generation account",
          ) +
          " · " +
          link(
            "https://explorer.solana.com/address/" +
              encodeURIComponent(g.config.program),
            "Program",
          ) +
          "</p>",
      );
    }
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
                        (g.network === "mainnet-beta"
                          ? ""
                          : "?cluster=" + encodeURIComponent(g.network)),
                      esc(e.tx),
                    )) +
                " · Slot " +
                fmt(Number(e.slot))
              : esc(e.id || "local")) +
            "</div>",
        )
        .join("") || "No cuts recorded.";
    if (
      Number.isSafeInteger(focus) &&
      focus > 0 &&
      g.events[focus - 1]?.seq === focus
    ) {
      const e = g.events[focus - 1];
      const row = all("#events .entry")[focus - 1];
      row.classList.add("selected-event");
      row.scrollIntoView({ block: "nearest" });
      $("#checkpoint").value = e.step;
      $("#events").insertAdjacentHTML(
        "afterend",
        `<div class="controls">${btn("repair-proof", "Check repair of cut #" + focus)}<output id="repair-status" role="status">Recompute the damage and recovery from the first cell.</output></div>`,
      );
      if (sol && !validator && g.config.sponsor) {
        const suffix =
          g.network === "mainnet-beta" ? "" : "?cluster=" + g.network;
        const tx = (id, label) =>
          link(
            "https://explorer.solana.com/tx/" + encodeURIComponent(id) + suffix,
            label,
          );
        const evidence = document.createElement("div");
        evidence.className = "chain-evidence";
        evidence.innerHTML = `<div class="label">${esc(networkLabel(g.network))} · Cut #${focus}</div><h3>Who signed and who paid?</h3>
         <dl>${stat("Participant", esc(e.actor)) + stat("Fee payer", esc(g.config.sponsor)) + stat("Recorded slot", fmt(e.slot))}</dl>
         <p>${tx(g.config.init, "Initialization")} · ${tx(e.tx, "Erase transaction")}</p>

         <div class="controls">${btn("check-solana", "Check on Solana")}<output id="chain-status">Queries the public Solana RPC. No wallet required.</output></div>`;
        $("#events").after(evidence);
        on("check-solana", async () => {
          const control = $("#check-solana"),
            status = $("#chain-status");
          control.disabled = true;
          status.textContent = "Reading the finalized transaction…";
          try {
            const proof = await receiptProof(g, e);
            status.textContent =
              "Finalized at slot " +
              fmt(proof.slot) +
              " · Both signatures match. The sponsor paid " +
              fmt(proof.fee) +
              " lamports. The participant paid 0 SOL.";
          } catch (error) {
            status.textContent =
              error.message === "offline" ||
              ["TypeError", "TimeoutError", "AbortError"].includes(error.name)
                ? "RPC unavailable. Retry or inspect the transaction in Explorer."
                : "Could not verify this transaction, slot or signature.";
          } finally {
            control.disabled = false;
          }
        });
      }
      on("repair-proof", async () => {
        $("#repair-proof").disabled = true;
        set(
          "repair-status",
          "Growing from the original seed and replaying every cut…",
        );
        try {
          if (sha !== g.sha) throw Error("weights");
          const result = await checked(g, m, false, report("repair-status")),
            hit = result.hits.find((h) => h.seq === focus);
          const recovery = !hit
            ? "No living cells were removed."
            : hit.end === -1
              ? "Another cut interrupted recovery."
              : hit.end === null
                ? "No completed recovery by this step."
                : "At least 90% of the erased sites were occupied for three consecutive steps. Recovery completed at step " +
                  fmt(hit.end) +
                  " (" +
                  fmt(hit.end - hit.step) +
                  " steps).";
          set(
            "repair-status",
            "Replay matched · " +
              fmt(e.removed) +
              " cells erased at step " +
              fmt(e.step) +
              ". " +
              recovery +
              " Recovery is computed locally, without a separate transaction.",
          );
        } catch {
          set(
            "repair-status",
            "Unable to reproduce this record. Check the weights, cuts and state.",
          );
        } finally {
          $("#repair-proof").disabled = false;
        }
      });
    }
    on("inspect", async () => {
      const n = Number($("#checkpoint").value);
      if (!Number.isSafeInteger(n) || n < 0 || n > g.step)
        return notice("Step outside record");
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
            "Locally computed",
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
        set("result", "Growing from the first pixel…");
        if (
          sha !== g.sha ||
          (g.weights && JSON.stringify(g.weights) !== JSON.stringify(m))
        )
          throw Error("model");
        const a = await checked(g, m, false, report("result"));
        if (panel.session !== session) return;
        set("result", "Computed " + a.digest);
        $("#result").append(
          document.createElement("br"),
          "The model, cuts and final cells match this record. This check alone cannot prove that the record came from a blockchain.",
        );
      } catch {
        $("#result").append(
          document.createElement("br"),
          "Mismatch or incomplete record. Check the model, sequence and state.",
        );
      }
    });
  }
  const fail = () =>
    (panel.textContent =
      "Record unavailable or malformed. Check the generation, transaction or file.");
  async function find(v, byNumber=false) {
    try {
      const ref = /^[0-9]+$/.test(v)
        ? { id: byNumber && hosted ? Number(v)+3 : Number(v), seq: Number(q.get("event")) }
        : await get("/api/find?tx=" + encodeURIComponent(v));
      await show(await get("/api/runs/" + ref.id), ref.seq);
      history.replaceState(
        null,
        "",
        site("/verify?id=" + ref.id + (ref.seq ? "&event=" + ref.seq : "")),
      );
    } catch {
      fail();
    }
  }
  $("#lookup").hidden = isStatic;
  $("#lookup").onsubmit = (e) => {
    e.preventDefault();
    find($("#lookup input").value.trim(), true);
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
  if (q.has("model")) return show();
  if (!isStatic && q.has("id")) return find(q.get("id"));
  const runs = await get("/api/runs").catch(() => []);
  return runs.length ? find(String(runs[0].id)) : show();
}
