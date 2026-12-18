import {
  $,
  modelText,
  fmt,
  load,
  get,
  link,
  main,
  checked,
  title,
  stat,
  render,
  compute,
  grid,
  save,
} from "./ui.js";
import { hash } from "./engine.js";
export async function training() {
  const [m, log, parent] = await Promise.all([
    load("cw5"),
    get("/cw5-training.json"),
    get("/cw5-parent.json"),
  ]);
  if (
    (await hash(JSON.stringify(log))) !== m.trainingLog ||
    parent.digest !== log.sourceDigest ||
    m.parent !== parent.sha ||
    log.parentHash !== m.parent
  )
    throw Error("hash");
  const since = log.epochs[0],
    last = log.epochs.at(-1);
  const result = (r) =>
    !r.removed
      ? "No cells hit"
      : fmt(r.removed) +
        " lost · " +
        (r.steps ? r.steps + " steps" : "Open at +100");
  main(
    title(
      "Training record",
      "We trained CW1, the first Bitcoin release, on eight cuts to its research parent, Lab 3. We set three more aside to test the new rule.",
    ) +
      `<p class="label">CW1 · Training complete</p>
 <dl class="fit-stats">${stat("Epochs", log.epochs.length) + stat("Wound samples", fmt(log.boundaryRows)) + stat("Generated samples", fmt(log.synthetic)) + stat("Final error", last.loss.toFixed(6))}</dl>
 <section><h2>What changed?</h2><p>Lab 3 could fill an empty spot as soon as a neighbor had enough energy. In CW1 a second network decides how much energy arrives at each step. Tissue on one side can grow faster than tissue on the other. A second cut can hit a rim that is still under stress.</p><p>The training data comes from a pre-release research snapshot of pre-mainnet run ${log.generation} at step ${fmt(log.step)}. Samples from the wound edges are paired with four stress levels. The training target is a local rule for energy transfer. The network never sees a picture of a finished repair.</p>
 <div class="fit-controls"><h2>Training error</h2><output id="epoch-value"></output></div>
 <canvas id="fit-chart" width="1200" height="330" role="img" aria-label="Mean squared training error by epoch, logarithmic scale"></canvas>
 <input type="range" aria-label="Training epoch" id="epoch" min="1" max="${last.epoch}" value="${last.epoch}">
 <div class="fit-controls"><code>Epoch 1 · ${since.loss.toFixed(6)}</code><code>Epoch ${last.epoch} · ${last.loss.toFixed(6)}</code></div>
 <p class="fit-caption">Mean squared training error, shown on a log scale. Lower error means the network better approximates the training rule. Survival is measured separately.</p></section>
 <section><h2>Three cuts held out</h2><p>Each trial starts from a new seed and applies one recorded square at step 350. Both models face the same coordinates. Their shapes differ, so a cut may hit fewer cells or miss entirely.</p>
 <div class="fit-table"><div><span>Cut</span><span>Lab 3</span><span>CW1</span></div>${log.tests.map((t) => `<div><span>#${t.seq}</span><span>${result(t.cw3)}</span><span>${result(t.cw5)}</span></div>`).join("")}</div>
 <p>Recovery requires 90% occupancy for three consecutive steps. Slower growth alone does not show better survival. The two views magnify the same 50 × 30 region. Drag the slider to advance both networks.</p>
 <div class="fit-controls"><label>Compare <select id="test-cut">${log.tests.map((t, i) => `<option value="${i}">Cut #${t.seq}</option>`).join("")}<option value="3">Edge stress test</option></select></label><button id="rerun">Run both models</button></div>
 <div class="pair fit-pair">${["cw3", "cw5"].map((id) => `<figure>${grid("fit-" + id)}<figcaption><output id="fit-status-${id}"></output></figcaption></figure>`).join("")}</div>
 <input type="range" id="fit-step" min="0" max="100" value="0" aria-label="Steps since cut" disabled><output id="fit-result" role="status">Run the models to inspect each step.</output></section>
 <section><h2>Reproduce the record</h2><p>The report hash matches the fingerprint stored in the CW1 weights. The files retain the original model ID <code>cw5</code>. For an independent check, replay the parent journal from the seed. This can take several minutes. To repeat the optimization, run <code>node tools/train-frontier.js</code> in a clean checkout.</p>
 <div class="controls"><button id="parent-check">Replay parent journal</button><button id="report-save">Download training log</button>${link("/cw5-parent.json", "Parent journal")}</div>
 <output id="parent-result" role="status"></output>
 <details><summary>Fingerprints and training inputs</summary><p>Training log SHA-256<br><code>${m.trainingLog}</code></p><p>Source journal digest<br><code>${parent.digest}</code></p>${log.inputs.map((r) => `<p>Cut #${r.seq} · Step ${fmt(r.step)}<br><code>${r.state}</code></p>`).join("")}</details>
 <p>${link("/models", "Models")} · ${link("/verify?model=cw5", "Verify weights")} · ${link("/methods#training", "How training works")}</p></section>`,
  );
  const levels = log.epochs.map((e) => Math.log10(e.loss)),
    lo = Math.min(...levels),
    hi = Math.max(...levels);
  function plot() {
    const index = Number($("#epoch").value) - 1,
      pt = log.epochs[index];
    $("#epoch-value").textContent =
      "Epoch " + pt.epoch + " · " + pt.loss.toFixed(6);
    const ctx = $("#fit-chart").getContext("2d");
    const x = (i) => 24 + (1152 * i) / (levels.length - 1),
      y = (i) => 306 - (282 * (levels[i] - lo)) / (hi - lo);
    ctx.clearRect(0, 0, 1200, 330);
    ctx.lineWidth = 2;
    for (const v of [24, 118, 212, 306]) {
      ctx.strokeStyle = "#262626";
      ctx.beginPath();
      ctx.moveTo(24, v);
      ctx.lineTo(1176, v);
      ctx.stroke();
    }
    ctx.strokeStyle = "#f7931a";
    ctx.lineWidth = 3;
    ctx.beginPath();
    levels.forEach((_, i) => ctx.lineTo(x(i), y(i)));
    ctx.stroke();
    ctx.beginPath();
    ctx.fillStyle = "#fff";
    ctx.arc(x(index), y(index), 7, 0, 2 * Math.PI);
    ctx.fill();
  }
  $("#epoch").oninput = plot;
  plot();
  $("#report-save").onclick = () => save("cw5-training", log);
  $("#parent-check").onclick = async () => {
    const out = $("#parent-result");
    $("#parent-check").disabled = true;
    try {
      out.textContent = "Starting at the seed…";
      await checked(
        parent,
        await load(parent.model, parent.sha),
        false,
        (n) => {
          out.textContent =
            "Replaying step " + fmt(n) + " / " + fmt(parent.step);
        },
      );
      out.textContent =
        "Parent state and journal match at step " + fmt(parent.step) + ".";
    } catch {
      out.textContent = "Failed to verify the parent journal.";
    } finally {
      $("#parent-check").disabled = false;
    }
  };
  const control = $("#test-cut"),
    step = $("#fit-step"),
    out = $("#fit-result");
  let nonce = 0,
    states = [];
  function show() {
    const j = +step.value;
    for (const [index, id] of ["cw3", "cw5"].entries()) {
      const f = states[index][j];
      const canvas = $("#fit-" + id),
        rect = states[index].rect;
      if (canvas.width !== 500) {
        canvas.width = 500;
        canvas.height = 300;
      }
      const crop = {
        x: Math.min(110, Math.max(0, rect.x + rect.size / 2 - 25)),
        y: Math.min(66, Math.max(0, rect.y + rect.size / 2 - 15)),
        width: 50,
        height: 30,
      };
      render(canvas, f.s, rect, null, -1, null, crop);
      $("#fit-status-" + id).textContent =
        modelText(id) +
        " · " +
        (f.hits[0]
          ? f.hits[0].filled + " / " + f.hits[0].removed + " filled"
          : "No cells hit");
    }
    out.textContent = "Step " + (350 + j) + " · " + j + " after impact";
  }
  control.value = "2";
  step.oninput = show;
  async function rerun() {
    const revision = ++nonce;
    const t = log.tests[+control.value] || { x: 82, y: 33, size: 8, step: 350 };
    const e = { x: t.x, y: t.y, size: t.size, step: t.step, seq: 1 };
    step.disabled = $("#rerun").disabled = true;
    out.textContent = "Computing from the seed…";
    try {
      const results = await Promise.all(
        ["cw3", "cw5"].map(async (id) => {
          const model = await load(id),
            frames = [];
          const scope = "training-" + id + "-" + revision;
          for (let j = 0; j <= 100; j++) {
            if (nonce !== revision) return;
            const r = await compute(
              model,
              [e],
              350 + j,
              0,
              false,
              false,
              null,
              scope,
            );
            const h = r.hits[0],
              expected = t[id]?.trace;
            if (
              expected &&
              j < expected.length &&
              expected[j] !== (h?.filled ?? 0)
            )
              throw Error("trace");
            frames.push({ s: r.s, hits: r.hits });
          }
          frames.rect = e;
          return frames;
        }),
      );
      if (nonce !== revision) return;
      states = results;
      step.disabled = false;
      step.value = 0;
      show();
    } catch {
      if (nonce === revision)
        out.textContent =
          "Could not reproduce the observations. Retry the experiment.";
    } finally {
      if (nonce === revision) $("#rerun").disabled = false;
    }
  }
  control.onchange = $("#rerun").onclick = rerun;
  await rerun();
}
