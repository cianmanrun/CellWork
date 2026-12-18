import { outcome } from "./attribution.js";
import { W, H } from "./engine.js";
export const horizon = 1024;
export function region(e) {
  return {
    x: Math.max(0, Math.min(e.x + Math.floor(e.size / 2) - 24, W - 48)),
    y: Math.max(0, Math.min(e.y + Math.floor(e.size / 2) - 15, H - 30)),
    width: 48,
    height: 30,
  };
}
// The unmodified model runs on its entire lattice. Keep only the visible
// channels in the 48 x 30 viewport for transport and scrubbing.
export function pack(s, box) {
  const { width, height, x, y } = box;
  const out = new Uint8Array(width * height * (s.length >= 3 * W * H ? 3 : 1));
  for (let i = 0; i < out.length; i += width) {
    const row = i / width,
      pos = (Math.floor(row / height) * H + y + (row % height)) * W + x;
    out.set(s.subarray(pos, pos + width), i);
  }
  return out;
}
export function statusFor(e, result, g) {
  return result.limited ? "Open at +" + horizon : outcome(e, result, g);
}
export function speed(length) {
  // Replay the first few steps slowly, then fit long repairs into ~15 s.
  return Math.max(16, Math.min(310, Math.round(14000 / length)));
}
