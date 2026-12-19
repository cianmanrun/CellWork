import { W, H, N } from "./engine.js";
import { steps } from "./ripple-core.js";
export const ramp = [
  "#fff6c9",
  "#ffda90",
  "#ffbb50",
  "#ff991d",
  "#ef7b0b",
  "#cc5409",
  "#a63a05",
  "#7b2505",
];
export const colors = ["#000", "#231d17", "#ec8212", "#fff7d0", "#9faac6"];
export function paint(canvas, result, at, mode, pin = -1) {
  const ctx = canvas.getContext("2d"),
    {
      frames,
      first,
      report: { source: e },
    } = result;
  ctx.save();
  ctx.scale(canvas.width / W, canvas.height / H);
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, W, H);
  for (let i = 0; i < N; i++) {
    const code = frames[at * N + i],
      t = first[i];
    let color = colors[code];
    if (mode === "arrival") {
      if (t >= 0 && t <= at)
        color = ramp[Math.min(7, Math.floor((t * 8) / steps))];
      else color = code === 1 ? "#25221d" : "#000";
    } else if (mode === "life" && code === 2) color = "#231d17";
    if (color === "#000") continue;
    ctx.fillStyle = color;
    ctx.fillRect((i % W) + 0.05, Math.floor(i / W) + 0.05, 0.9, 0.9);
  }
  ctx.lineWidth = 0.38;
  ctx.setLineDash([0.8, 0.55]);
  ctx.strokeStyle = "#fff";
  ctx.strokeRect(e.x - 0.24, e.y - 0.24, e.size + 0.48, e.size + 0.48);
  ctx.setLineDash([]);
  if (pin >= 0) {
    const x = (pin % W) + 0.5,
      y = Math.floor(pin / W) + 0.5;
    ctx.lineWidth = 0.3;
    ctx.strokeStyle = "#fff";
    ctx.beginPath();
    ctx.moveTo(x - 4, y);
    ctx.lineTo(x + 4, y);
    ctx.moveTo(x, y - 4);
    ctx.lineTo(x, y + 4);
    ctx.stroke();
    ctx.strokeStyle = "#000";
    ctx.strokeRect(x - 0.75, y - 0.75, 1.5, 1.5);
  }
  ctx.restore();
}
