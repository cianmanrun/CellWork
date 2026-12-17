# Model card

## CW3 · excitable-v1

The original models converge because every cell retains its strongest signal forever. CW3 couples a finite resource to excitation and refractory debt. At each synchronous step a dense network reads living neighbors, a quantized static resistance, excited neighbors and recovery debt. A 4–12–2 ReLU perceptron returns transport cost and firing drive. The runtime precomputes the quantized outputs on the finite input domain. No weights change during a generation.

Resource above or equal to 233 is retained. Other tissue spends one unit per tick plus three when strongly excited. Neighbor transmission also pays a diagonal penalty and a learned cost. Excitation decays by 23 and discharge creates debt that decays according to local resistance. The active core can fire again after recovering. These thresholds, decay, seed potential, neighborhood operation and resource accounting are hand-written. The two neural outputs are learned from a handcrafted teacher. This is a hybrid NCA with no biological calibration or claim of open-ended evolution.

Training uses a seeded shuffle, 115 epochs and 3,600 generated examples plus 704 wound-edge rows from CW2. All affine layers are trainable, then quantized at scale 1,024. Run `npm run train` to reproduce. Run `node tools/dynamics.js` for sustained activity and `npm test` for deterministic injury experiments. CW3 was trained on controlled CW2 injuries, never on supposed public users.

For a new generation, download the archived journal, verify it against its original release, then work in a clean research checkout. Run `node tools/verify.js parent.json` and, for a chain generation, `node tools/chain-check.js parent.json` with an independent archive RPC. Run `node tools/train-pulse.js parent.json cw4`. The command replays the last twelve event boundaries, samples surviving tissue beside erased positions and writes a new model with parent hash, input hashes, event geometry, loss and journal digest in the manifest. This is data inheritance with freshly trained weights. It refuses overwritten IDs or absent usable samples. It cannot learn from a generation killed at the seed with no surviving injury. Retain that record and report the absence of samples. Evaluate held-out patterns before registering any successor. No publication, fees or new generation are triggered by training.

Background reading includes [Growing Neural Cellular Automata](https://distill.pub/2020/growing-ca/) and [self-organising textures](https://arxiv.org/abs/2105.07299). The implementation and training objectives here are independent.

## Legacy rules

CW1 and CW2 are original small neural cellular automata for the supplied CellWork project. No downloaded weights or biological data are used. The source and model artifacts are part of the same delivery. The repository owner controls redistribution rights. No separate license or endorsement is asserted for the brand.

Training is supervised regression on a cell-local transport rule. An LCG seeded with 139 supplies 4,000 tuples. Five fixed basis features are initialized from resistance breakpoints, with direction and neighbor density terms. The scalar readout and bias are trained over 240 normalized gradient steps. The model is deliberately interpretable. Only the output layer learns. This differs from end-to-end training of a multichannel image generator.

CW2 additionally trains on living states from CW1 after two controlled wounds. The training code mines empty positions beside living cells, repeats examples 12 times and reduces target propagation cost by two units. The file public/models.json contains both input sequences, the separate held-out pattern and the hashes of the sampled states. These cuts are research inputs, never public history. A higher population is not evidence of general robustness. Measure even failed repairs, and test multiple withheld patterns before making comparative claims.

To repeat training with an additional damaged CW1 state, use a separate clean checkout and an exported record. Choose a step with survivors just after damage.

```sh
node tools/verify.js run.json 55
node tools/train.js data/sample.json
```

The sample output is private by default and stays under ignored data/. Validate that the sample does not overlap the intended holdout. The research command regenerates CW2 in that checkout. Give future published models new identifiers and retain all referenced weights, rules and digests. Never change an existing model under an archived generation. The two stock experiments reproduce without optional inputs.
