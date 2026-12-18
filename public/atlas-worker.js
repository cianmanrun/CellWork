import { atlas, decodeCut, match, branch, receipt } from "./atlas-core.js";
let model, g, seeds, rows, current;
self.onmessage = async ({ data: d }) => {
  const { ticket, action } = d;
  try {
    if (action === "init") {
      model = d.model;
      g = d.g;
      seeds = d.seeds;
      rows = await atlas(model, g, seeds, d.first, d.last);
      postMessage({ ticket, rows });
      return;
    }
    const row = rows.find((r) => r.seq === d.seq);
    if (!row) throw Error("Unknown source");
    if (current?.seq !== row.seq) {
      const { raw } = await decodeCut(model, g, row.seq, seeds[row.seq]);
      current = { seq: row.seq, raw, best: match(raw, row) };
    }
    const state = current;
    if (action === "select")
      return postMessage({ ticket, raw: state.raw, best: state.best });
    state.a ??= branch(model, state.raw, row, row);
    const b = branch(model, state.raw, row, d.pos);
    const data = await receipt(g.sha, g.id, row, state.a, b);
    postMessage({ ticket, a: state.a, b, receipt: data });
  } catch {
    postMessage({ ticket, error: true });
  }
};
