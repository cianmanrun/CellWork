import { get, btn, stat, esc, on, $, notice } from "./ui.js";
import { message, verifySigned, verifyPartial } from "./wire.js";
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
      btn("cancelTx", "Cancel", "text") +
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
  let { sig, height } = pending;
  for (let i = 0; i < 25; i++) {
    const r = await get(
      "/api/receipt?" + (sig ? "tx=" + sig : "request=" + pending.request),
    );
    if (!sig && r.sig) {
      sig = r.sig;
      pending.sig = sig;
      localStorage.setItem(key, JSON.stringify(pending));
      localStorage.setItem("cellwork-last-" + pending.generation, sig);
    }
    if (
      r.status === "failed" ||
      (r.status === "unknown" && r.height > height)
    ) {
      localStorage.removeItem(key);
      feedback("Failed or expired. Review the selection again.");
      return false;
    }
    if (r.status === "finalized") {
      localStorage.removeItem(key);
      feedback("Finalized. Waiting for the indexed stroke.");
      return true;
    }
    feedback(
      (r.status === "confirmed"
        ? "Confirmed"
        : !sig
          ? "Waiting for project fee signature"
          : "Checking original transaction") +
        " · " +
        (sig || pending.request).slice(0, 10) +
        "…",
    );
    await new Promise((f) => setTimeout(f, 1200));
  }
  feedback(
    "Still pending. Review again to check this signature. Do not resubmit.",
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
    feedback("No compatible Solana Wallet Standard wallet on this network.");
    return false;
  }
  const i = await choose(
    "Connect a wallet",
    "<p>" + chain + "</p>",
    options.map((w) => w.name),
  );
  if (i < 0) return false;
  const w = options[i];
  feedback("Checking account…");
  try {
    const { accounts } = await bounded(
      w.features["standard:connect"].connect(),
    );
    const account = accounts.find((a) => a.chains.includes(chain));
    if (!account) throw Error("network");
    p.actor = account.address;
    const sponsor = g.config.sponsor;
    const quote = await get("/api/quote", p);
    const ok = await choose(
      "Review transaction",
      "<dl>" +
        stat("Account", esc(p.actor)) +
        stat("Network", chain) +
        stat("Program", esc(g.config.program)) +
        stat("Generation", g.id) +
        stat("Region", p.x + ", " + p.y + " · " + p.size + " × " + p.size) +
        stat("Preview · living cells", p.preview) +
        stat("Network fee", quote.fee + " lamports") +
        (sponsor
          ? stat("Paid by CellWork", esc(sponsor)) + stat("Your cost", "0 SOL")
          : "") +
        "</dl><p>" +
        "One erase instruction. The number of affected cells can change before finalization. " +
        (sponsor
          ? "Your signature authorizes only this cut. Your wallet pays no fee."
          : "Network fees may apply on failure.") +
        "" +
        "</p>",
      ["Sign and submit"],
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
        transaction: Uint8Array.of(
          msg[0],
          ...new Uint8Array(64 * msg[0]),
          ...msg,
        ),
      }),
    );
    const proof = await (sponsor ? verifyPartial : verifySigned)(
      raw,
      msg,
      p.actor,
    );
    if (
      !w.accounts.some((a) => a.address === p.actor && a.chains.includes(chain))
    )
      throw Error("changed");
    const pending = {
      height: fresh.lastValidBlockHeight,
      generation: g.id,
      ...(sponsor ? { request: proof } : { sig: proof }),
    };
    localStorage.setItem(key, JSON.stringify(pending));
    if (!sponsor) localStorage.setItem("cellwork-last-" + g.id, proof);
    try {
      const result = await get("/api/send", {
        ...p,
        raw: btoa(String.fromCharCode(...raw)),
      });
      if (sponsor && result.sig) {
        pending.sig = result.sig;
        localStorage.setItem(key, JSON.stringify(pending));
        localStorage.setItem("cellwork-last-" + g.id, result.sig);
      }
    } catch (err) {
      if (sponsor && err.message === "Sponsorship unavailable") {
        localStorage.removeItem(key);
        feedback("No fee sponsored. Refresh the selection and try again.");
        return false;
      }
      // If submission was interrupted, resolve the original request by its signature.
    }
    return await receipt(feedback);
  } catch (e) {
    if (e.message === "Sponsorship unavailable") {
      feedback(
        "Project fees are paused or the selection expired. No wallet fee was charged.",
      );
      return false;
    }
    feedback(
      localStorage.getItem(key)
        ? "Status unknown. Check the original transaction before retrying."
        : e.message === "expired"
          ? "Selection expired. Select again."
          : "Signing canceled, timed out or account changed. Nothing was sent.",
    );
    return false;
  }
}
