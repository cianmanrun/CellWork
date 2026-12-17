import fs from "node:fs";
import { model } from "../ledger.js";
import { spawnSync } from "node:child_process";
for (const { id } of JSON.parse(fs.readFileSync("public/models.json")).models)
  model(id);
for (const file of [
  "server.js",
  "anchor.js",
  "rpc.js",
  "ledger.js",
  ...fs
    .readdirSync("public")
    .filter((n) => n.endsWith(".js"))
    .map((n) => "public/" + n),
]) {
  if (
    spawnSync(process.execPath, ["--check", file], { stdio: "inherit" }).status
  )
    process.exit(1);
}
fs.rmSync("dist/public", { recursive: true, force: true });
fs.cpSync("public", "dist/public", { recursive: true });
console.log("Production assets ready in dist/public");
