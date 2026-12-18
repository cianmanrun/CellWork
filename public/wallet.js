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
  const sponsor = g.config?.sponsor;
  const i = await picker(options, g.network, Boolean(sponsor));
  if (i < 0) return false;
  const w = options[i];
  let phase = "connect";
  feedback("Connecting to " + w.name + "…", true);
  try {
    const { accounts } = await bounded(
      w.features["standard:connect"].connect(),
    );
    phase = "account";
    const account = accounts.find(
      (a) =>
        a.chains?.includes(chain) &&
        (!a.features || a.features.includes("solana:signTransaction")),
    );
    if (!account) throw Error("network");
    pub(account.address);
    p.actor = account.address;
    if (sponsor && sponsor === p.actor) throw Error("payer");
    const currentAccount = () =>
      w.accounts.find((a) => a.address === p.actor && a.chains.includes(chain));
    let fresh, signer;
    const sponsoredMainnet = sponsor && g.network === "mainnet-beta";
    for (;;) {
      phase = "quote";
      feedback(
        sponsor
          ? "Wallet connected. Checking CellWork fee sponsorship…"
          : "Checking network fee…",
        true,
      );
      const started = Date.now();
      const quote = await get(
        "/api/quote",
        sponsoredMainnet ? { ...p, refresh: true } : p,
      );
      if ((hosted || sponsoredMainnet) && quote.fee !== 10000)
        throw Error("fee");
      if (!currentAccount()) throw Error("changed");
      if (sponsoredMainnet && Number.isSafeInteger(quote.step)) {
        if (
          quote.step < p.step ||
          !Number.isSafeInteger(quote.preview) ||
          quote.preview < 1 ||
          quote.preview > p.size * p.size
        )
          throw Error("expired");
        p.step = quote.step;
        p.preview = quote.preview;
      }
      feedback("");
      phase = "review";
      const ok = await dialog({
        title: "Review transaction",
        network: g.network,
        selected: w,
        content:
          (sponsor
            ? '<p class="fee-note"><strong>You pay 0 SOL.</strong> CellWork pays the Solana network fee. Your signature authorizes one cut.</p>'
            : "") +
          "<dl>" +
          stat("Account", esc(p.actor)) +
          stat("Network", esc(networkLabel(g.network))) +
          stat("Program", esc(g.config.program)) +
          stat("Generation", g.id) +
          stat("Region", p.x + ", " + p.y + " · " + p.size + " × " + p.size) +
          stat("Live cells", p.preview) +
          (sponsor
            ? stat("CellWork pays", quote.fee / 1e9 + " SOL") +
              stat("Fee payer", esc(sponsor))
            : stat("Network fee", quote.fee + " lamports")) +
          "</dl><p>" +
          "The cell count can change before confirmation. " +
          (sponsor
            ? "Reject any request to spend your SOL."
            : "Network fees may apply on failure.") +
          "</p>",
        action: sponsor ? "Sign cut · 0 SOL" : "Sign and submit",
        expiresAt: started + 20000,
      });
      if (ok < 0) return false;
      signer = currentAccount();
      if (!signer) throw Error("changed");
      // The user can refresh an old quote but must approve the updated
      // review again. Never make a network request between approval and signing.
      if (Date.now() >= started + 20000) continue;
      fresh = quote;
      break;
    }
    p.blockhash = fresh.blockhash;
    if (!permitted(g, p)) throw Error("expired");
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
    // In the sponsored legacy message the payer is first and the participant
    // is the second, read-only signer. Fail closed before opening the wallet.
    if (
      sponsor &&
      (msg[0] !== 2 ||
        msg[1] !== 1 ||
        !pub(sponsor).every((v, i) => msg[4 + i] === v) ||
        !pub(p.actor).every((v, i) => msg[36 + i] === v))
    )
      throw Error("payer");
    phase = "sign";
    feedback(
      "Open " +
        w.name +
        " to review the pending cut." +
        (sponsor ? " CellWork pays the fee. You pay 0 SOL." : ""),
      true,
    );
    const [{ signedTransaction: raw }] = await bounded(
      w.features["solana:signTransaction"].signTransaction({
        account: signer,
        chain,
        transaction: Uint8Array.of(
          msg[0],
          ...new Uint8Array(64 * msg[0]),
          ...msg,
        ),
      }),
    );
    phase = "verify";
    const proof = await (sponsor ? verifyPartial : verifySigned)(
      raw,
      msg,
      p.actor,
    );
    if (!currentAccount()) throw Error("changed");
    phase = "submit";
    feedback(
      sponsor ? "Requesting CellWork’s fee signature…" : "Submitting the cut…",
      true,
    );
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
        feedback(sponsorMessage(err.code) + " Nothing was sent.");
        return false;
      }
      // If submission was interrupted, resolve the original request by its signature.
    }
    return await receipt(feedback);
  } catch (e) {
    if (localStorage.getItem(key)) {
      feedback(
        "Status unknown. Check the original transaction before retrying.",
        true,
      );
      return false;
    }
    if ((phase === "connect" || phase === "sign") && riskError(e)) {
      securityStop = true;
      feedback(
        w.name + " blocked this request for security. Nothing was submitted.",
        true,
      );
      return false;
    }
    feedback(walletFailure(phase, e, w.name) + " Nothing was sent.");
    return false;
  }
}

function walletFailure(phase, error, name) {
  const reason = error?.message,
    code = Number(error?.code);
  if (reason === "changed")
    return "Wallet account changed. Reconnect to review the cut.";
  if (reason === "payer")
    return "Could not verify a separate fee payer. Use a participant wallet.";
  if (reason === "fee")
    return "Network fee changed or could not be verified. Review the cut again.";
  if (reason === "expired")
    return "Selection expired. Choose living cells again.";
  if (reason === "Sponsorship unavailable") return sponsorMessage(error.code);
  if (phase === "quote")
    return "Could not refresh the network fee. Check your connection and retry.";
  if (phase === "account")
    return (
      "No compatible Solana signing account. Check the selected account in " +
      name +
      "."
    );
  if (phase === "verify")
    return "The returned transaction or signature could not be verified.";
  if (phase === "review") return "Could not display the cut for review.";
  if (phase === "submit") return "Could not save a receipt on this device.";
  const action = phase === "connect" ? "connection" : "signature";
  if (reason === "timeout")
    return name + " " + action + " timed out. Open your wallet and retry.";
  if (code === 4001 || /reject|declin|cancel|denied/i.test(reason))
    return name + " " + action + " declined.";
  if (code === -32002) return "Check the pending request in " + name + ".";
  if (code === -32603)
    return (
      name +
      " returned an internal error (-32603). Check that it is unlocked and has a Solana account."
    );
  if (code === -32601 || code === 4200)
    return name + " does not support this request for the selected account.";
  if (code === 4100 || code === 4900)
    return name + " is disconnected or not authorized. Reconnect your wallet.";
  return (
    name +
    " " +
    action +
    " failed" +
    (Number.isSafeInteger(code) ? " (" + code + ")" : "") +
    "."
  );
}

function sponsorMessage(code) {
  switch (code) {
    case "ENDED":
      return "This generation ended. Return to the experiment.";
    case "SYNCING":
      return "The colony is catching up. Retry when synchronized.";
    case "SEQUENCE":
      return "Another cut arrived first. Review the updated colony.";
    case "SELECTION":
      return "The selected cells changed or the cut expired. Select living cells again.";
    case "COOLDOWN":
      return "Wait ten seconds after the previous request before submitting another cut.";
    case "IN_FLIGHT":
      return "Another cut is waiting for confirmation. Check the live record before retrying.";
    case "BUDGET":
      return "CellWork’s fee budget is exhausted. Your wallet will not be charged.";
    case "QUOTE_RPC":
      return "The Solana fee check failed. Try the review again.";
    case "FEE":
      return "The network fee changed. CellWork stopped the request.";
    case "VALIDATION":
      return "The service could not validate this cut. Check the live record.";
    default:
      return "Fee sponsorship is unavailable. CellWork will not charge your wallet.";
  }
}
