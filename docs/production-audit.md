# CellWork · production readiness

## Scope

The public Pages release reads the current CW5 generation from Vercel and Postgres. See [the deployment limits](community.md). Consult the [release manifest](../public/inscriptions.json) for verified Bitcoin references and [live run index](https://cellwork-colony.vercel.app/api/runs) for each generation's actual network. See [owner release](owner-release.md) for the current controls. [Verification results](validation.md) describe the evidence that exists. [Operations](operations.md) contains the exact commands.

| Area | Implemented and checked | Still needed before public opening |
| --- | --- | --- |
| Scientific runtime | Deterministic five-plane CW5 NCA with directional repair, frozen CW3 baseline and archived CW4 shape experiment, learned local costs and firing drive, extinction, controls, omission replay and measured recovery. | Review long-run dynamics across resistance seeds. No guarantee that any instance will last a particular time. |
| Generational inheritance | An extinct record seals automatically. Isolated training verifies the parent, mines surviving injury boundaries and produces a new manifest without overwriting prior models. | Operator reviews held-out performance, registers each release and authorizes its new onchain initialization. A seed-only death may leave no training material. |
| Bitcoin | Export, Taproot commit/reveal regtest, recovery, ordinal ID readback and exact-byte checks. Mainnet initialization refuses unregistered or stale release bytes. | Approve the exact payload and fee in an external ord wallet. Verify confirmation through Bitcoin Core and an independent synced ord index. Register the ID and publish the manifest. HTTP content equality alone does not prove inclusion. |
| Solana | The 640-byte sBPF v3 image passed LiteSVM, local Agave and [public Devnet](devnet.md). Chain genesis, owner, signed initialization memo, executable program, finalized order and journal hashes checked. Browser confirms just the reviewed instruction. | Provide archival RPC and funded external payer, independently review deployed code and test third-party wallet applications, then explicitly approve mainnet rent, fees, program ID and upgrade policy. |
| Shared state | One SQLite WAL writer, periodic resume cache, idempotency, cursor sync, offline write lock, recovery and browser replay. Pages uses the off-chain hosted API, serialized by a Postgres row lock. | Persistent host with encrypted off-host backups, storage alerts, fixed TLS origin and restore drills. Monitor /api/health and compare independent RPC. No multi-writer consensus or horizontal write scaling. |
| Verification | Browser and CLI replay from seed. Separate chain-check compares all ordered finalized operations and release commitment. | Publish trusted program and initialization addresses and immutable release hashes outside the service. Re-run checks with independent archive RPC. The operator can close a run, so archival completeness still needs independent review. |
| Capacity and security | Fixed 100,000-input program ceiling per generation, input validation, rate limit, strict origin and single-writer transaction tests. | Benchmark the intended peak load and large journals. Full replay is linear in simulated steps. Keep a hard memory budget for history, enforce edge traffic limits and review contract, wallet and TLS setup independently. No external audit, multi-week soak or container runtime validation asserted. |

## Release sequence

1. Freeze a tagged checkout, reproduce weights, run tests and export the exact release payload. Never alter engine bytes after inscription. Preserve each release for independent audit.
2. Test restore, public-test validator deployment, extension signing and abort paths. Check expected transaction costs separately. Leave production writes disabled until all checks pass.
3. Obtain explicit approvals for Bitcoin inscription and Solana program deployment. Record the verified Bitcoin ID and hash. Generate the release commitment, sign the exact generation initialization externally and save its finalized signature, state, program and origin slot. A Solana signature alone cannot prove that an inscription exists.
4. With the server stopped, run the operator open command with the approved network file. Use a fresh database for the first production run. Set SANDBOX=0. Serve one backend over HTTPS and attach the site. Keep operator tools off the public API.
5. Compare exports from two clients and run both CLI verifiers with the correct archived release. If there is a dispute, stale RPC or failed reconstruction, stop accepting traffic, preserve the database, investigate the archive and restore only a matching release and data pair. UI withdrawal of writes cannot prevent direct third-party instructions to the Solana program.

No step here asks for a seed phrase or a private key in chat or in the repository.
