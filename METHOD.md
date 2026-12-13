# Nash: method

The approach is the one a lender's credit file takes toward a borrower's balance sheet: do not trust the
summary figure; rebuild it from the underlying entries, and reconcile.

## 1. Build the token list from the issuer, not by search

- Start from the issuer's published contract list (docs, GitHub deployment files, official registry APIs).
- Where none exists, derive addresses on-chain: deployer `CREATE` nonce scans, factory deployment events, bridge
  configuration (`peers`, `bridgeAddresses`), or the same-nonce deployment addresses that issuers reuse across chains.
- Confirm every address on-chain (`symbol()`, `decimals()`, the price-feed `description()`). Discard look-alikes: name
  search returns spoof tokens with fake liquidity.

## 2. Supply parity (per token, per chain)

```
mints  = Σ Transfer(from = 0x0).value
burns  = Σ Transfer(to   = 0x0).value
check:  mints − burns  ==  totalSupply()   (both read at the same block B)
```

- Pin block `B` and use it for both sides.
- Scan from the deployment block (`scripts/find-deploy.mjs`), not from an arbitrary start.
- Sources, in order of preference: a full RPC node (`eth_getLogs`), then an explorer API (Etherscan V2, Blockscout,
  Routescan), then a transfer-index API (e.g. `alchemy_getAssetTransfers`) on chains whose RPCs cap log ranges.
- **A difference is never reported from one source.** Re-pull the window from a second source first. In this review,
  the one difference found came from an explorer index missing two logs; the RPC pull reconciled exactly.
- Non-EVM (Solana): sum supply across mints. For Token-2022, read the `scaledUiAmount` multiplier, and use the new
  multiplier only once its effective timestamp has passed.

## 3. Bridge parity (per route)

- For each bridge or messaging layer (CCTP, LayerZero OFT, Axelar, Wormhole, issuer-specific bridges), list every
  send on the source and every receive on the destination.
- Match on amount (and nonce or GUID where exposed). Report:
  - orphan sends (left, never arrived)
  - orphan receives (arrived, no matching send = a mint without a burn)
  - the net flow per route, compared with destination supply
- Hub-and-spoke tokens: per spoke, `bridged in − bridged out + local issuance` must equal the spoke's supply.

## 4. Price parity

- **Funds:** read each chain's NAV feed per update (`latestRoundData`, the issuer's own price getter). Compare:
  - the value across chains on the same NAV date (should be identical)
  - the update lag (feed timestamp − NAV date): median, p90, maximum
  - the last time the value actually changed (a feed re-posting the same value looks fresh but is not)
  - consistency with the issuer's published NAV and with mint/redeem prices actually paid
- **Tokenized stocks:** the reference is the exchange close for the same session × the on-chain corporate-action
  multiplier. Compare with the issuer's oracle and with the deepest DEX pair. Ignore pools under ~$10k liquidity;
  dead pools produce meaningless deviations.

## 5. Backing (wrappers and fund-of-fund products)

```
backing = (escrow holdings × underlying price + idle cash) / (wrapper shares × wrapper price)
```

- Read the escrow balances on-chain at block `B`. Use the same price sources as section 4.
- Report the ratio; anything below 100% needs an explanation (fees accrued, pending redemptions).

## 6. What counts as a finding

| Result | Meaning |
|---|---|
| `MATCH` | Exact to the last unit. Reported as clean. |
| `DIFF`, explained | Traced to a specific transaction (a failed message, manual re-issuance, a missing index). Reported with the explanation. |
| `DIFF`, unexplained | Raised privately with the issuer before any publication. |
| Off-chain | The value or backing cannot be seen on-chain (warehouse loans, admin-declared valuations, off-chain wires). Stated as "not verifiable on-chain". Never assumed good or bad. |

## 7. Disclosure

- Clean results are published.
- Issues are raised privately with the issuer or lender concerned first.
- No holder, borrower or investor wallet is published, and no single-client position is described.

## Data sources used in the review

| Need | Sources |
|---|---|
| Logs and state | own and public RPC nodes; Etherscan V2 (Ethereum, Arbitrum); Blockscout; Routescan (Avalanche); Alchemy transfer API (BNB, Base, Robinhood Chain) |
| Solana | Helius DAS (`getAssetsByAuthority`), Token-2022 extension data |
| Stock references | exchange daily close (Yahoo chart API); issuer registries (e.g. Robinhood `rhj/assets`, `price-deviations`); Chainlink feed directory |
| DEX prices | DexScreener `tokens/v1` |
