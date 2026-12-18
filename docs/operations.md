# Deployment and maintenance

## Local and hosted operation

Run Node 24.14+ in one process. Keep the working directory at repository root. `npm ci && npm run check && npm test && npm run build` builds dist/public. Use `node --env-file=.env server.js` with a private copy of .env.example. The operator commands must see the same DB variable. Mount a persistent writable data directory. Run behind HTTPS with a fixed public ORIGIN, a private application port, request timeouts and per-client throttling. If TRUST_PROXY=1, overwrite X-Real-IP at the proxy and block direct origin access. Never cache /api. Wallet and Web Crypto require secure contexts.

An optional Dockerfile runs the same build. Build with `docker build -t cellwork .`. Start with `docker run -d --name cellwork --restart unless-stopped -p 127.0.0.1:4173:4173 -v cellwork:/app/data --env-file .env cellwork`. For this container use HOST=0.0.0.0, STATIC_ROOT=public and DB=/app/data/runs.sqlite. Set SANDBOX=0. Terminate TLS at a reverse proxy. Static hosting alone cannot run SQLite, shared experiments or metadata updates.

Run one writer per volume. Monitor /api/health (503 on a stale run), /api/runs, HTTP errors, disk space, event counts, finalized slot lag, chain RPC quota and server process memory. Run a staging soak test before a public opening. Do not expose a sandbox behind a public proxy. With no generation the local trial is fully usable. A standalone isolated shared trial can use SANDBOX=1 on a fresh loopback database.

## Static frontend with remote service

The workflow accepts the GitHub repository variable PUBLIC_API_ORIGIN, for example an HTTPS origin with no path or trailing slash. The publishing workflow sets PAGES_URL to https://cellwork.network/. Use https://cellwork.network for CLIENT_ORIGIN on the hosted service and set ORIGIN to the API origin. Run the Pages workflow again. No keys belong in these origins. Set SANDBOX=0. The migration also accepts the previous Pages origin for existing tabs and the original research client. Retire that exception when the operator session has migrated. The API only accepts explicit signed transactions for public writes. Remove the variable and redeploy to return to a standalone browser edition.

## Project links

The header reads `/api/identity` every 950 ms in a visible, connected tab. A regional CDN may reuse the public response for up to one second. Network latency, cold starts and retries can extend propagation. The page ignores older revisions, stops background polling, rechecks on reconnect and shows Unavailable after prolonged failures. Static-only Pages without an API uses links.json.

### Hosted CA

The production service stores one Solana address and an increasing revision in Postgres. The publisher uses a dedicated, non-exportable Windows CNG P-256 signing key. It cannot sign Solana transactions. No wallet files or database credentials are used by the publisher.

1. On the publishing account, run `./tools/publish-ca.ps1 -Setup`. Store only the returned public coordinates in the **production** Vercel variable `CELLWORK_CA_PUBLIC_KEY` for cellwork-colony. Deploy the service once. The same command retrieves the public value again. To rotate, enroll a new Windows account, replace the variable and redeploy. Retire prior deployments with access to the production database when revoking a key.
2. Run `./tools/publish-ca.ps1 -Check` to sign a conditional no-change update and verify the production role. Verify the mint and its provenance separately before publication.
3. Run `./tools/publish-ca.ps1 -CA ADDRESS` or `./tools/publish-ca.ps1 -Clear` to return to TBA. A signed change binds the operation, address, revision and server time. A stale revision fails with 409. If the response is lost, check the record before retrying. A successful clear overrides the legacy PUBLIC_CA fallback. No new deployment is needed for address changes.

Run `npm test` for the isolated database suite. Build with PUBLIC_API_ORIGIN set to https://cellwork-colony.vercel.app using `node tools/pages.js`, then run `python tests/ca_browser.py` with Playwright and Chrome. This browser check intercepts API requests locally.

### Local SQLite

Only a trusted local process can write this database. With the same environment as the server, run `node tools/identity.js ca ADDRESS` or `node tools/identity.js x https://x.com/HANDLE`. Clear with `node tools/identity.js ca -` or `node tools/identity.js x -`. With Docker use docker exec in the running container. The controller checks Solana or EVM address syntax and X profile URL shape. Confirm mint ownership separately before publication. No write tokens are shipped. GitHub links directly to the code repository. The X and GitHub icons are from Simple Icons 13.21.0, CC0, subject to the respective brand guidelines.

## Generations and recovery

Stop the server before opening or closing a generation. `node tools/admin.js close` seals the current record. `node tools/admin.js open cw3` opens the next sandbox. Public runs use a network file as below. Death persists automatically. The server never starts another generation on death. Retain immutable model JSON, manifest and engine releases with the journal.

Run `node tools/backup.js /private/backup-directory` for an online SQLite backup with integrity and checkpoint checks or stop the writer and copy the entire data volume including any WAL files. Keep encrypted off-host snapshots, test restore in isolation and check `PRAGMA integrity_check`. Reopen with the same binary and model hashes. Download the latest record and run tools/verify.js. If chain history is missing, keep writes disabled, switch to a complete archival RPC for the same cluster and retry. Never resolve a gap by renumbering records. Test migrations against a copy, then back up and stop the writer before installing a new build. Roll back the release and matching data copy together.

## Bitcoin

Install Python dependencies from requirements.txt in a virtual environment. Use Bitcoin Core 29.0 on PATH or set BITCOIND. `python chain/bitcoin.py regtest` launches a fresh isolated node, mines test coins, constructs a Taproot Ordinals envelope and mines its commit and reveal. It compares witness bytes with the original payload and removes the temporary chain. No public RPC, paid operations or keys are needed.

`python chain/bitcoin.py export --model cw5` creates dist/cw5.inscription.json with the actual engine, initialization and weights. Obtain separate authorization, fee review and an external ord wallet for any public inscription. Inscribe these exact bytes with application/json. Use `python chain/bitcoin.py verify --model cw5 --inscription ID --ord http://127.0.0.1:80` against an independent synced ord index. After also checking confirmation and provenance, use the same command with `--ord https://ordinals.com --register` to record the exact mainnet content match in public/inscriptions.json. Review, rebuild and restart. The UI states the operator check boundary. An HTTP content comparison is not an SPV proof. Never execute downloaded rule source without review.

## Solana

Use Python 3.12 on Linux for LiteSVM. With Zig 0.14.1 executable on PATH or ZIG set, run `python chain/compile.py` then `python chain/solana_test.py`. The linker is intentionally limited to the supplied relocation-free call-free entrypoint. It uses a single executable segment with the strict sBPF v3 ELF layout. Compare the output with the image digest in program.js and check the deployed bytes before enabling fees. Recheck loader compatibility on the target validator before deployment. Review the binary and program upgrade authority independently.

After authorization, deploy dist/erase.so on a separate staging validator first. Provision a new 16-byte account per generation. `python chain/initialize.py PAYER PROGRAM GENERATION BLOCKHASH RENT_LAMPORTS --commitment "MEMO"` builds a partially signed create-and-initialize transaction. Provide exact rent exemption from getMinimumBalanceForRentExemption(16). The ephemeral account signs only its creation. The fee payer must verify and sign with their wallet. The helper neither signs for the payer nor submits. Use the finalized initialization slot as origin. Confirm owner and state value. First generate MEMO using `node tools/commitment.js cw3 GENERATION mainnet-beta` in the reviewed release after registering the inscription. Replace the network for staging. Keep the entire output as a single argument. Its model digest, engine digest, inscription ID and payload digest must match the file you reviewed. A network file is JSON with init (finalized initialization signature), network (devnet, testnet or mainnet-beta), program, state, origin, open (earliest server-accepted step, default 0) and tick (estimated milliseconds per slot, default 400). Keep the RPC endpoint in SOLANA_RPC. The RPC must support finalized account, history, transaction, fee and signature status queries.

Run `node tools/admin.js open cw3 /private/network.json` while stopped. The account generation must equal the next database ID. The first run uses 1. Test with a real Wallet Standard wallet on the staging cluster. Verify withdrawals and transfers are absent from the reviewed instruction. Confirm RPC genesis and receipt in an independent explorer before opening writes. The on-chain sequence is optimistic. Concurrent attempts with the same next sequence may fail and cost a fee. The standalone server has no private signer. The separate [hosted sponsor](sponsored-release.md) requires a dedicated fee-payer secret. External chain use, deployment and fees require operator authorization.
