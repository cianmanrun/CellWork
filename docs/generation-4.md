# Generation 4 · CW5

[Experiment](https://cianmanrun.github.io/CellWork/) · [Verify the record](https://cianmanrun.github.io/CellWork/verify/?id=4) · [Run data](https://cellwork-colony.vercel.app/api/runs/4)

## Bitcoin mainnet

The [commit](https://mempool.space/tx/438eddc565719add1a1b07d7cd1ca0d0a2c61cabaa8028b3ce2005410f915171) was included in block 980625. The [reveal](https://blockstream.info/tx/7614def90f17a01dc28a8d16de725da8320d5109db4e6047508e390a8540abad) was included in block 980626. The raw transaction matched at both sources. The only envelope is index 0. The extracted 18,663 bytes contain the weights, one-cell seed definition and the exact JS rule. Network fees totaled 9,966 sats. The 10,000 sat output remains attached to the inscription.

| Evidence | Value |
| --- | --- |
| Inscription | `7614def90f17a01dc28a8d16de725da8320d5109db4e6047508e390a8540abadi0` |
| Payload SHA-256 | `dcec802ce509eda67ad27b25449d562317f157f8d7e7b937ac20043733f47a46` |
| Weight file SHA-256 | `3ec684f20c1cc9892fa0ddc4d8e312fac7c01c5e0e84d7fb4add608f46aef547` |
| Runtime SHA-256 | `366340297820423a340f705b72dcfff1bd32a28b9e88d3927a920389b8b686f7` |

Do not edit the inscribed runtime or CW5 file. Freeze both when publishing a successor. Check the bytes via Verify or an independent ordinal index. A public explorer can be stale, especially before its index catches up.

## Solana mainnet

The [deployment](https://explorer.solana.com/tx/5a3f9qXgttr6jhK84nkPxKdNXqWGWNrxXP5cJE1rhLUdz6iQ992UUiCjZcB1zSRD14YBVyNGWmRkpD8wkDMpgkkq) installed the [erase program](https://explorer.solana.com/address/9mRPdm6uWL3tMBDtu8fewKmSM74jYRywRSdvPgq32Uza). [Initialization](https://explorer.solana.com/tx/53GC2iJrgkcgXTqY49vPRaPVtPSBHBxAcEHfJyLyg6BZwMniYuAiywLymphHNtTXcBn7gLshgXYmdXQ2DXDvQP9s) at finalized slot 482866784 committed the Bitcoin reference and created the [generation account](https://explorer.solana.com/address/G5kng7pMtjQUJNC73KjFT4iBgD32vdt5zMgkstkBjSUE). The deployer retains upgrade authority. Bytecode changes invalidate verification.

The live API derives the simulation step from finalized slots. Recovery and death are computed from the journal. They are not separate transactions. The browser and backend run the model off-chain. The owner workstation must stay online for project-sponsored cuts. The release does not automatically purchase another Bitcoin inscription after extinction.

Save the API JSON to run.json. With SOLANA_RPC set to a trusted archival mainnet endpoint, run `node tools/chain-check.js run.json` to check the initialization, ordered damage and deterministic record. See [operator procedures](owner-release.md) for custody and limits.
