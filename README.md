# Nash

**Independent on-chain parity checks for tokenized funds.**
Does the token supply on every chain add up? Does the price agree across chains and with the real-world reference?
Where a wrapper exists, is it backed?

This repository publishes the **method** and the **clean results** of a review carried out between the 7th-12th December 2026
across 12 issuers, 10+ chains and 100+ token/chain pairs. Every check uses public chain data only, so anyone can re-run it.

> Independent work. Not affiliated with, paid by or reviewed by any issuer named here. This is **NOT** an investment advice.
> Figures are point-in-time (block-pinned, 7-12 Dec 2026) and will drift as funds mint, burn and re-price.

---

## The three checks

| Check | Question | How |
|---|---|---|
| **1. Supply parity** | Does every unit in circulation have a recorded issuance? | Sum all `Transfer` events from `0x0` (mints) and to `0x0` (burns), then compare `mints − burns` with `totalSupply()` read **at the same block**. |
| **2. Bridge parity** | Does every cross-chain send arrive exactly once? | Match each burn or lock on the source chain with its mint or release on the destination (amount, and order where available). Look for orphans in both directions. |
| **3. Price parity** | Is the price the same everywhere, and is it fresh? | Read each chain's price feed or pool price per update; compare values across chains, measure update lag, and (for tokenized stocks) compare with the exchange close × the on-chain corporate-action multiplier. |

For wrapped products we add a fourth: **backing** (the wrapper's escrow holdings × the underlying price, divided by
wrapper shares × the wrapper price).

Full method, data sources and pitfalls: [METHOD.md](METHOD.md).

---

## Clean results (7-12 Dec 2026)

| Issuer / product | Chains | Result |
|---|---|---|
| **Centrifuge: JTRSY** | Ethereum, Arbitrum, Base, Plume, Arc | Every mint and burn classified. Price identical across all 5 chains on every update and median lag is ~25h vs NAV date. |
| **Centrifuge: JAAA** | Ethereum, Arbitrum, Avalanche (+ Base, BNB current state) | Supply exact on Ethereum (1,106 transfers), Arbitrum & Avalanche. Price identical on 4 chains for all 215 NAV dates. |
| **Centrifuge: other funds** | Ethereum, Arbitrum, Base, Plume & Avalanche | **19/19** token/chain pairs exact (deJAAA, deJTRSY, ACRDX, HYB, USHP, JQQQ, zSMB and others). |
| **Centrifuge: "de" wrappers** | Ethereum | deJAAA **100.36%** backed, deJTRSY **100.65%** backed by pool escrow. |
| **Circle: USYC** | Ethereum, BNB | Ethereum 9,647 mints / 5,553 burns = supply, exact. BNB exact. All CCTP legs match both sides. Teller subscribe prices within 0-3.9 bp of the oracle; redeems exactly at the oracle. |
| **Ondo: USDY, OUSG** | Ethereum, Arbitrum, Mantle, BNB & Plume | USDY exact on all 5 EVM chains; OUSG exact. rUSDY and mUSD wrappers exactly backed. |
| **Securitize: BUIDL, ACRED, VBILL** | 7 chains | **17/17** pairs exact. All bridge sends received and no orphans. |
| **Midas: mTBILL, mBASIS and family** | Ethereum, Base, Etherlink, Plume, Monad, Plasma & others | All chains reconcile per transaction. mTBILL price identical on Ethereum, Base & Etherlink. |
| **Franklin Templeton: BENJI** | 7 EVM chains (+ Stellar cross-transfers) | **7/7** exact; cross-chain transfers match. |
| **Superstate: USTB, USCC** | Ethereum & Plume | Exact; all **68** bridge legs match. Feeds match Superstate's own NAV series. |
| **WisdomTree: WTGXX and Prime funds** | multiple | **25/25** fund token/chain pairs exact. |
| **OpenEden: TBILL** | 3 chains | **3/3** exact; one price-feed value on all chains. |
| **Spiko: EUTBL, USTBL** | multiple | **37/37** pairs exact; live feeds agree across chains. |
| **Robinhood stock tokens** | Robinhood Chain | Mint/burn = supply, exact, for the largest tokens. All 38 Chainlink equity feeds within 0.3% / +2.4% of the 11 Dec close × multiplier (an 8:1 split folded in correctly). Liquid DEX pools within 1%. |
| **xStocks, Ondo Global Markets (prices)** | Solana, Ethereum, BNB, others | Liquid pools (liquidity > $10k) track the exchange close within ~1% once the corporate-action multiplier is applied. |

**Totals:** 100+ token/chain pairs reconciled exactly; zero unexplained supply differences in the products above.

---

## Lessons that change results

1. **Explorer indexes miss logs.** One Arbitrum pair first showed a difference of 3,411.98 units. The explorer API was
   missing two mint logs from one transaction; pulling the same range straight from an RPC node reconciled it exactly.
   Always cross-check explorer data against an RPC pull before calling a difference.
2. **Read both sides at the same block.** Reading `totalSupply()` at "latest" while the log scan stops a few blocks
   earlier produces false differences on active tokens.
3. **`totalSupply` is not always "outstanding".** Some issuers pre-mint inventory to their own wallets. Circulating
   supply = total supply − issuer-held balances. Identify issuer wallets from deployment and mint history, not from
   labels.
4. **Multipliers matter for stocks.** Tokenized equities may carry a dividend/split multiplier on-chain (e.g. Solana
   Token-2022 `scaledUiAmount`). Comparing raw price with the exchange close without it shows false premiums of 5-10%.
5. **Same price ≠ fresh price.** A feed can re-post the same value daily and look fresh. Check when the
   underlying value last changed, not just when the feed was last updated.
6. **Spoof tokens exist.** Third-party tokens copy issuer names and show fake DEX liquidity. Build token lists from the issuer's factory or official registry, never by name search.

---

## Re-run it

Requirements: Node.js 18+. No API keys, no dependencies.

```bash
# Supply parity for one token on one chain (example: Centrifuge JAAA on Ethereum)
node scripts/reconcile.mjs \
  --rpc https://rpc.mevblocker.io \
  --token 0x5a0f93d040de44e78f251b03c43be9cf317dcf64 \
  --from 22297839 --chunk 10000
```

Output: mints, burns, `mints − burns`, `totalSupply()` at the same block, and `MATCH` / `DIFF`.
Example run on 15 Dec 2026 (block 26,636,181): 208 mints − 108 burns = 307,724,520.569456 = `totalSupply()` → **MATCH**.
On a free public RPC this takes ~5-10 minutes (10,000-block windows); with your own keyed RPC and a larger `--chunk`, seconds.
Options: `--concurrency` (parallel windows, default 4) and `--timeout` (ms per request, default 10000).

- `--from` must be at or before the token's deployment block. `scripts/find-deploy.mjs` finds it (it needs an RPC
  that serves historical state).
- Public RPCs differ widely in `eth_getLogs` range limits (from 10 blocks to 500,000+). Pick one that allows wide
  ranges, or lower `--chunk`. The script also splits any window the RPC refuses.

---

## What is *not* in this repository

The review also found items that are for the issuers and lenders concerned, not for public posting, and they have
been or will be raised with them privately. This repository contains only results that reconcile, plus the method.
It names no holder, borrower or investor wallet.

## License

MIT. Data and results: CC BY 4.0. Attribution: Ram Manohar Suresh Chandra, Founder NTH MOMENT - DUNS Registered ([github.com/NthMOMENT](https://github.com/NthMOMENT)).
