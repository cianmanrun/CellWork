import { $, fmt, link, site, get, generationLabel, render, esc } from "./ui.js";
import { Run, hash } from "./engine.js";

export async function showEnd(g, model) {
  const mount = $("#afterlife");
  if (!mount || mount.childElementCount) return;
  const e = g.events.findLast((x) => x.removed > 0);
  const root = "/archive/" + g.id + "/";
  const replay = e
    ? "/generations/" + g.id + "/replay?event=" + e.seq + "&step=" + e.step
    : null;
  mount.innerHTML = `<section id="death-summary" class="story">
 <div><small>END OF LIFE · ${generationLabel(g)}</small><h2>What happened to the last cell?</h2>
 <p>The colony reached zero at step ${fmt(g.stop)}. Of ${g.count} recorded cuts, ${g.damage} hit living cells and ${g.recovered} healed.</p>
 <p>${link("/live?run=" + g.id, "Watch cut replays")} · ${link("/verify?id=" + g.id, "Verify the record")}</p></div>
 <div class="story-copy"><p>${e ? "Cut #" + e.seq + " removed " + fmt(e.removed) + " cells. The colony lived for " + fmt(g.stop - e.step) + " more steps." : "No recorded cut removed living cells."} ${g.events.at(-1)?.removed === 0 ? "The final attempt hit empty space." : ""}</p>
 <div id="trial-note"></div>${e ? link(replay, "Replay with and without cut #" + e.seq) : ""}</div></section>
 <section class="story" id="successor"><div><small>MODEL RESEARCH</small><h2>Would a new model survive?</h2><p>Each attempt starts with one cell. A new generation can reuse the same Bitcoin model. Only a new model release needs a new inscription.</p></div><div id="fit-note" class="story-copy">No verified training report is available for this run yet.</div></section>`;
  if (location.hash === "#death-summary") $("#death-summary").scrollIntoView();
  const t = $("#extinct");
  if (t && e) {
    t.innerHTML = `<strong>${generationLabel(g)} ended</strong><br>${link(replay, "Watch the last damaging cut")}`;
    t.style.pointerEvents = "auto";
  }
  try {
    const r = await get(root + "report.json");
    if (
      r.source !== g.digest ||
      r.parent !== g.sha ||
      r.step !== g.stop ||
      r.id !== g.id
    )
      return;
    const c = r.changes.find((x) => x.seq === e?.seq);
    $("#trial-note").innerHTML =
      (c?.sources && !c.remaining
        ? `<p>That cut removed all ${c.sources} remaining cells that could sustain their own energy. The others gradually ran out.</p>`
        : "") +
      r.trials
        .map(
          (v) =>
            `<p>Without cut #${Number(v.skip)} at the same endpoint: <strong>${fmt(v.live)} living cells</strong></p>`,
        )
        .join("") +
      `<p>${link(root + "journal.json", "Run data")} · ${link(root + "report.json", "Analysis")}</p>`;
    if (e && r.checkpoint >= 0 && g.stop - r.checkpoint <= 420) {
      const buf = new Uint8Array(
        await (await fetch(site(root + "checkpoint.bin"))).arrayBuffer(),
      );
      if ((await hash(buf)) !== r.checkpointHash) throw Error("snapshot");
      const run = new Run(model);
      run.restore(
        {
          step: r.checkpoint,
          cursor: g.events.filter((v) => v.step <= r.checkpoint).length,
          hits: [],
          history: [],
        },
        buf,
      );
      const frames = [];
      for (let i = r.checkpoint; i <= g.stop; i++) {
        const frame = run.advance(g.events, i);
        frames.push({ s: frame.s.slice(), live: frame.live, step: frame.step });
      }
      if (
        frames.at(-1).step !== g.step ||
        (await hash(frames.at(-1).s)) !== g.stateHash ||
        frames.at(-1).live !== 0
      )
        throw Error("replay");
      const scope = $(".scope");
      const player = document.createElement("div");
      player.className = "death-player";
      player.innerHTML =
        '<canvas width="1600" height="960" aria-label="Replay of the final steps"></canvas><output></output><button type="button">Play final steps</button>';
      scope.append(player);
      let i = 0,
        timer;
      const btn = player.querySelector("button");
      const draw = () => {
        const f = frames[i];
        render(player.firstChild, f.s);
        player.querySelector("output").textContent =
          "REPLAY · Step " + fmt(f.step) + " · " + fmt(f.live) + " alive";
        if (!f.live) {
          clearInterval(timer);
          timer = null;
          btn.textContent = "Replay final steps";
        }
      };
      btn.onclick = () => {
        if (timer) {
          clearInterval(timer);
          timer = null;
          btn.textContent = "Continue replay";
          return;
        }
        if (i >= frames.length - 1) i = 0;
        draw();
        btn.textContent = "Pause";
        timer = setInterval(() => {
          if (!document.hidden && !t.hidden && i < frames.length - 1) {
            i++;
            draw();
          }
        }, 75);
      };
      draw();
    }
    if (!r.candidate) return;
    const model2 = await get(root + "candidate.json");
    const { candidate, ...training } = r;
    if (
      (await hash(JSON.stringify(model2))) !== candidate.hash ||
      model2.parent !== g.sha ||
      model2.trainingLog !== (await hash(JSON.stringify(training)))
    )
      throw Error("candidate");
    const tests = await get(root + "stress.json");
    const wins = (i) => tests.filter((v) => v.results[i].live > 0).length;
    $("#fit-note").innerHTML =
      `<p>We trained a candidate on ${fmt(r.rows)} wound-edge samples from this generation. It had ${fmt(candidate.live)} cells at the original endpoint. This replay uses the training record.</p><p>Separate stress tests · ${tests.length} scenarios<br>Original survived ${wins(0)} · Candidate survived ${wins(1)}</p>
 <p>Research candidate only. It has not been inscribed or activated.</p>
 <details><summary>Inspect each test</summary><dl>${tests.map((row) => `<div><dt>${esc(row.name)}</dt><dd>${row.results.map((a) => fmt(a.live)).join(" / ")}</dd></div>`).join("")}</dl><p>Living cells at the endpoint, original / candidate. Zero means extinction.</p></details>
 <p>${link(root + "candidate.json", "Candidate weights")} · ${link(root + "stress.json", "Test data")}</p>`;
  } catch {
    /* The verified run remains usable independently of the research archive. */
  }
}
