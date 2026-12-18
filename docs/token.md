# Official token dashboard

Open `/token/` on Pages or `/token` on the local Node server. The page is read-only and requires no wallet. Local development reads the public market service through the same-origin Node route. This requires internet access. Only the four read-only token views are forwarded. The hosted dashboard pins the original mint in `public/token-proof.js`. Changing the navigation CA alone does not move a historical ledger to another asset.

## Sources and rounding

The bootstrap file contains the deployment account's first four matched purchases and burns. The launch signature, token account, mint and signer are public. Check the Token-2022 MintTo and the removed mint authority on Solscan. Raw amounts use six decimals and quote amounts use lamports. The market cap estimate is USD price multiplied by current mint supply, not the provider's fully diluted value. Prices are indicative. Candles and 24-hour activity refer to the selected SOL market. A pool migration can change the history available in the chart. OHLCV comes from GeckoTerminal, quotes from DEX Screener. Only returned bars are aggregated, to at most 180 intervals on screen.

## Refresh and verification

The browser requests quotes every 15 seconds, receipts every 25 seconds, minute bars every 55 seconds and hourly data every 150 seconds while visible. Provider lag, CDN caching, RPC finality and retries can add delay. There is no scheduled trading or background indexing without requests. A missing feed keeps the last known record labelled as such. The bootstrap is a historical lower bound.

The dedicated GET endpoint `/api/token?view=ledger` reads the launch signer's token account history forward from the bootstrap. It reads finalized transactions only, considers inner instructions, and pairs a supported pool payment and exact token credit from zero with the next successful account operation only when it burns that exact balance back to zero in a later slot. Route fees, rent, network fees, unrelated wallets, external transfers and unmatched burns are excluded from paired spending. This cannot establish a source of funds. Inspect both signatures before drawing conclusions. Mint-wide supply reduction includes burns outside this account.

The existing service account can create the separate `cellwork.token_proofs` cache table. Writes are version-checked. A failed parse or an RPC gap never advances over a missing receipt. At most six new signatures are processed per request. At 1,000 unseen transactions the index flags incomplete coverage. Backfill by paging getSignaturesForAddress to the previous tip and replaying oldest first with append before installing a new verified snapshot. Do not manually adjust totals. Redeploy with the normal staged backend procedure followed by Pages. Tests run with npm test.
