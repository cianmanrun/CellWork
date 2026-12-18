// The initial supply is the MintTo in the deployment transaction, in base units.
export const mint = "GQzreUZhrRx49zHoKVir8A5ABdLKFZSumkddEdjupump";
export const deployer = "Cj2xZPNrcULHUMmBWjrRvBi3NXCcs8obUE2Sk9TQSnaL";
export const account = "FGaMvqFSjdwn8VWd6LzVvqdF9sCd8Z8ZRp3V3138raWB";
export const launch =
  "64jtKCssafX2bM7eCj7ZeuRwujvs7inH23y2M5Ys6Toy4N4dxBfsne51SH9ZP7uxrRaJSkmKRyzopkdLZzCdbVsM";
export const original = 1000000000000000n;
export const curve = "4fWkpMDRx7jYagyMEKpyBMQFxhdsjTpYUQMx79pazRty";
export const sol = "So11111111111111111111111111111111111111112";
export const tokenProgram = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb";
export const pump = "6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P";
export const swap = "pAMMBay6oceH9fJKBRHGP5D4bD4sWpmSwMn52FMfXEA";
export const signature = (s) =>
  typeof s === "string" && /^[1-9A-HJ-NP-Za-km-z]{80,90}$/.test(s);
export function parseRecord(tx, sig) {
  if (
    !tx?.meta ||
    tx.transaction?.signatures?.[0] !== sig ||
    !signature(sig) ||
    !Number.isSafeInteger(tx.slot)
  )
    throw Error("Unconfirmed receipt");
  const { meta, slot, blockTime: time } = tx,
    msg = tx.transaction.message,
    keys = msg.accountKeys;
  if (
    meta.err ||
    sig === launch ||
    !keys.some((k) => k.signer && k.pubkey === deployer)
  )
    return null;
  const at = keys.findIndex((k) => k.pubkey === account);
  if (at < 0) return null;
  const bal = (list) => {
    const b = list.find((x) => x.accountIndex === at);
    if (!b) return 0n;
    if (
      b.owner !== deployer ||
      b.mint !== mint ||
      b.uiTokenAmount.decimals !== 6
    )
      return null;
    return BigInt(b.uiTokenAmount.amount);
  };
  const prev = bal(meta.preTokenBalances),
    next = bal(meta.postTokenBalances);
  if (prev === null || next === null) return null;
  const ins = msg.instructions.concat(
    (meta.innerInstructions || []).flatMap((x) => x.instructions),
  );
  const via = ins.some((i) => i.programId === pump || i.programId === swap);
  let burned = 0n,
    tokens = 0n,
    paid = 0n;
  const tokenOwners = new Map(
    [...meta.preTokenBalances, ...meta.postTokenBalances].map((b) => [
      keys[b.accountIndex].pubkey,
      b,
    ]),
  );
  for (const i of ins) {
    const p = i.parsed?.info;
    if (!p) continue;
    const type = i.parsed.type;
    if (
      i.programId === tokenProgram &&
      (type === "burn" || type === "burnChecked") &&
      p.mint === mint &&
      p.account === account &&
      p.authority === deployer
    )
      burned += BigInt(p.amount ?? p.tokenAmount.amount);
    if (
      i.programId === tokenProgram &&
      type === "transferChecked" &&
      p.destination === account &&
      p.mint === mint &&
      (p.authority === curve ||
        (ins.some((v) => v.programId === swap) &&
          tokenOwners.get(p.source)?.owner === p.authority))
    )
      tokens += BigInt(p.tokenAmount.amount);
    if (
      type === "transfer" &&
      i.programId === "11111111111111111111111111111111" &&
      p.source === deployer &&
      p.destination === curve
    )
      paid += BigInt(p.lamports);
    // PumpSwap quotes in WSOL. Count payment to the pool vault only.
    if (
      type === "transferChecked" &&
      p.mint === sol &&
      p.authority === deployer &&
      ins.some((v) => v.programId === swap) &&
      tokenOwners.get(p.destination)?.mint === sol &&
      ins.some(
        (v) =>
          v.programId === tokenProgram &&
          v.parsed?.info?.destination === account &&
          v.parsed.info.authority === tokenOwners.get(p.destination).owner,
      )
    )
      paid += BigInt(p.tokenAmount.amount);
  }
  if (burned > 0n && prev - next === burned)
    return {
      kind: "burn",
      sig,
      slot,
      time,
      amount: String(burned),
      empty: next === 0n,
    };
  if (via && tokens > 0n && tokens === next - prev && paid > 0n)
    return {
      kind: "buy",
      sig,
      slot,
      time,
      amount: String(tokens),
      paid: String(paid),
      empty: prev === 0n,
    };
  return null;
}
// A round requires adjacent successful account actions and a full round trip to zero.
export function append(state, row, tx) {
  if (state.tip === row.signature) return;
  if (!row.err) {
    const receipt = parseRecord(tx, row.signature);
    if (tx.slot !== row.slot || tx.meta.err) throw Error("Receipt mismatch");
    if (
      receipt?.kind === "burn" &&
      !state.records.some((x) => x.sig === receipt.sig)
    ) {
      const prev = state.pending;
      const buy =
        prev?.empty &&
        receipt.empty &&
        prev.slot < receipt.slot &&
        prev.amount === receipt.amount
          ? prev
          : null;
      state.records.unshift({ ...receipt, buy });
    }
    state.pending = receipt?.kind === "buy" ? receipt : null;
  }
  state.tip = row.signature;
}
export function totals(records) {
  let spent = 0n,
    matched = 0n,
    burns = 0n,
    rounds = 0;
  const seen = new Set();
  for (const r of records) {
    if (!signature(r.sig) || seen.has(r.sig)) throw Error("Invalid record");
    seen.add(r.sig);
    burns += BigInt(r.amount);
    if (r.buy) {
      if (
        !signature(r.buy.sig) ||
        seen.has(r.buy.sig) ||
        r.buy.amount !== r.amount ||
        r.buy.slot >= r.slot
      )
        throw Error("Invalid pair");
      seen.add(r.buy.sig);
      spent += BigInt(r.buy.paid);
      matched += BigInt(r.amount);
      rounds++;
    }
  }
  return { spent, matched, burns, rounds };
}
export const poolAddress = (s) =>
  typeof s === "string" && /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(s);
export function selectPool(raw) {
  const candidates = raw.filter(
    (p) =>
      p.chainId === "solana" &&
      p.baseToken?.address === mint &&
      p.quoteToken?.address === sol &&
      poolAddress(p.pairAddress) &&
      Number(p.priceUsd) > 0 &&
      ((p.dexId === "pumpfun" && p.pairAddress === curve) ||
        p.dexId === "pumpswap"),
  );
  const p = candidates.sort(
    (a, b) =>
      (b.liquidity?.usd || 0) - (a.liquidity?.usd || 0) ||
      (b.volume?.h1 || 0) - (a.volume?.h1 || 0),
  )[0];
  if (!p) throw Error("Pair missing");
  return {
    pool: p.pairAddress,
    venue: p.dexId === "pumpfun" ? "Pump.fun" : "PumpSwap",
    price: Number(p.priceUsd),
    inSol: Number(p.priceNative),
    volume: p.volume?.h24,
    change: p.priceChange?.h24,
    buys: p.txns?.h24?.buys,
    sells: p.txns?.h24?.sells,
    cap: p.marketCap,
    liquidity: p.liquidity?.usd,
  };
}
export function candles(data) {
  if (data.meta?.base?.address !== mint || data.meta.quote?.address !== sol)
    throw Error("Incorrect market");
  const map = new Map();
  for (const row of data.data.attributes.ohlcv_list) {
    const [t, o, h, l, c, v] = row;
    if (
      !Number.isSafeInteger(t) ||
      t <= 0 ||
      ![o, h, l, c, v].every(Number.isFinite) ||
      l <= 0 ||
      v < 0 ||
      l > Math.min(o, c) ||
      h < Math.max(o, c)
    )
      continue;
    map.set(t, row.slice(0, 6));
  }
  if (!map.size) throw Error("No candles");
  return [...map.values()].sort((a, b) => a[0] - b[0]);
}
export function aggregate(rows, seconds) {
  const out = [];
  for (const [t, o, h, l, c, v] of rows) {
    const time = t - (t % seconds),
      last = out.at(-1);
    if (!last || time !== last[0]) out.push([time, o, h, l, c, v]);
    else {
      last[2] = Math.max(last[2], h);
      last[3] = Math.min(last[3], l);
      last[4] = c;
      last[5] += v;
    }
  }
  return out;
}
