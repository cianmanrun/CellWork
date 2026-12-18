import { createPublicKey, verify } from "node:crypto";
import { pub } from "../public/wire.js";

export function authorizedChange(body, key, now = Date.now()) {
  if (!body || !key || typeof key !== "string") return false;
  const { op, revision, time, value, signature } = body;
  if (
    !["set", "clear", "check"].includes(op) ||
    !Number.isSafeInteger(revision) ||
    revision < 0 ||
    revision > 2147483646 ||
    !Number.isSafeInteger(time) ||
    time > now + 5000 ||
    time < now - 60000 ||
    typeof value !== "string" ||
    typeof signature !== "string" ||
    signature.length !== 88 ||
    (op !== "set" && value !== "-")
  )
    return false;
  try {
    if (op === "set") {
      if (value.length > 44 || !pub(value).some(Boolean)) return false;
    }
    const point = Buffer.from(key, "base64");
    if (point.length !== 64) return false;
    const publicKey = createPublicKey({
      format: "jwk",
      key: {
        kty: "EC",
        crv: "P-256",
        x: point.subarray(0, 32).toString("base64url"),
        y: point.subarray(32).toString("base64url"),
      },
    });
    const message = [
      "cellwork-colony.vercel.app/ca/v1",
      op,
      revision,
      time,
      value,
    ].join("|");
    return verify(
      "sha256",
      Buffer.from(message),
      { key: publicKey, dsaEncoding: "ieee-p1363" },
      Buffer.from(signature, "base64"),
    );
  } catch {
    return false;
  }
}

export async function identityRecord(db, change, env) {
  let row;
  if (!change) {
    [row] = await db`select ca, revision from cellwork.site_ca where singleton`;
  } else if (change.op === "check") {
    // Exercise the exact database role without changing the published address.
    [row] =
      await db`update cellwork.site_ca set ca=ca where singleton and revision=${change.revision} returning ca, revision`;
  } else {
    const ca = change.op === "set" ? change.value : null;
    [row] =
      await db`update cellwork.site_ca set ca=${ca}, revision=revision+1 where singleton and revision=${change.revision} returning ca, revision`;
  }
  if (!row) return null;
  return {
    ca: row.revision === 0 ? env.PUBLIC_CA || null : row.ca,
    revision: row.revision,
    x: env.PUBLIC_X || "https://x.com/cellworkonx",
    now: Date.now(),
  };
}
export async function handleIdentity(req, res, connect, env = process.env) {
  const write = req.method === "POST";
  const fail = (code, error) => res.status(code).json({ error });
  if (!write && req.method !== "GET") return fail(405, "Invalid method");
  if (
    write &&
    (req.headers.origin ||
      !/^application\/json\b/i.test(req.headers["content-type"] || "") ||
      Number(req.headers["content-length"]) > 512 ||
      JSON.stringify(req.body ?? null).length > 512 ||
      !authorizedChange(req.body, env.CELLWORK_CA_PUBLIC_KEY))
  )
    return fail(403, "Publisher signature required");
  try {
    const data = await identityRecord(
      await connect(),
      write ? req.body : null,
      env,
    );
    if (!data) return fail(409, "Refresh the revision");
    if (!write && !req.query?.read)
      res.setHeader(
        "Vercel-CDN-Cache-Control",
        "public, max-age=1, must-revalidate",
      );
    return res.status(200).json(data);
  } catch {
    return fail(503, "Address temporarily unavailable");
  }
}
