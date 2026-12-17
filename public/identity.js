import { $, t, get, notice, site, isStatic } from "./ui.js";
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
  privacy.textContent = t("Privacy", "隐私");
  const gh = target(
    "https://github.com/cianmanrun/CellWork",
    "GitHub",
    "github",
  );
  const x = document.createElement("div");
  x.id = "xlink";
  social.append(privacy, x, gh);
  footer.replaceChildren(ca, social);
  function paint(data) {
    const fingerprint = JSON.stringify(data);
    if (previous === fingerprint) return;
    previous = fingerprint;
    const label = document.createElement("span");
    label.textContent = "CA";
    const addr = document.createElement(data.ca ? "button" : "code");
    addr.textContent =
      data.ca || (data.error ? t("Unavailable", "暂时不可用") : "TBA");
    if (data.ca) {
      addr.title = t("Copy contract address", "复制合约地址");
      addr.onclick = async () => {
        try {
          await navigator.clipboard.writeText(data.ca);
          notice(t("Address copied", "地址已复制"));
        } catch {
          prompt(addr.title, data.ca);
        }
      };
    }
    ca.replaceChildren(label, addr);
    x.replaceChildren(
      target(
        data.x,
        data.x ? "X" : t("X · Address not set", "X · 暂未设置地址"),
        "x",
      ),
    );
  }
  paint({});
  async function tick() {
    if (!document.hidden) {
      try {
        paint(await get("/api/identity"));
      } catch {
        paint({ error: true });
      }
    }
    if (!isStatic) setTimeout(tick, 1500);
  }
  tick();
}
