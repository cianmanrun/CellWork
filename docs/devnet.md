# A sponsored cut on Solana Devnet

[Open the stored experiment in Verify](https://cianmanrun.github.io/CellWork/verify/?proof=devnet). This is a separate, archived Devnet run of CW3. It is excluded from the production generation list, rankings and counts. Its initialization memo explicitly says uninscribed. No real SOL or BTC was spent.

| Evidence | Observation |
| --- | --- |
| [Program deployment](https://explorer.solana.com/tx/3NHuR1EMb1L4Z8f1oZ6S8kky4tZ8envLTwFqxD7JV8UcFDCU1koHykgmbzJcnvBZAmgVzGtY7d3wShdF8tLruDqb?cluster=devnet) | Slot 534255460. The [program](https://explorer.solana.com/address/HbwDSHL6XZDRDr7oT5fK2V9Z6MN59eQPivRdkVjrjATY?cluster=devnet) is a 640-byte sBPF v3 executable. SHA-256 `30460abda7724e5f2393a7949186372319c7573cd40921e96c109a904171789d`. |
| [Signed initialization](https://explorer.solana.com/tx/3aHHUTHCNvNunbT4odMEWgKig6T3LFMe4YtC6L83CjCERxnuJr2i6wcs3LY1srno4urvZhH1EZUbGFuUfkfkoT5T?cluster=devnet) | Slot 534255983. The instruction created a 16-byte state and committed the model and engine hashes. |
| [Signed erase](https://explorer.solana.com/tx/4VkeQfspNFhNBsK9NuiWv6HUvsJuQyTGBNC8UHm8SK8ei7ETM7tcz8v11G9EorAcSyTqqMc2ULEJ58fpYzbXzrBJ?cluster=devnet) | Finalized slot 534256328. The square at (90,43) measured 8 × 8. The sponsor paid 10,000 lamports. The browser signer started and ended with zero. |
| Local recomputation | The cut removed 64 cells at step 346. The wound met the recovery condition at step 351. The run at step 365 had 5,377 living cells. The replay digest was `63e655d1c2ffc52c3afaeb32d71fa011a79fbcf269d41a0242cd88157d935005`. |

Verify checks two Ed25519 signatures locally. Check on Solana requests a fresh receipt from the fixed public endpoint. Finality, slot and fee are RPC observations. A signature alone cannot prove inclusion. Recovery comes from a deterministic replay and creates no transaction. For full verification download the run and use `node tools/chain-check.js FILE` with SOLANA_RPC set to an independent Devnet archive endpoint. Public Devnet history can be reset or pruned.

## Reproduce without a public transaction

Build the program as documented in operations.md, then follow validation.md to start the loopback validator. Run `npm ci`, `node tools/stage.js` and `npm ci --prefix dist/vercel --ignore-scripts`. Run `python tests/sponsored_validator.py` with the test validator running on 127.0.0.1:18899. LOCAL_TEST_PROGRAM can select a different locally deployed address. The test uses Chrome, an ephemeral Wallet Standard adapter, a temporary payer, the hosted transaction handler, and a local PostgreSQL database via PGlite. It simulates losing the HTTP reply after submission. It checks that an identical request returns the prior signature, a changed request is rejected, and the original cut can be recovered without charging twice.

The explicit --devnet mode only uses the official Devnet endpoint and requires DEVNET_TEST_KEYFILE, DEVNET_TEST_ADDRESS and DEVNET_TEST_PROGRAM for an isolated test wallet and matching deployed binary. It spends test SOL. DEVNET_TEST_INIT optionally resumes an unused initialization. Do not give this test a mainnet wallet. The test intentionally limits its budget to one fee. Third-party wallet compatibility and long-term public capacity need separate validation. Neither the local test host nor its credentials belong in a deployment.
