# The shared colony

The off-chain experiment at https://cianmanrun.github.io/CellWork/ uses https://cellwork-colony.vercel.app/api/health and a dedicated Postgres database. The browser and server run the same checked-in engine. The [sponsored release procedure](sponsored-release.md) enables a separate Solana generation only after Bitcoin verification. No wallet, key or payment is involved in a community cut.

## What grows

The active CW3 model propagates energy and signals across a seeded field of local resistance. There is no target outline. All cells use the same trained network. See [the model card](model.md). Both the private trial and the community run open on this rule.

## Archived shape experiment

CW4 inherits CW3’s local pulse network and adds two one-byte displacement fields. The seed begins at (128, 128) in those fields. A new cell copies displacement from a living neighbor and adds the one-step direction. Erasure clears all five channels. Empty patches cannot recover without surviving neighbors.

Training fits a two-output piecewise linear network to 441 vertical sections through a heart. A fixed bank of 15 ReLU features takes absolute horizontal displacement. Least squares fits two Q10 heads for the upper and lower margins. The signed gap between these outputs and vertical displacement adds a transmission cost outside the learned boundary. Only fitted coefficients ship in the model. There is no image mask in the renderer. The network is a hybrid of learned weights and explicit cell rules, not a replication of the full Distill architecture.

The inherited energy and firing network consumes neighbor state and a reproducible resistance field. CW4 changes cost scaling and uses a 241 energy threshold. A wound can reach 90% coverage for three steps while every high-energy source is gone. Only zero live cells seals a run. The paired 8 × 8 and 16 × 16 center injuries are demonstrations selected during development, not independent generalization evidence.

## Deployment

1. Use Node 24 and run `npm ci`, `npm run check`, `npm test` and `node tools/stage.js`. The last command creates a small deployment in dist/vercel with the service, lockfile, engine and both model files. Never deploy the workspace root or include a local environment file.
2. Link the staged directory to the intended Vercel project. Attach a dedicated Postgres instance with an encrypted pooled POSTGRES_URL in production. The database role needs permission to create the private cellwork schema. Never enable browser access to this schema. The schema initializes transactionally at the first request. CLIENT_ORIGIN defaults to the Pages origin, without a trailing slash or path.
3. Deploy the staged directory with `vercel deploy --prod`. Check /api/health, /api/runs and /api/runs/1?resume=1. Set the GitHub Actions variable PUBLIC_API_ORIGIN to the HTTPS service origin. Publish Pages from main. Backend deployment is a separate operation. A change to model or engine requires an explicit archive migration and compatibility review.
4. Run `python tests/hosted.py` with Playwright and Chrome to read the public run. The optional --cut flag changes the shared trial once. It only operates against the community badge and does not sign transactions. Test intentional extinction in an isolated deployment or the local trial. Never edit old events to reset a run.

## Clock, integrity and limits

The current clock advances one step every 65 ms. A versioned clock records how many steps used the earlier 500 ms interval, so historical cuts retain their original timing. New generations start at the current rate. The browser buffers computed intermediate states between checked responses. It gives the first nine steps after a new cut extra viewing time without changing the shared clock. With no readers there is no resident process. The next request computes missed steps in batches of up to 2,800 and checkpoints progress. A client in catch-up mode cannot submit cuts. The first 48 steps allow growth. The database serializes cuts, validates the next sequence, rejects stale requests and de-duplicates UUIDs. Network identifiers are keyed hashes used to throttle writes. A five-second window per identifier and 900 ms global gap apply. Expired entries are purged on later successful writes. Origin checks do not authenticate a person.

The latest wound view uses the pre-cut bytes and applies the recorded erasure. A live checkpoint is a fast path. Verify independently replays from the original seed and checks the digest against the supplied record. A database operator could change the history and publish a new digest. Off-chain hashes prove consistency, not independent provenance. Independent replay cost grows with the age of a run.

The database pins every generation to its original model by digest. The transition from CW4 to CW3 checkpoints the old trial and marks it closed if it is still alive. The new trial starts from one cell in the same transaction. Only a zero population counts as extinction. A request for the generation list at least one minute after death starts a new trial with the same weights and a new ID. The archive retains the previous generation. Use `node tools/train-pulse.js run.json cw5` in a research checkout to train a candidate on surviving wound boundaries from a verified CW3 or CW4 record. The script needs surviving examples. Training, held-out evaluation and promotion are distinct from starting another run.

The hosted trial uses free-tier infrastructure, a single database writer per generation, polling and a 3,500-event safety ceiling per run. At that limit writes stop while reads continue. Monitor function latency, data transfer, database storage, rate limits and the synchronized flag. A long idle period can require repeated catch-up requests. Provision independent backups, restore drills, abuse controls and capacity tests before promising sustained public throughput. No mainnet fee has been authorized.
