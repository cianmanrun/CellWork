import { get, stat, esc, hosted, networkLabel } from "./ui.js";
import { dialog, picker, riskError } from "./wallet-dialog.js";
import { valid } from "./engine.js";
import { pub } from "./wire.js";
import { message, verifySigned, verifyPartial } from "./wire.js";
const wallets = new Set();
const api = {
  register(...items) {
    items.forEach((w) => wallets.add(w));
    return () => items.forEach((w) => wallets.delete(w));
  },
};
addEventListener("wallet-standard:register-wallet", (e) => {
  if (typeof e.detail === "function") e.detail(api);
});
dispatchEvent(new CustomEvent("wallet-standard:app-ready", { detail: api }));
// Pin the published deployment separately from the API supplying the live run.
export function permitted(g, p) {
  if (!hosted) return true;
  return (
    window.self === window.top &&
    window.isSecureContext &&
    g.network === "mainnet-beta" &&
    g.id === 4 &&
    g.model === "cw5" &&
    g.sha ===
      "3ec684f20c1cc9892fa0ddc4d8e312fac7c01c5e0e84d7fb4add608f46aef547" &&
    g.config.program === "9mRPdm6uWL3tMBDtu8fewKmSM74jYRywRSdvPgq32Uza" &&
    g.config.state === "G5kng7pMtjQUJNC73KjFT4iBgD32vdt5zMgkstkBjSUE" &&
    g.config.sponsor === "8VYRE5Rq5PmErgVtu8QPNmovADJchCv6pRrYnK9BQ1Yx" &&
    g.config.origin === 482866784 &&
    g.config.init ===
      "53GC2iJrgkcgXTqY49vPRaPVtPSBHBxAcEHfJyLyg6BZwMniYuAiywLymphHNtTXcBn7gLshgXYmdXQ2DXDvQP9s" &&
    valid(p) &&
    p.generation === g.id &&
    p.seq === g.count + 1 &&
    g.synced &&
    g.stop === null
  );
}
let securityStop = false;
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
  if (securityStop || !permitted(g, p)) {
    feedback(
      securityStop
        ? "Wallet security warning. Connection stopped."
        : "Could not verify this deployment or selection. No wallet request made.",
    );
    return false;
  }
  const chain =
    "solana:" + (g.network === "mainnet-beta" ? "mainnet" : g.network);
  const options = [...wallets].filter((w) => {
    try {
      return (
        typeof w?.name === "string" &&
        w.name.length > 0 &&
        w.name.length <= 64 &&
        Array.isArray(w.chains) &&
        w.chains.includes(chain) &&
        typeof w.features?.["standard:connect"]?.connect === "function" &&
        typeof w.features?.["solana:signTransaction"]?.signTransaction ===
          "function"
      );
    } catch {
      return false;
    }
  });
  const i = await picker(options, g.network);
  if (i < 0) return false;
  const w = options[i];
  feedback("Checking account…");
  try {
    const { accounts } = await bounded(
      w.features["standard:connect"].connect(),
    );
    const account = accounts.find((a) => a.chains.includes(chain));
    if (!account) throw Error("network");
    pub(account.address);
    p.actor = account.address;
    const sponsor = g.config.sponsor;
    const quote = await get("/api/quote", p);
    if (hosted && quote.fee !== 10000) throw Error("fee");
    const ok = await dialog({
      title: "Review transaction",
      network: g.network,
      selected: w,
      content:
        "<dl>" +
        stat("Account", esc(p.actor)) +
        stat("Network", esc(networkLabel(g.network))) +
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
      action: "Sign and submit",
    });
    if (ok < 0) return false;
    const fresh = await get("/api/quote", p);
    if (
      fresh.fee !== quote.fee ||
      !w.accounts.some((a) => a.address === p.actor && a.chains.includes(chain))
    )
      throw Error("changed");
    p.blockhash = fresh.blockhash;
    if (!permitted(g, p)) throw Error("changed");
    const msg = message({
      program: g.config.program,
      state: g.config.state,
      sponsor,
      actor: p.actor,
      blockhash: fresh.blockhash,
      generation: g.id,
      seq: p.seq,
      x: p.x,
      y: p.y,
      size: p.size,
    });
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
    if (riskError(e)) {
      securityStop = true;
      feedback(
        w.name + " blocked this request for security. Nothing was submitted.",
        true,
      );

      return false;
    }
    if (e?.message === "Sponsorship unavailable") {
      feedback(
        "Project fees are paused or the selection expired. No wallet fee was charged.",
      );
      return false;
    }
    feedback(
      localStorage.getItem(key)
        ? "Status unknown. Check the original transaction before retrying."
        : e?.message === "expired"
          ? "Selection expired. Select again."
          : "Signing canceled, timed out or account changed. Nothing was sent.",
    );
    return false;
  }
}
