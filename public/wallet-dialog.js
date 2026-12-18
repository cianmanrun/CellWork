import { esc, site, networkLabel } from "./ui.js";

const assets = new Map([
  ...[
    "phantom",
    "solflare",
    "coinbase",
    "exodus",
    "ledger",
    "trust",
    "brave",
    "torus",
    "coin98",
    "tokenpocket",
    "mathwallet",
  ].map((name) => [name, name + ".svg"]),
  ...["backpack", "glow", "safepal", "zerion"].map((name) => [
    name,
    name + ".png",
  ]),
]);

function logo(w) {
  const name = w.name.toLowerCase().replace(/[^a-z0-9]/g, "");
  const path = /^zerion(wallet)?(solana)?$/.test(name)
    ? "zerion.png"
    : assets.get(name) || assets.get(name.replace(/wallet$/, ""));
  const icon = document.createElement("span");
  icon.className = "wallet-icon";
  const sources = [];
  if (
    typeof w.icon === "string" &&
    w.icon.length <= 500000 &&
    /^data:image\/(?:png|webp|jpeg|svg\+xml);base64,[\w+/]+=*$/i.test(w.icon)
  )
    sources.push(w.icon);
  if (path) {
    const local = site("/brand/wallets/" + path);
    if (path === "zerion.png") sources.unshift(local);
    else sources.push(local);
  }
  const img = new Image();
  img.alt = "";
  img.referrerPolicy = "no-referrer";
  const next = () => {
    if (sources.length) {
      img.src = sources.shift();
      icon.replaceChildren(img);
    } else icon.textContent = w.name.slice(0, 1).toUpperCase();
  };
  img.onerror = next;
  next();
  return icon;
}

export function dialog({
  title,
  network,
  content = "",
  options,
  action,
  expiresAt,
  selected,
  watch,
}) {
  return new Promise((resolve) => {
    const d = document.createElement("dialog");
    d.className = "wallet-sheet";
    d.setAttribute("aria-labelledby", "wallet-title");
    d.innerHTML = `<div class="wallet-head"><span>CellWork &nbsp;/&nbsp; ${esc(networkLabel(network))}</span>
    <button id="cancelTx" type="button" aria-label="Close dialog"><svg viewBox="0 0 18 18" width="18" height="18" aria-hidden="true"><path d="M4 4L14 14M4 14L14 4" stroke="currentColor" stroke-width="1.5"/></svg></button></div>
    <h2 id="wallet-title">${esc(title)}</h2>${content}`;
    const cancel = d.querySelector("#cancelTx");
    // Resolve on the actual click, before a later dialog-close event can
    // lose transient user activation needed by wallet popup windows.
    let unwatch;
    const choose = (i) => {
      unwatch?.();
      d.close(String(i));
      d.remove();
      resolve(i);
    };
    cancel.onclick = () => d.close();
    if (options) {
      const list = document.createElement("div");
      list.className = "wallet-options";
      const refresh = () => {
        d.querySelector("h2").textContent = options.length
          ? "Connect a wallet"
          : "No compatible wallet detected";
        d.querySelector(".wallet-help").textContent = options.length
          ? "Connecting shares your public address only. Each cut requires a separate review and signature."
          : "Open this page in a Solana wallet browser or unlock your extension. Compatible wallets appear here automatically.";
        list.replaceChildren();
        for (const [i, w] of options.entries()) {
          const row = document.createElement("button");
          row.type = "button";
          row.id = "choice" + i;
          const name = document.createElement("span");
          name.textContent = w.name;
          const mark = document.createElement("small");
          mark.textContent = "Detected";
          mark.setAttribute("aria-hidden", "true");
          row.append(logo(w), name, mark);
          row.onclick = () => choose(i);
          list.append(row);
        }
      };
      refresh();
      unwatch = watch?.(refresh);
      d.append(list);
      d.insertAdjacentHTML(
        "beforeend",
        '<p class="wallet-safety">CellWork never asks for your recovery phrase. Respect any warning from your wallet.</p>',
      );
    }
    if (selected) d.querySelector("h2").before(logo(selected));
    let expiryTimer;
    if (action) {
      const b = document.createElement("button");
      b.type = "button";
      b.id = "choice0";
      b.className = "primary wallet-approve";
      b.textContent = action;
      if (expiresAt) {
        expiryTimer = setTimeout(
          () => {
            b.textContent = "Refresh expired review";
          },
          Math.max(0, expiresAt - Date.now()),
        );
      }
      b.onclick = () => choose(0);
      d.append(b);
    }
    d.onclose = () => {
      unwatch?.();
      clearTimeout(expiryTimer);
      d.remove();
      resolve(d.returnValue === "" ? -1 : Number(d.returnValue));
    };
    d.onclick = (e) => {
      if (e.target === d) {
        const b = d.getBoundingClientRect();
        if (
          e.clientX < b.left ||
          e.clientX > b.right ||
          e.clientY < b.top ||
          e.clientY > b.bottom
        )
          d.close();
      }
    };
    document.body.append(d);
    d.showModal();
    cancel.focus({ preventScroll: true });
  });
}

export function picker(options, network, sponsored = false, watch) {
  return dialog({
    title: "Connect a wallet",
    network,
    options,
    watch,
    content:
      (sponsored
        ? '<p class="fee-note"><strong>You pay 0 SOL.</strong> CellWork pays the Solana network fee.</p>'
        : "") + '<p class="wallet-help"></p>',
  });
}
export const riskError = (e) =>
  /malicious|suspicious|fraud|欺诈|詐騙|诈骗|blocked|phishing|unsafe|scam|dangerous|security risk|恶意|可疑|风险|阻止|拦截|钓鱼/i.test(
    String(e?.message ?? e),
  );
