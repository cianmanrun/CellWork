# Model card

CW1 and CW2 are original small neural cellular automata for the supplied CellWork project. No downloaded weights or biological data are used. The source and model artifacts are part of the same delivery. The repository owner controls redistribution rights. No separate license or endorsement is asserted for the brand.

Training is supervised regression on a cell-local transport rule. An LCG seeded with 139 supplies 4,000 tuples. Five fixed basis features are initialized from resistance breakpoints, with direction and neighbor density terms. The scalar readout and bias are trained over 240 normalized gradient steps. The model is deliberately interpretable. Only the output layer learns. This differs from end-to-end training of a multichannel image generator.

CW2 additionally trains on living states from CW1 after two controlled wounds. The training code mines empty positions beside living cells, repeats examples 12 times and reduces target propagation cost by two units. The file public/models.json contains both input sequences, the separate held-out pattern and the hashes of the sampled states. These cuts are research inputs, never public history. A higher population is not evidence of general robustness. Measure even failed repairs, and test multiple withheld patterns before making comparative claims.

To repeat training with an additional damaged CW1 state, use a separate clean checkout and an exported record. Choose a step with survivors just after damage.

```sh
node tools/verify.js run.json 55
node tools/train.js data/sample.json
```

The sample output is private by default and stays under ignored data/. Validate that the sample does not overlap the intended holdout. The research command regenerates CW2 in that checkout. Give future published models new identifiers and retain all referenced weights, rules and digests. Never change an existing model under an archived generation. The two stock experiments reproduce without optional inputs.
