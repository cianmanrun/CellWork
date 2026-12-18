const $ = (id) => document.getElementById(id),
  show = (text) => ($("note").textContent = text);
let info,
  packet,
  signed,
  busy = false;
const providers = [];
function register(...ws) {
  for (const w of ws) {
    if (
      !w.features?.["solana:signTransaction"] ||
      !w.features["standard:connect"] ||
      providers.includes(w)
    )
      continue;
    $("provider").add(new Option(w.name, String(providers.length)));
    providers.push(w);
  }
  return () => {};
}
addEventListener("wallet-standard:register-wallet", (e) =>
  e.detail({ register }),
);
dispatchEvent(
  new CustomEvent("wallet-standard:app-ready", { detail: { register } }),
);
async function post(action, data = {}) {
  const r = await fetch("/" + action, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Release": document.querySelector('meta[name="release"]').content,
    },
    body: JSON.stringify(data),
  });
  const body = await r.json();
  if (!r.ok) throw Error(body.message || "Local access denied");
  return body;
}
const bytes = (b) => Uint8Array.from(atob(b), (c) => c.charCodeAt(0));
const b64 = (a) => btoa(Array.from(a, (b) => String.fromCharCode(b)).join(""));
const asHex = (a) =>
  Array.from(a, (b) => b.toString(16).padStart(2, "0")).join("");
function bind(id, fn, event = "onclick") {
  $(id)[event] = async () => {
    if (busy) return;
    busy = true;
    try {
      await fn();
      await refresh();
    } catch (e) {
      show(e.message || "Request cancelled. Nothing new was submitted.");
    } finally {
      busy = false;
    }
  };
}
async function refresh() {
  info = await post("summary");
  const r = info.record;
  $("btc").textContent = "Inscription owner and change\n" + info.btc;
  $("fees").textContent =
    `Input ${info.input} sats · Miner fees ${info.quote.fees_sat} sats at ${info.quote.sat_per_vbyte} sat/vB · Inscription ${info.quote.retained_postage_sat} sats · Change ${info.change} sats`;
  $("proof").textContent =
    "Payload SHA-256\n" +
    info.sha +
    "\nExpected commit\n" +
    info.commit +
    "\nExpected inscription ID (unverified until indexed)\n" +
    info.expected;
  $("sol").textContent = info.sol;
  $("record").textContent = JSON.stringify(r, null, 2);
  $("build").disabled = !r.inscription || !!r.pending || !!r.state;
  $("receipt").disabled = !r.pending;
  $("wallet").disabled = $("import").disabled = !!r.reveal;
  $("send").disabled = !info.ready || !!r.reveal;
}
async function verify(signed) {
  show("Checking the owner signature and original input…");
  show((await post("bitcoin-check", { signed })).message);
}
bind("download", async () => {
  const a = document.createElement("a");
  a.download = "CellWork-CW5-commit.psbt";
  a.href = URL.createObjectURL(new Blob([bytes(info.psbt)]));
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  show("Unsigned PSBT exported. Keep the reveal in the release folder.");
});
bind(
  "import",
  async () => {
    const file = $("import").files[0];
    $("import").value = "";
    if (!file || file.size > 56000) throw Error("Expected a signed PSBT.");
    const b = new Uint8Array(await file.arrayBuffer());
    await verify(b[0] === 112 ? b64(b) : new TextDecoder().decode(b).trim());
  },
  "onchange",
);
bind("wallet", async () => {
  if (!window.unisat)
    throw Error(
      "No UniSat extension detected. You can use a separate PSBT wallet.",
    );
  const addresses = await window.unisat.requestAccounts();
  if (addresses[0] !== info.btc)
    throw Error(
      "Choose the displayed Taproot account. No signature requested.",
    );
  const hex = await window.unisat.signPsbt(asHex(bytes(info.psbt)), {
    autoFinalized: true,
    toSignInputs: [{ index: 0, address: info.btc }],
  });
  await verify(b64(Uint8Array.from(hex.match(/../g), (v) => parseInt(v, 16))));
});
bind("send", async () => {
  if (
    !confirm(
      "Mainnet. Spend " +
        info.quote.fees_sat +
        " sats in fees and return the inscription and change to " +
        info.btc +
        "?",
    )
  )
    return;
  show("Submitting the exact pair…");
  show((await post("bitcoin-send", { confirm: info.commit })).message);
});
bind("verify", async () => {
  show("Checking two Bitcoin sources and the Ordinals index…");
  show((await post("bitcoin-read")).message);
});
bind("build", async () => {
  $("submit").disabled = $("sign").disabled = true;
  signed = null;
  show("Checking network, fees and simulation…");
  packet = await post("solana-build");
  const { packet: wire, ...review } = packet;
  $("request").textContent = JSON.stringify(review, null, 2);
  $("sign").disabled = false;
  show("Request ready. Fee and rent are in lamports.");
});
bind("sign", async () => {
  const w = providers[+$("provider").value];
  if (!w) throw Error("No compatible Solana Wallet Standard wallet connected.");
  const { accounts } = await w.features["standard:connect"].connect();
  const account = accounts.find(
    (a) => a.address === info.sol && a.chains.includes("solana:mainnet"),
  );
  if (!account) throw Error("Choose the exact sponsor account shown here.");
  const [result] = await w.features["solana:signTransaction"].signTransaction({
    account,
    chain: "solana:mainnet",
    transaction: bytes(packet.packet),
  });
  signed = b64(result.signedTransaction);
  $("submit").disabled = false;
  show("Signed locally. Review before mainnet submission.");
});
bind("submit", async () => {
  if (
    !confirm(
      "Submit " + packet.phase + " to Solana mainnet using " + info.sol + "?",
    )
  )
    return;
  $("submit").disabled = $("sign").disabled = true;
  show(
    (await post("solana-send", { signed, confirm: packet.account })).message,
  );
});
bind("receipt", async () => show((await post("solana-read")).message));
refresh()
  .then(() =>
    show(
      info.record.state
        ? "Deployment recorded. Review the activation checklist."
        : info.record.inscription
          ? "Bitcoin verified. Continue with Solana."
          : "Waiting for wallet approval or confirmation.",
    ),
  )
  .catch((e) => show(e.message));
