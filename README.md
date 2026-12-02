# Mark-to-Exit

**Mark value is not exit value.** Paste a Solana wallet or a Squads multisig and see what a full sale of every holding would actually return, how many days a quiet exit takes, and which positions break your limits. Tokens whose depth cannot be measured are labelled with the reason, never guessed.

- **Live app:** https://mark-to-exit.arifintahu.com
- **Repository:** https://github.com/arifintahu/mark-to-exit
- **Try it without connecting anything:** press *Try: Marinade DAO treasury* on the home page.
- Built for the [Long Tail hackathon](https://superteam.fun/earn/hackathon/long-tail) (Superteam Earn × CoinGecko API), track *Trading & Financial Markets*. **All code in this repository was written from 1 Dec 2026 onward.**

> Not financial advice. Estimates come from public market data at the time of the report; real fills differ. The app is read-only and never asks a wallet to sign anything.

## Why it matters

Wallet trackers value holdings at market price. That number is fine for a small bag of SOL and wrong for anything large or illiquid: selling moves the price, and a thin token can take weeks or years to exit. A trader, DAO or Squads multisig sees a portfolio "worth" millions with no idea what it would actually fetch.

Example: the [Marinade DAO treasury](https://help.marinade.finance/en/articles/12046462-the-mnde-token) is marked at **$3.66M**, almost all of it MNDE. That MNDE position is about **478× its measured 2% depth** and would take about **8,400 days** to sell at 10% of daily volume. Only about **$3,080** of the treasury has a measurable exit.

## What you get

For each holding and in total:

| | |
|---|---|
| Mark value | balance × price |
| Exit value | a base and a worst-case estimate of what a full sale into USDC returns |
| Haircut | the share lost to slippage (base – worst) |
| Size vs depth | the position as a multiple of measured depth, on a log gauge with the 1× and 2× marks |
| Days to exit | position ÷ (your share of daily volume × 24h Solana DEX volume), default 10% |
| Limit check | positions over your day limit (default 3 days). A check that cannot be made is flagged *Cannot verify*, never passed |
| Confidence | *Exact* (USDC), *Estimated*, or *Unmeasurable* with the reason |
| Share link | every report is stored and gets a link (`/r/<id>`) for 90 days |

Holdings under $10 and beyond the largest 25 are counted and listed as *not analysed*, so totals never hide anything.

## Screenshots

| Home | Report |
|---|---|
| ![Home page](docs/screenshots/home.png) | ![Exit report](docs/screenshots/report.png) |

![Report on a phone](docs/screenshots/report-phone.png)

## How the CoinGecko API is used

CoinGecko data drives every number in a report. The key stays on the server; the API returns only derived results, never raw CoinGecko responses.

| Endpoint | What it drives |
|---|---|
| `GET /onchain/wallets/{address}/balances?networks=solana` | The holdings: token, balance, price, CoinGecko coin id. Mark value comes from here |
| `GET /onchain/networks/solana/tokens/multi/{addresses}` | For the analysed holdings, in one call: 24h Solana DEX volume (days to exit), total pool reserve (shown as context) and the coin id used for depth |
| `GET /coins/{id}/tickers?depth=true` | `cost_to_move_down_usd` (cost to move the price 2% down) for each market. Only Solana DEX markets of that mint are kept and summed into the token's depth. This is what exit value and the haircut are built on |

The validation harness (below) also uses `/onchain/networks/solana/tokens/{mint}`, `/onchain/networks/solana/tokens/{mint}/pools` and `/rwas/{id}/tickers?depth=true` (tokenized stocks such as Tesla xStock).

Responses are cached for 10 minutes and requests are capped at 6 in flight, because the API key is shared with other projects. A strict budget of 10 new reports per minute and 100 per day bounds total use. Re-running a wallet within 9 minutes is served from cache and costs nothing.

## How Solana is used

- **Solana wallets and Squads vaults:** reports cover Solana holdings only. For a Squads v4 multisig, the app derives the vault address (vault #0) from the multisig with the same seeds as the official SDK. A test checks it against `@sqds/multisig`.
- **Wallet connect, read-only:** Wallet Standard discovery (Phantom, Solflare, Backpack, …) fills in your address. The app never asks the wallet to sign a message or a transaction.
- **Solana DEX liquidity only:** depth and volume come from Solana DEX markets (Orca, Raydium, Meteora, …). Centralised-exchange order books are dropped, because a wallet cannot sell there directly.
- **Jupiter swap quotes:** used to validate the model against real Solana routing (see below). No swap is executed.

## Method

1. Depth `D` = sum of CoinGecko's 2% sell-side depth over the token's Solana DEX markets.
2. For a position of size `S` with `S ≤ 2D`: base haircut = 2% × S ÷ D; worst case = 2 × base.
3. `S > 2D`, or no CoinGecko depth: **unmeasurable**, no number, with the reason.
4. Exit value = mark × (1 − haircut). USDC needs no trade.
5. Days to exit = S ÷ (participation × 24h Solana DEX volume).

## Validation

Before the app was built, the model was tested against live Jupiter swap quotes ([`scripts/validate.ts`](scripts/validate.ts), `pnpm validate`). The test covered 18 Solana tokens spanning SOL-sized liquidity to small caps, with one tokenized stock, each quoted at 0.1×, 0.5×, 1×, 2× and 3× its measured depth. "Actual" slippage is each quote measured against a small reference quote, so Jupiter's fee cancels out.

What the data showed, and what changed because of it:

- Tokens that Jupiter fills through RFQ market makers slipped far less than CoinGecko's DEX depth implies. There, the base estimate is conservative.
- Tokens that trade only on AMMs slipped about **2× the base estimate**, which is why the worst case is set to 2 × base.
- Past 2× depth, slippage varied wildly, so the model stops there and gives no number.
- An estimate from raw pool reserves (constant product) missed by up to 4.4×, so tokens without CoinGecko depth are unmeasurable rather than estimated from reserves.

Error of the base estimate (model − actual) in percentage points (pp), across 72 quotes up to 2× depth:

| Size | Quotes | Median abs error (pp) | Base within 1pp | Worst case held | Largest miss of worst case (pp) |
|---|---|---|---|---|---|
| all | 72 | 0.93 | 57% | 93% | 0.19 |
| 0.1× depth | 18 | 0.17 | 100% | 89% | 0.06 |
| 0.5× depth | 18 | 0.90 | 78% | 94% | 0.14 |
| 1× depth | 18 | 1.75 | 33% | 94% | 0.14 |
| 2× depth | 18 | 3.42 | 17% | 94% | 0.19 |

At 3× depth, which the app reports as unmeasurable, actual slippage ranged from 0.16% to 32.85%.

**Limits of the method:**

- It is a snapshot. Depth and volume change, and RFQ quotes in particular move.
- The test is one market regime on 18 tokens. The worst case held for 93% of quotes; when it missed, it missed by at most 0.19pp.
- The base estimate is often too pessimistic for RFQ-routed tokens; read the range, not one number.
- Only selling into USDC on Solana DEXs is modelled.
- Days to exit assumes 24h volume stays at its last level.

## Run it locally

Requirements: Node.js 22.13 or later (the server uses the built-in `node:sqlite`) and [pnpm](https://pnpm.io).

```bash
git clone https://github.com/arifintahu/mark-to-exit.git && cd mark-to-exit
pnpm install
cp .env.example .env          # then put your CoinGecko Pro API key in CG_API_KEY
pnpm build
pnpm start                    # http://127.0.0.1:8792
```

The app needs a CoinGecko **Pro** API key (`x-cg-pro-api-key`, base `https://pro-api.coingecko.com/api/v3`).

For UI work, run `pnpm start` and `pnpm dev` side by side. Vite serves the UI with hot reload and proxies `/api` to the server.

| Command | What it does |
|---|---|
| `pnpm test` | Unit tests: engine, API handler, storage and budget, CoinGecko client, Squads vault derivation |
| `pnpm lint` | ESLint |
| `pnpm build` | Type-check, build the UI to `dist/client`, bundle the server to `dist/server.mjs` |
| `pnpm validate` | Re-run the validation harness (calls CoinGecko and Jupiter; about 4 minutes) |
| `pnpm run deploy` | Build and deploy to a VPS over SSH (below) |

`.env` keys are listed in [`.env.example`](.env.example). Only `CG_API_KEY` is needed to run locally.

### Deploy

`pnpm run deploy` targets any Linux host with Node 22.13+, systemd and Caddy. It reads `VPS_HOST` (`user@host`) and `CG_API_KEY` from `.env`, plus optionally `WEB_DOMAIN` and `PORT`, and then:

- copies the build to `~/mark-to-exit`;
- writes the key into a mode-600 env file, never printing it;
- installs a `mark-to-exit-web` systemd service;
- adds a Caddy site, so HTTPS comes from Let's Encrypt.

It touches nothing else on the host.

## Repository layout

```
src/engine/   pure TypeScript: depth aggregation, slippage model, report evaluation (unit-tested)
src/server/   request handling, CoinGecko client (cache, retries, concurrency), data collection, budget
src/node/     Node HTTP server and SQLite storage used in production
src/web/      React UI (no UI framework; plain CSS, self-hosted fonts)
scripts/      validation harness
deploy/       VPS deploy script
```

## Attribution

Data by [CoinGecko API](https://www.coingecko.com/en/api/). Swap quotes for validation by [Jupiter](https://jup.ag).
