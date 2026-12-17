import fs from "node:fs";
import path from "node:path";
const root = process.argv[2] || "dist/vercel";
for (const name of [
  "package.json",
  "package-lock.json",
  "vercel.json",
  "api/colony.js",
  "service.js",
  "schema.js",
  "../public/engine.js",
  "../public/clock.js",
  "../public/cw3.json",
  "../public/cw4.json",
]) {
  const dest = path.join(root, name.replace("../public/", "runtime/"));
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.copyFileSync("hosted/" + name, dest);
}
