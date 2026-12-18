import { handleIdentity } from "../identity.js";
import { allowed, processRun, connect } from "../service.js";
import { authorized } from "../relay.js";
import { createHmac } from "node:crypto";
export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  const primary = process.env.CLIENT_ORIGIN || "https://cellwork.network";
  // Existing tabs and the running research client still use the Pages origin.
  const legacy = "https://cianmanrun.github.io";
  const origin =
    primary === "https://cellwork.network" && req.headers.origin === legacy
      ? legacy
      : primary;
  res.setHeader("Vary", "Origin");
  res.setHeader("Access-Control-Allow-Origin", origin);
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  res.setHeader("Access-Control-Max-Age", "3600");
  const fail = (s, error) => res.status(s).json({ error });
  if (req.method === "OPTIONS") return res.status(204).end();
  const { route, number, from = "0", resume } = req.query;
  if (route === "relay") {
    if (req.method !== "POST" || !authorized(req.headers.authorization))
      return fail(403, "Unavailable");
    if (
      !req.body ||
      Number(req.headers["content-length"]) > 1600 ||
      JSON.stringify(req.body).length > 1600
    )
      return fail(400, "Invalid relay request");
    try {
      const result = await processRun({ route, selection: req.body });
      return res.status(200).json(result.data);
    } catch {
      return fail(503, "Not ready");
    }
  }
  if (route === "identity") return handleIdentity(req, res, connect);
  if (
    ![
      "runs",
      "wall",
      "run",
      "health",
      "stroke",
      "quote",
      "send",
      "find",
      "receipt",
    ].includes(route)
  )
    return fail(404, "Unknown route");
  const write = ["stroke", "quote", "send"].includes(route);
  if (req.method !== (write ? "POST" : "GET"))
    return fail(405, "Invalid method");
  let cut, client;
  if (write) {
    if (req.headers.origin !== origin) return fail(403, "Invalid origin");
    if (
      !/^application\/json\b/i.test(req.headers["content-type"] || "") ||
      Number(req.headers["content-length"]) > 1600
    )
      return fail(400, "Invalid request");
    cut = req.body;
    if (!allowed(cut) || JSON.stringify(cut).length > 1600)
      return fail(400, "Invalid cut");
    const ip =
      req.headers["x-vercel-forwarded-for"] ||
      req.headers["x-real-ip"] ||
      "anonymous";
    client = createHmac("sha256", process.env.POSTGRES_URL)
      .update(String(ip))
      .digest("hex");
  }
  const id = ["run", "wall"].includes(route) ? Number(number) : cut?.generation;
  if (
    (["run", "wall"].includes(route) &&
      (!Number.isSafeInteger(id) || id < 1 || id > 2147483647)) ||
    !/^\d{1,6}$/.test(from)
  )
    return fail(400, "Invalid generation or cursor");
  try {
    const out = await processRun({
      route,
      id,
      resume: resume === "1",
      from: Number(from),
      cut: route === "stroke" ? cut : null,
      selection: cut,
      signature: req.query.tx,
      request: req.query.request,
      client,
    });
    return res.status(out.status || 200).json(out.data);
  } catch (e) {
    console.error(
      "CellWork request failed",
      String(e.code || e.name).slice(0, 40),
    );
    return fail(503, "Shared record unavailable");
  }
}
