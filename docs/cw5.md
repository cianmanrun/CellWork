# CW5 · Uneven repair

CW5 retains the CW3 pulse network and adds a trained local transport network. The public source snapshot is generation 2, step 107242. This was a living community trial. No extinction or chain transaction was inferred. The CW3 branch and its archived release source remain available for verification.

## Reproduction

Run `node tools/train-frontier.js` from a clean checkout. It replays the parent journal through the recorded head, checks its digest, samples the first eight wound boundaries and holds out the final three geometries. The seeded optimizer fits all layers of the added 7 → 12 → 1 ReLU network. Its inputs are neighbor count, local resistance, energy, excitation, stress and two signed components of the neighborhood energy gradient. The target is an explicit local conductivity rule. There are 5,200 generated tuples and 780 examples created from actual wound neighborhoods with four synthetic stress levels each. This is supervised local rule distillation. The objective does not optimize longevity directly.

The training report in `public/cw5-training.json` includes the parent digest, training input hashes, optimizer seed, mean squared error and learning rate for every epoch, and the results of the three withheld tests. The hash of its exact compact JSON is part of the model. These linked artifacts detect accidental substitutions given a trusted model hash. Retraining is required to check the optimizer claims independently. Historical epochs are never invented for older releases.

## Dynamics

Three original state planes store energy, excitation and refractory debt. The fourth integrates incoming energy at unoccupied sites and the fifth records stress in surviving tissue. A site can only be born next to living cells. The learned local rate depends on the neighborhood, with no target image, global wound center or frame schedule. Exposed cells accumulate stress. Supplying growing neighbors costs energy. The stress signal decays as a local process. No dead colony can spontaneously restart. Outcomes are deterministic for a given seed, journal and model. Growth from the surviving boundary is still expected.

The controlled comparison applies the last three recorded geometries to fresh colonies at step 350. It does not replay their original timing. Cut 9 misses CW5 entirely. At cut 10 the initial amounts of tissue differ. Cut 11 removes 64 cells in both models and reaches the recovery criterion at offsets 5 and 15. Additional stress trials are separate from the holdout. A longer repair, lower optimization error or more varied trajectory is not evidence of increased survival.

## Release

The one-file CW5 Bitcoin artifact includes weights, the training report hash, seed specification and executable transition source. It does not store the raw report or recordings on Bitcoin. Use `python chain/bitcoin.py budget --model cw5 --rate 2` to size a proposed one-input P2TR commit with change and one script-path reveal. This calculation assumes 64-byte default signatures, 10,000 sat postage and a 546 sat minimum change. The output sent to the inscription owner is separate from miner fees. Check the actual wallet's coin selection, output order and fees before signing. Never reuse an inscription-bearing coin as funding.

Only the original program and CW3 receipt have been demonstrated on public Solana Devnet. Mainnet requires separate inscription, chain verification, deployment, fee authorization and archival RPC. See [the activation procedure](sponsored-release.md).
