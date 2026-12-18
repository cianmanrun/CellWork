import { test } from "node:test";
import assert from "node:assert/strict";
import {
  totals,
  mint,
  account,
  deployer,
  tokenProgram,
  curve,
  sol,
  append,
  selectPool,
  aggregate,
  candles,
} from "../public/token-proof.js";
import seed from "../public/token-records.json" with { type: "json" };
test("launch account proofs retain precision and cannot double count", () => {
  const t = totals(seed.records);
  assert.equal(t.spent, 3000000000n);
  assert.equal(t.burns, 22685000328804n);
  assert.equal(t.rounds, 4);
  assert.equal(t.matched, t.burns);
  assert.throws(() => totals([...seed.records, seed.records[0]]));
});
test("a documented burn requires the right signer, mint and token program", () => {
  const r = seed.records[0],
    sig = r.sig;
  const b = {
    accountIndex: 1,
    owner: deployer,
    mint,
    uiTokenAmount: { amount: r.amount, decimals: 6 },
  };
  const burn = {
    programId: tokenProgram,
    parsed: {
      type: "burn",
      info: { mint, authority: deployer, account, amount: r.amount },
    },
  };
  const tx = {
    slot: r.slot,
    blockTime: r.time,
    transaction: {
      signatures: [sig],
      message: {
        accountKeys: [{ pubkey: deployer, signer: true }, { pubkey: account }],
        instructions: [],
      },
    },
    meta: {
      err: null,
      preTokenBalances: [b],
      postTokenBalances: [],
      innerInstructions: [{ instructions: [burn] }],
    },
  };
  function run(pending = r.buy) {
    const s = { records: [], pending };
    for (let i = 0; i < 2; i++) append(s, { signature: sig, slot: r.slot }, tx);
    return s.records;
  }
  assert.deepEqual(run(), [r]);
  assert.equal(run({ ...r.buy, amount: "1" })[0].buy, null);
  assert.equal(run({ ...r.buy, slot: r.slot })[0].buy, null);
  burn.parsed.info.mint = sol;
  assert.equal(run().length, 0);
  burn.parsed.info.mint = mint;
  burn.programId = curve;
  assert.equal(run().length, 0);
  burn.programId = tokenProgram;
  tx.transaction.message.accountKeys[0].signer = false;
  assert.equal(run().length, 0);
});
test("market rejects unrelated pairs and aggregates UTC OHLCV without filling gaps", () => {
  const p = {
    chainId: "solana",
    baseToken: { address: mint },
    quoteToken: { address: sol },
    priceUsd: "0.00001",
    dexId: "pumpfun",
    pairAddress: curve,
  };
  assert.equal(selectPool([p]).pool, curve);
  assert.throws(() => selectPool([{ ...p, baseToken: { address: sol } }]));
  const doc = {
    meta: { base: p.baseToken, quote: p.quoteToken },
    data: {
      attributes: {
        ohlcv_list: [
          [900, 8, 11, 8, 9, 2],
          [360, 3, 8, 2, 8, 10],
          [300, 1, 5, 1, 3, 4],
          [420, 1, 2, 3, 1, 2],
        ],
      },
    },
  };
  assert.deepEqual(aggregate(candles(doc), 300), [
    [300, 1, 8, 1, 8, 14],
    [900, 8, 11, 8, 9, 2],
  ]);
  doc.meta.base.address = sol;
  assert.throws(() => candles(doc));
});
