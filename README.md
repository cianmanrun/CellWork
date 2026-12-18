# CellWork

**One pixel against the entire internet.**

A living, editable 160 × 96 neural cellular automaton. Grow a colony from one cell, cut a hole in it, then replay the record with exactly one stroke omitted. The reference simulator runs locally without a wallet.

[Join the shared colony](https://cianmanrun.github.io/CellWork/) or [run a private copy](https://cianmanrun.github.io/CellWork/?local). Both use CW3. The [community service](docs/community.md) keeps the earlier CW4 trial available for replay.

## CW3 · excitable tissue

A cell holds resource, excitation and refractory debt. A learned local function and explicit resource constraints produce travelling pulses, delayed extinction and repair. Nothing animates the colony separately from its state. Try [two controlled injuries](https://cianmanrun.github.io/CellWork/generations/#assay) or inspect the [model card](docs/model.md). The [production audit](docs/production-audit.md) separates local evidence from public-chain requirements.

## GitHub Pages

[Open the browser edition](https://cianmanrun.github.io/CellWork/). Local growth, erasure, replay links, four models, Methods and imported run verification work on this static host. The hosted build uses PUBLIC_API_ORIGIN for shared records and project identity. Without that setting Pages uses public/links.json and local runs only. The hosted service can activate [sponsored Solana generations](docs/sponsored-release.md) after a verified Bitcoin release. The standalone server remains available for self-hosting. Only publish confirmed project links. Run `node tools/pages.js` then `python tests/pages.py` to check the project subpath locally. Run `npm run build` again before serving the Node distribution.

## Run

Use Node 24.14 or newer with npm. From a clean checkout run

```sh
npm ci
npm run check
npm test
npm run build
npm start
```

Open http://127.0.0.1:4173/ in a recent browser. Use this exact origin for local writes. Node may warn that node:sqlite is experimental. The server has no third-party JS runtime dependencies. Its built-in HTTP server serves source assets by default. Set STATIC_ROOT=dist to preview the production build.

To start a **shared local sandbox**, stop the server, run `node tools/admin.js open cw3` once, then `npm start`. Open /shared in two windows. No blockchain transaction occurs in this mode. An empty database defaults to local trials only. No service, contract, public inscription or paid network is provisioned by cloning this repository.

## A reproducible first experiment

1. Wait for growth, choose 16 × 16, select the center and confirm. On touch screens choose a tool before dragging. With keyboard focus on the grid use arrows, Enter and Escape. Use Reset to return to a paused seed.
2. The record under the figure tracks population, recovery and the most recent cut. Open **Replay this stroke** and use the shared timeline or Difference map. The link includes the local cut sequence in a fragment or the shared generation and event ID.
3. Download the run. Open /verify, load the file and recompute. Alternatively run `npm run verify -- path/to/run.json` in a clean checkout. Editing a coordinate without updating the digest must fail. This proves reproducibility against a given record. Chain provenance requires independent sources.
4. Open /generations to compare CW1 through CW4 against the same held-out cut. The /methods microscope is a separate colony.

## Research and operation

- [Architecture and evidence format](docs/architecture.md)
- [Deployment, recovery and maintenance](docs/operations.md)
- [Acceptance tests and limitations](docs/validation.md)
- [Source and model provenance](docs/model.md)

`npm run train` deterministically regenerates the four reference models. Do this in a separate research checkout, never over a live archive. `node tools/benchmark.js` measures 1,000 steps with 50 cuts. The official brand files are supplied unchanged. No third-party weights are required.

This experiment is independent of the authors of [Growing Neural Cellular Automata](https://distill.pub/2020/growing-ca/). See also this [separate demonstration](https://davidpreichert.github.io/neural-ca/demo.html). Neither is bundled or endorsed.
