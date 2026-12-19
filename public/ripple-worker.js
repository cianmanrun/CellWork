import { study } from "./ripple-core.js";
self.onmessage = async ({ data: { model, g, seq, seed } }) => {
  try {
    const r = await study(model, g, seq, seed, (step) =>
      postMessage({ progress: step }),
    );
    postMessage({ result: r }, [
      r.frames.buffer,
      r.first.buffer,
      r.firstLife.buffer,
    ]);
  } catch {
    postMessage({ error: true });
  }
};
