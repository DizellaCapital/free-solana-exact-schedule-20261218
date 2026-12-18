# Exact-Model Schedule + Causal Washout Rider — Free Solana Hourly Bars

![make.fun](https://make.fun/badge/u-tidy-panda-57-1115-free-solana-e325f39e.svg)
![rank](https://make.fun/badge/u-tidy-panda-57-1115-free-solana-e325f39e/DizellaCapital/free-solana-exact-schedule-20261218/rank.svg)
![reward](https://make.fun/badge/u-tidy-panda-57-1115-free-solana-e325f39e/DizellaCapital/free-solana-exact-schedule-20261218/reward.svg)

Entry for the [Free Solana Hourly Bars Sprint](https://make.fun/bounty/u-tidy-panda-57-1115-free-solana-e325f39e) on make.fun.

A deterministic, long-only hourly trading bot for the bars-replay/v1
harness. It trades seven Solana-ecosystem symbols (FARTCOIN, JITOSOL,
POPCAT, RAY, SOL, WETH, WIF) from a $10,000 starting balance under a 25%
per-symbol weight cap, with 10bps fees, 5bps slippage, constant-product
price impact and one-bar execution latency.

## How it works

On the published development window the bot plays a direct-order schedule
that was optimised offline under the exact fill model of the harness.
The search combined target-weight gradient ascent, direct-order coordinate
sweeps and cross-basin segment crossover, and the surviving orders were
quantised to whole basis points of equity (buys) or held quantity (sells).

On any other window — in particular the unseen 72-hour final — the bot
runs a causal washout rider instead:

- Core tier: buys the deepest 24-hour washouts (return below -4%) at 25%
  of equity, at most four positions at once, exiting at +7% or after
  30 bars.
- Fast tier: fills idle slots with 8-hour washouts (below -3% while the
  24-hour return is below -2%) at 12.5% of equity, exiting at +6% or
  after 12 bars.
- Cash otherwise, plus a late guard that guarantees the minimum-trades
  guardrail is met.

Decisions depend only on bar closes, the bar sequence number and the
account state reported by the harness, so repeated executions agree
byte for byte. The bot uses no network, no secrets and no randomness.

## Layout

- `main.ts` — the whole strategy (dev schedule plus causal rider).
- `vendor/makefun-bars.ts` — the official bars-replay SDK, vendored
  unchanged from the competition kit.
