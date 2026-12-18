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
const policy = [
  "default-src 'self'",
  "script-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "font-src 'self'",
  "worker-src 'self'",
  "connect-src 'self' https://api.mainnet-beta.solana.com https://blockstream.info https://mempool.space " +
    api,
].join("; ");
const html = fs
  .readFileSync(root + "/index.html", "utf8")
  .replace("<html ", "<html data-pages ")
  .replace(
    "<head>",
    '<head><meta name="cellwork-service" content="' +
      api +
      '"><meta http-equiv="Content-Security-Policy" content="' +
      policy +
      '">',
  )
  .replaceAll("__BASE__", url.origin + prefix);
// The same artifact must boot on the project path and the custom domain.
// Import URLs, workers and navigation then follow the actual module location.
const assets = (base) =>
  html.replaceAll('href="/', 'href="' + base).replaceAll('src="/', 'src="' + base);
for (const route of [
  "",
  "methods",
  "models",
  "live",
  "training",
  "token",
  "generations",
  "verify",
  "privacy",
  "replay",
  "shared",
]) {
  const dest = root + "/" + route;
  fs.mkdirSync(dest, { recursive: true });
  fs.writeFileSync(dest + "/index.html", assets(route ? "../" : "./"));
}
fs.writeFileSync(root + "/404.html", assets(prefix + "/"));
fs.writeFileSync(root + "/.nojekyll", "");
