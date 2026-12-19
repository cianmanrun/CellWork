# CellWork

**One pixel against the entire internet.**

A living, editable 160 × 96 neural cellular automaton. Grow a colony from one cell, cut a hole in it, then replay the record with exactly one stroke omitted. The reference simulator runs locally without a wallet.

[Join the shared colony](https://cellwork.network/) or [run a private copy](https://cellwork.network/?local). The shared generation uses CW5. The private comparison baseline uses CW3. The [community service](docs/community.md) keeps the earlier CW4 trial available for replay.

## CW5 · shared experiment

Read [the live run manifest](https://cellwork-colony.vercel.app/api/runs) for the current network. A Bitcoin inscription stores the rule, weights and initial conditions. Computation runs off-chain. Only a run labelled `mainnet-beta` uses the Solana mainnet program for damage. Earlier experiments retain their original network labels. The [Windows release procedure](docs/owner-release.md) describes the bounded fee worker and its failure modes.

## CW3 · excitable tissue

A cell holds resource, excitation and refractory debt. A learned local function and explicit resource constraints produce travelling pulses, delayed extinction and repair. Nothing animates the colony separately from its state. Try [two controlled injuries](https://cellwork.network/generations/#assay) or inspect the [model card](docs/model.md). The [production audit](docs/production-audit.md) separates local evidence from public-chain requirements.

## GitHub Pages

[Open the browser edition](https://cellwork.network/). Local growth, erasure, replay links, five models, Methods and imported run verification work on this static host. The hosted build uses PUBLIC_API_ORIGIN for shared records and project identity. Without that setting Pages uses public/links.json and local runs only. The hosted service can activate [sponsored Solana generations](docs/sponsored-release.md) after a verified Bitcoin release. The standalone server remains available for self-hosting. Only publish confirmed project links. Run `node tools/pages.js` then `python tests/pages.py` to check the project subpath locally. Run `npm run build` again before serving the Node distribution.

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

### Cut replays

Open `/live` on the server or `/live/` on the custom domain. New cuts appear first within a generation. Twelve observations fit on a page. Pausing, scrubbing or paging freezes the sequence anchor. New arrivals stay behind a notice until the viewer returns to the latest page. The feed checks the journal every 3.5 seconds while visible. It does not infer public activity between requests.

Each window replays the 48 × 30 neighborhood of a cut, using the full model state for inference. Playback starts once as a window enters view and respects reduced motion. Short repairs play slowly. Longer sequences accelerate after the first few steps. The worker preserves every step up to recovery, interruption, extinction, the current journal step or a 1,024-step limit. At the limit unresolved cases are labelled open. Only the visible channels of each neighborhood are transferred for display. Full replay and Verify remain accessible. The wall does not assert an on-chain identity for guests.

Open Compare cuts in Replays to align two recordings by elapsed steps since impact, including across generations. For example, `/live/?compare=5.3,5.10&at=18` opens the two Generation 2 cuts at step +18. Keys use immutable journal IDs followed by event sequence numbers. Step -1 is before impact. Step 0 is immediately after the cut. Each curve ends at its last observation and the shorter clip holds its last frame. The time ratio is shown only for two measured recoveries. Copy link captures the current step. Export data returns JSON containing both event records, model hashes and counts of occupied erased sites from impact. The comparison is observational. A checkpoint digest checks consistency with the journal prefix, while independent verification still requires replay from the seed.

Both stores write compressed pre-cut state in the event transaction. `GET /api/wall/:generation?from=:sequence` returns at most 16 snapshots at or below the anchor. The viewer binds each snapshot to the model, earlier events, step and raw state before use. These are acceleration caches, not independent attestations. Verify runs from the original seed. To rebuild pre-wall checkpoints from a public full journal, run `node tools/wall-seeds.js path/to/run.json`; it checks the resulting head digest before writing. The bundled generation 2 cache contains the first 11 public cuts only and is matched to its original start time and model. Missing checkpoints can be reconstructed from the journal.

Run `npm test` for the PostgreSQL-compatible overlap and integrity checks. With Playwright installed, `python tests/wall.py` exercises 15 sandbox cuts on a disposable SQLite server, including pagination, reconnection, and four viewport sizes.

### Training records and CW5

Open `/training` to see the optimization history, replay the parent snapshot and compare withheld injuries. See [CW5 research notes](docs/cw5.md) for the experiment design and limits. CW5 is a new release, not an edit to historical CW3 weights. Generations 1 through 3 were community trials. [Generation 4](docs/generation-4.md) records its erasures on Solana mainnet and pins the CW5 Bitcoin inscription. The Devnet transaction in Verify refers only to CW3.

## Official token

[Open the read-only dashboard](https://cellwork.network/token/) or review [data sources and the proof matching rules](docs/token.md).

## Recovery map

Choose **Replays → Recovery map**, or use **Map** on a replay. The public example at [Generation 2, cut 003](https://cellwork.network/live/?map=5.3&at=204&pixel=25) tracks every previously occupied position in the cut. The shared URL records the raw run ID, cut number, elapsed step and zero-based row-major pixel offset. Arrow keys move the selected square. The exported JSON includes the model digest, source event, per-step totals, and each site's alternating occupancy transitions from impact.

The orange line counts distinct sites that have returned at least once. The white line counts sites alive simultaneously. A full frame can occur before or after the three-step 90% healing threshold, or never occur in the observed interval. The worker reconstructs actual model steps and checks the erased mask. For the map only it continues for up to 128 recorded steps after healing, stopping before the next cut. The original journal and recovery score stay unchanged. See tests/return-times.test.js for boundary cases.

## Second cut

Open [Second cut](https://cellwork.network/live/?second=5.3&delay=32&at=201) from Replays or the recovery map. The browser checks the model against the manifest and a decompressed pre-cut checkpoint against the journal prefix. For early cuts it can also start from the seed. A worker then runs two deterministic, full-lattice copies for 256 steps, excluding all later public events. The first cut is a recorded event. The second is a local hypothetical erase in the same square. No signed input or public chain transaction is created.

Select +2 through +128 or run all seven delays. The outcome uses the same mask of originally living positions for both trajectories. Count the first three consecutive steps at or above 90% after the last effective intervention. All times are relative to the first cut, even if the second lands after an earlier recovery. The mean is the sum of occupied original sites across steps 1 through 256 divided by 256 times the original mask size. A repeat can remove new growth in addition to original sites. Difference outlines apply only to originally occupied positions.

Copy view preserves the source, delay, highlighted positions and step. Export trial records the input and both occupancy curves. Check file accepts a single unmodified JSON export up to 512 KB, retrieves its public source, reruns the selected branch and compares the result locally. The SHA-256 digest covers the UTF-8 JSON serialization of the ordered trial fields before sha256 is appended. It is not a chain signature. To independently check public history use Verify source. See tests/second-cut.test.js for full step and checkpoint tests.


### Cut atlas and location trials

Open **Replays → Cut atlas** (/live/?atlas=pick). Select a numbered cut to see the colony immediately before impact. Orange sites were erased once and white sites more than once within the selected range of up to 64 cuts. The map counts occupied sites, not the area of the brush. Each pre-impact checkpoint is checked against the model, event prefix and state bytes before the map appears. The map is a point-in-time read. Refresh to include newer cuts. Export atlas saves site indices in row-major order plus event references.

Use **Match cell count** to move the brush to the farthest non-overlapping square that erases the same number of live sites. Equal distances break by row then column. **Pick a spot** also allows unequal counts. Each pair starts with the same complete saved state, runs the actual model without further public cuts and tracks each mask for 256 steps on a worker. A recovery is the third consecutive step with at least 90% of that mask occupied. An unresolved cut is censored at +256. The two locations can have different tissue geometry, neighborhood and internal activity. This is one paired comparison, not a general causal claim.

**Copy view** saves the source, coordinates and playhead in the URL. **Export trial** writes both occupancy traces and a content digest. Open the link again and use **Check trial file** to compare the export with a fresh computation. The digest is not a chain signature. Only the source cut has a public transaction. Trials are local, free, and do not modify public history. This view needs the hosted journal and wall checkpoint service or the read-only desktop snapshot.

### Ripple map

Open Replays → Ripple map. Each cut uses two branches of the same validated pre-cut state, with and without the original intervention. The trial excludes later journal events. Time +0 is immediately after intervention, and +256 is the last frame. A distinct cell on a plot means an unequal stored state at a grid coordinate outside the brush. It does not necessarily mean a lost cell. Alive vs empty tests occupancy alone. First difference retains earlier differences even when a site has reconverged. The inspection panel reports first divergence over the full 256-step window.

A shared URL can specify two sources and a playhead, for example /live/?ripple=5.1&with=5.11&at=256. The IDs are journal IDs. The page uses public generation numbers. Each panel has its own untouched control. Differences between panels can reflect many factors, including local state, model and step. The counters are not chain transactions.

Download data includes the source, checkpoint digest, all 257 measurement rows, the SHA-256 of the row-major site classifications in time order and a digest of the report body. Site codes are 0 (same empty), 1 (same living), 2 (same occupancy but channels differ), 3 (only the cut branch is alive), 4 (only the uncut branch is alive). Check file compares an exported JSON array with the currently computed reports, in panel order. Reload the shared link first for fresh independent recomputation. These digests are not signatures. Exported PNGs are illustrations, not verification records.
