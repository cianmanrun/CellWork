// Prepare only the browser distribution. Never copy a database or server secrets.
import "./build.js";
import fs from "node:fs";
const root = "dist/public";
const url = new URL(
  process.env.PAGES_URL || "https://cianmanrun.github.io/CellWork/",
);
const prefix = url.pathname.replace(/\/$/, "");
if (!/^\/[A-Za-z0-9_\/-]*$/.test(url.pathname) || url.protocol !== "https:")
  throw Error("Unexpected Pages URL");
const api = process.env.PUBLIC_API_ORIGIN || "";
if (api && (new URL(api).protocol !== "https:" || new URL(api).origin !== api))
  throw Error("Expected HTTPS origin without credentials or path");
const html = fs
  .readFileSync(root + "/index.html", "utf8")
  .replace("<html ", "<html data-pages ")
  .replace(
    "<head>",
    '<head><meta name="cellwork-service" content="' + api + '">',
  )
  .replaceAll("__BASE__", url.origin + prefix)
  .replaceAll('href="/', 'href="' + prefix + "/")
  .replaceAll('src="/', 'src="' + prefix + "/");
for (const route of [
  "",
  "methods",
  "models",
  "live",
  "training",
  "generations",
  "verify",
  "privacy",
  "replay",
  "shared",
]) {
  const dest = root + "/" + route;
  fs.mkdirSync(dest, { recursive: true });
  fs.writeFileSync(dest + "/index.html", html);
}
fs.writeFileSync(root + "/404.html", html);
fs.writeFileSync(root + "/.nojekyll", "");
