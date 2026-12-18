// Public inputs only. Never load a wallet or take a URL or executable from an archive.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { build } from "./succession.js";
const read = async (route) => {
  const res = await fetch("https://cellwork-colony.vercel.app/api/" + route, {
    redirect: "error",
    signal: AbortSignal.timeout(45000),
  });
  if (!res.ok) throw Error("Archive unavailable");
  return res.json();
};
const all = await read("runs");
for (const item of all
  .filter(
    (g) =>
      g.network === "mainnet-beta" &&
      g.stop !== null &&
      g.reason === "extinct" &&
      g.synced,
  )
  .reverse()) {
  const id = item.id;
  if (!Number.isSafeInteger(id) || id < 4 || item.model !== "cw5") continue;
  const dir = "public/archive/" + id;
  if (fs.existsSync(dir + "/report.json")) continue;
  const g = await read("runs/" + id);
  if (
    g.id !== id ||
    g.model !== "cw5" ||
    g.config.program !== "9mRPdm6uWL3tMBDtu8fewKmSM74jYRywRSdvPgq32Uza" ||
    g.config.sponsor !== "8VYRE5Rq5PmErgVtu8QPNmovADJchCv6pRrYnK9BQ1Yx" ||
    g.config.wireGeneration !== id - 3 ||
    g.live !== 0 ||
    g.network !== "mainnet-beta" ||
    !g.synced ||
    g.stop !== g.step ||
    g.reason !== "extinct" ||
    !Number.isSafeInteger(g.step) ||
    g.step < 1 ||
    g.step > 10000000 ||
    g.events.length > 100000
  )
    throw Error("Invalid journal");
  delete g.before;
  delete g.snapshot;
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "cellwork-study-"));
  try {
    const file = path.join(tmp, "journal.json");
    fs.writeFileSync(file, JSON.stringify(g));
    execFileSync(process.execPath, ["tools/chain-check.js", file], {
      stdio: "inherit",
      timeout: 1800000,
    });
    await build(file, "public/archive");
    if (fs.existsSync(dir + "/candidate.json"))
      execFileSync(process.execPath, ["tools/stress.js", dir], {
        stdio: "inherit",
      });
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
  break;
}
