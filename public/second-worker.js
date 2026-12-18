import { prepare, trial, summary, delays } from "./second-cut.js";
let state;
self.onmessage = async ({ data }) => {
  try {
    if (data.init)
      state = await prepare(data.model, data.g, data.seq, data.seed);
    if (data.sweep) {
      for (const delay of delays)
        postMessage({ row: trial(state, delay, false) });
      postMessage({ complete: true });
      return;
    }
    const z = trial(state, data.delay);
    const proof = await summary(state, z);
    postMessage({
      id: data.id,
      trial: z,
      proof,
      base: state.base,
      control: data.init ? state.control : undefined,
    });
  } catch {
    postMessage({ error: true });
  }
};
