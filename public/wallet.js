import { get, t, btn, stat, esc, on, $, notice } from "./ui.js";
import { message, verifySigned } from "./wire.js";
const wallets = new Set();
const api = {
  register(...items) {
    items.forEach((w) => wallets.add(w));
    return () => items.forEach((w) => wallets.delete(w));
  },
};
addEventListener("wallet-standard:register-wallet", (e) => e.detail(api));
dispatchEvent(new CustomEvent("wallet-standard:app-ready", { detail: api }));
function choose(label, html, choices) {
  return new Promise((resolve) => {
    const d = document.createElement("dialog");
    d.innerHTML =
      "<h3>" +
      label +
      "</h3>" +
      html +
      '<div class="controls">' +
      choices.map((s, i) => btn("choice" + i, esc(s))).join("") +
      btn("cancelTx", t("Cancel", "取消"), "text") +
      "</div>";
    document.body.append(d);
    choices.forEach((_, i) => on("choice" + i, () => d.close(String(i))));
    on("cancelTx", () => d.close());
    d.onclose = () => {
      d.remove();
      resolve(d.returnValue === "" ? -1 : +d.returnValue);
    };
    d.showModal();
  });
}
const key = "cellwork-pending";
async function bounded(p) {
  let timeout;
  try {
    return await Promise.race([
      p,
      new Promise((_, reject) => {
        timeout = setTimeout(() => reject(Error("timeout")), 60000);
      }),
    ]);
  } finally {
    clearTimeout(timeout);
  }
}
export async function receipt(feedback) {
  const pending = JSON.parse(localStorage.getItem(key) || "null");
  if (!pending) return false;
  const { sig, height } = pending;
  for (let i = 0; i < 12; i++) {
    const r = await get("/api/receipt?tx=" + sig);
    if (
      r.status === "failed" ||
      (r.status === "unknown" && r.height > height)
    ) {
      localStorage.removeItem(key);
      feedback(
        t(
          "Failed or expired. Review the selection again.",
          "交易失败或过期。请重新核对选区。",
        ),
      );
      return false;
    }
    if (r.status === "finalized") {
      localStorage.removeItem(key);
      feedback(
        t(
          "Finalized. Waiting for the indexed stroke.",
          "已最终确认，等待索引生效。",
        ),
      );
      return true;
    }
    feedback(
      (r.status === "confirmed"
        ? t("Confirmed", "已确认")
        : t("Checking original transaction", "正在查询原交易")) +
        " · " +
        sig.slice(0, 10) +
        "…",
    );
    await new Promise((f) => setTimeout(f, 1200));
  }
  feedback(
    t(
      "Still pending. Review again to check this signature. Do not resubmit.",
      "仍在确认。再次核对会查询原签名，请勿重发。",
    ),
  );
  return false;
}
export async function wallet(g, p, feedback) {
  if (localStorage.getItem(key)) return receipt(feedback);
  const chain =
    "solana:" + (g.network === "mainnet-beta" ? "mainnet" : g.network);
  const options = [...wallets].filter(
    (w) =>
      w.chains.includes(chain) &&
      w.features["standard:connect"] &&
      w.features["solana:signTransaction"],
  );
  if (!options.length) {
    feedback(
      t(
        "No compatible Solana Wallet Standard wallet on this network.",
        "此网络没有可用的 Solana 标准钱包。",
      ),
    );
    return false;
  }
  const i = await choose(
    t("Connect a wallet", "连接钱包"),
    "<p>" + chain + "</p>",
    options.map((w) => w.name),
  );
  if (i < 0) return false;
  const w = options[i];
  feedback(t("Checking account…", "正在核对账户…"));
  try {
    const { accounts } = await bounded(
      w.features["standard:connect"].connect(),
    );
    const account = accounts.find((a) => a.chains.includes(chain));
    if (!account) throw Error("network");
    p.actor = account.address;
    const quote = await get("/api/quote", p);
    const ok = await choose(
      t("Review transaction", "核对交易"),
      "<dl>" +
        stat(t("Account", "账户"), esc(p.actor)) +
        stat(t("Network", "网络"), chain) +
        stat(t("Program", "程序"), esc(g.config.program)) +
        stat(t("Generation", "世代"), g.id) +
        stat(
          t("Region", "选区"),
          p.x + ", " + p.y + " · " + p.size + " × " + p.size,
        ) +
        stat(t("Preview · living cells", "预览 · 活细胞"), p.preview) +
        stat(t("Fee", "手续费"), quote.fee + " lamports") +
        "</dl><p>" +
        t(
          "One erase instruction. The number of affected cells can change before finalization. Network fees may apply on failure.",
          "一条擦除指令。最终生效时受影响数量可能变化。失败交易也可能产生手续费。",
        ) +
        "</p>",
      [t("Sign and submit", "签名并提交")],
    );
    if (ok < 0) return false;
    const fresh = await get("/api/quote", p);
    if (
      fresh.fee !== quote.fee ||
      !w.accounts.some((a) => a.address === p.actor && a.chains.includes(chain))
    )
      throw Error("changed");
    p.blockhash = fresh.blockhash;
    const msg = message({ ...p, ...g.config });
    const [{ signedTransaction: raw }] = await bounded(
      w.features["solana:signTransaction"].signTransaction({
        account,
        chain,
        transaction: Uint8Array.of(1, ...new Uint8Array(64), ...msg),
      }),
    );
    const sig = await verifySigned(raw, msg, p.actor);
    if (
      !w.accounts.some((a) => a.address === p.actor && a.chains.includes(chain))
    )
      throw Error("changed");
    localStorage.setItem(
      key,
      JSON.stringify({ sig, height: fresh.lastValidBlockHeight }),
    );
    localStorage.setItem("cellwork-last-" + g.id, sig);
    try {
      await get("/api/send", { ...p, raw: btoa(String.fromCharCode(...raw)) });
    } catch {
      /* Query by the original signature even if the HTTP response was lost. */
    }
    return await receipt(feedback);
  } catch (e) {
    feedback(
      localStorage.getItem(key)
        ? t(
            "Status unknown. Check the original transaction before retrying.",
            "状态未知，请先核对原交易。",
          )
        : e.message === "expired"
          ? t("Selection expired. Select again.", "选区已过期，请重新选择。")
          : t(
              "Signing canceled, timed out or account changed. Nothing was sent.",
              "签名取消、超时或账户变更。未提交交易。",
            ),
    );
    return false;
  }
}
