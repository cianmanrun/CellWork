import { pub } from "./wire.js";
import { $, get, notice, site, isStatic } from "./ui.js";
const officialX = document.documentElement.hasAttribute("data-pages")
  ? "https://x.com/cellworkonx"
  : null;
let previous;
const icon = (name, title) => {
  const img = document.createElement("img");
  img.src = site("/brand/" + name + ".svg");
  img.width = 18;
  img.height = 18;
  img.alt = title;
  return img;
};
const target = (url, label, brand) => {
  const a = document.createElement(url ? "a" : "span");
  if (url) {
    a.href = url;
    a.target = "_blank";
    a.rel = "noopener noreferrer";
  }
  a.title = label;
  a.className = "social";
  a.append(icon(brand, label));
  return a;
};
export function identity() {
  const footer = $("footer");
  const ca = document.createElement("div"),
    social = document.createElement("div");
  ca.className = "address";
  social.className = "socials";
  const privacy = document.createElement("a");
  privacy.href = site("/privacy");
  privacy.textContent = "Privacy";
  const gh = target(
    "https://github.com/cianmanrun/CellWork",
    "GitHub",
    "github",
  );
  const x = document.createElement("div");
  x.id = "xlink";
  gh.classList.add("repo");
  social.append(x, gh);
  $("header .wrap").append(ca, social);
  const home = document.createElement("a");
  home.href = site("/");
  home.className = "home";
  home.append(icon("CellWork", ""), "CellWork");
  footer.replaceChildren(home, privacy);
  function paint(data) {
    data = {
      error: data?.error,
      ca:
        typeof data?.ca === "string" &&
        /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(data.ca)
          ? data.ca
          : null,
      x:
        typeof data?.x === "string" &&
        /^https:\/\/(?:www\.)?(?:x|twitter)\.com\/[A-Za-z0-9_]{1,15}\/?$/.test(
          data.x,
        )
          ? data.x
          : officialX,
    };
    const fingerprint = JSON.stringify(data);
    if (previous === fingerprint) return;
    previous = fingerprint;
    const label = document.createElement("span");
    label.textContent = "CA";
    const addr = document.createElement(data.ca ? "button" : "code");
    addr.textContent = data.ca || (data.error ? "Unavailable" : "TBA");
    if (data.ca) {
      const prefix = document.createElement("span");
      const suffix = document.createElement("span");
      prefix.textContent = data.ca.slice(0, -8);
      suffix.textContent = data.ca.slice(-8);
      addr.replaceChildren(prefix, suffix);
      addr.title = "Copy contract address · " + data.ca;
      addr.setAttribute("aria-label", addr.title);
      addr.onclick = async () => {
        try {
          await navigator.clipboard.writeText(data.ca);
          notice("Address copied");
        } catch {
          prompt(addr.title, data.ca);
        }
      };
    }
    ca.replaceChildren(label, addr);
    x.replaceChildren(
      target(data.x, data.x ? "X" : "X · Address not set", "x"),
    );
  }
  paint({});
  let revision = -1;
  let timer, active;
  let lastSuccess = 0;
  let failures = 0;
  async function tick() {
    if (document.hidden || active) return;
    const request = new AbortController();
    active = request;
    const started = performance.now();
    try {
      const data = await get("/api/identity", undefined, request.signal);
      if (request.signal.aborted) return;
      if ("revision" in data) {
        if (!Number.isSafeInteger(data.revision) || data.revision < revision)
          return;
        revision = data.revision;
      }
      if (data.ca != null && data.ca !== "") pub(data.ca);
      paint(data);
      lastSuccess = Date.now();
      failures = 0;
    } catch {
      if (request.signal.aborted) return;
      failures++;
      if (Date.now() - lastSuccess > 30000) paint({ error: true });
    } finally {
      if (active === request) {
        active = null;
        if (!isStatic && !document.hidden) {
          const interval = failures
            ? Math.min(1000 * 2 ** failures, 15000)
            : 950;
          timer = setTimeout(
            tick,
            Math.max(100, interval - (performance.now() - started)),
          );
        }
      }
    }
  }
  function wake() {
    clearTimeout(timer);
    active?.abort();
    active = null;
    tick();
  }
  if (!isStatic) {
    document.addEventListener("visibilitychange", wake);
    window.addEventListener("online", wake);
    window.addEventListener("pageshow", (event) => {
      if (event.persisted) wake();
    });
  }
  tick();
}
