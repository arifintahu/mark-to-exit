# Demo outline (3 minutes)

Record at https://mark-to-exit.arifintahu.com in a desktop browser at 1440 px wide, with no wallet extension needed. Times are cumulative.

## 0:00–0:25 · The problem

- On screen: the home page hero, "Mark value is not exit value."
- Say: Wallet trackers value a treasury at market price. If a DAO or trader actually sells, the price moves, and a thin token can take years to exit. Nobody sees that number before they need it.

## 0:25–1:35 · Live walkthrough on a real treasury

- Click **Try: Marinade DAO treasury**, then **Estimate exit**. While it loads (about 2–8 s), say: "This is the treasury address Marinade publishes."
- **The exit gap:** marked at $3.66M. The measurable exit is about $3,080. $3.66M (99.9%) is **unmeasurable**. Point at the hatched bar.
- **Holdings, MNDE row:** the depth gauge shows the position at about 478× its measured 2% depth, far past the 2× line. At 10% of daily volume the exit takes about 8,400 days, so it **exceeds the 3-day limit**.
- **mSOL row:** 0.05× depth, haircut 0.10–0.20%, exits in under a day, within the limit.
- **Limit issues:** 1 of 3. **Not analysed:** dust and unpriced tokens are listed, not hidden.
- **Share link:** copy it, open it in a new tab, and show that the same report loads.
- Optional, 10 s: toggle *It is a Squads multisig* on any multisig address and show the derived vault address.

## 1:35–2:10 · Are the numbers right? Validation

- Open the README's *Validation* section, or the home page's *Calibrated on real swap quotes* panel.
- Say: Before building, I tested the model on 18 Solana tokens against live Jupiter quotes at 0.1× to 3× of measured depth.
  - AMM-only tokens slipped about 2× the base estimate, so the worst case is 2× base. It held for 93% of quotes, and when it missed, it missed by at most 0.19pp.
  - Past 2× depth, slippage ranged from 0.2% to 33%, so the app gives no number there instead of guessing.

## 2:10–2:40 · CoinGecko and Solana pieces

- CoinGecko onchain wallet balances give holdings and price. `tokens/multi` gives 24h Solana DEX volume. Coin tickers with `depth=true` give the cost to move the price 2% on each Solana DEX market.
- Solana: wallet and Squads v4 vault addresses, read-only Wallet Standard connect, Solana DEX liquidity only, and Jupiter quotes for validation. Nothing is ever signed.
- "Data by Coingecko API" sits next to every figure.

## 2:40–3:00 · What is next

- Alerts when a treasury position crosses its day limit.
- Depth history, to show how exit value changes over time.
- Squads integration: a report link inside a treasury proposal.
- Close on the live URL and the repo.
