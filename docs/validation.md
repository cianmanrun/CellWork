# Acceptance record

Local Windows host, Node 24.14.1, Chromium via Chrome, Firefox via Playwright, isolated SQLite, Bitcoin Core 29.0 regtest, Zig 0.14.1 and solders 0.27.1 via Linux LiteSVM. No public network writes. Reproduction requires the tools listed in operations.md. Install the two browser engines with Playwright. Tests write screenshots and downloaded records to ignored test-results/. The UI never imports test fixtures.

| Check | Procedure | Observed |
|---|---|---|
| Node | npm run check, npm test, npm run build | Engine JS type check, seven tests and syntax/build verification passed. Node warns about experimental SQLite. |
| Growth | Train and replay from index 7760 | CW1 starts at one and stabilizes at 3,225. A 16-square cut at (72,40) on step 55 met recovery at 63. A seed cut ended at zero permanently. |
| Timing | node tools/benchmark.js | 1,000 steps and 50 cuts in 509 ms, p95 1.24 ms, 52.5 MiB RSS in one run. Hardware-specific, not a capacity guarantee. |
| Two browsers | python tests/browser.py after production build | Chrome and Firefox passed desktop 1440, tablet 1024 and touch 390/360 checks. Dark root with light and dark preferences. English and simplified Chinese routes, file verification, timeline, keyboard cut, reset, methods, comparisons, error and privacy pages exercised. |
| Shared | Offline B while A erases, reconnect B and reload | Both recomputed the same digest as the server. Sample Chrome step 78 b81b6508a95e7ceb073fd505ae15e6f8fd4e4087be175832734e87adc490a528. Firefox step 258 3511030c79b2857b87faf31b34466445860f86196be74a4788e1d7c457816520. Fresh clocks and event IDs produce new digests. |
| Replay | Select an event and open the same link in a fresh context | Matched the delta, omission only in B. A changed coordinate failed browser verification. Original JSON passed the independent CLI. |
| Chain | python chain/bitcoin.py regtest | 7,574 bytes confirmed and read back exactly, SHA-256 c2bd4768c536d0b526cd11fe1f602a3ba723bf648f167f3461f647d1e3bacbbc. Temporary chain removed. |
| Program | python chain/compile.py and python chain/solana_test.py | Loaded real sBPF, initialized account, accepted sequences 1 and 2, rejected duplicate, wrong generation and out of bounds. |
| Wallet | python tests/wallet.py | Browser ephemeral Web Crypto signer, Wallet Standard adapter and test RPC transport with LiteSVM execution. Rejection, changed account, altered signature and accelerated timeout all cleared before successful retry. One effective stroke. Wrong cluster and stale selections tested separately by Node. |
| Metadata | python tests/identity.py | Independent DB, no public writer. CA, copy, X link, reset, mobile width and GitHub link passed. One observed refresh took 1.36 seconds. |
| Security | npm audit, malformed input, signature and integrity tests | Zero reported npm advisories at check time. No production npm dependencies. Independent security review still needed. |

## Boundaries

No public deployment, mainnet inscription, external wallet extension approval, public validator deployment, mainnet confirmation, production hosting credentials or payment occurred. A local RPC fixture exercises the real signed instruction and local VM, not remote RPC availability. The regtest is intentionally ephemeral. No long-term multi-region soak, mobile hardware lab, third-party penetration audit or running container verification is claimed. The tests cover representative navigation and interactions, not every wallet/browser combination. Test the selected production infrastructure and independently review contract code before opening paid writes.
