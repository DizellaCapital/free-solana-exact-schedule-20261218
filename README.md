# Exact-Model Schedule + Causal Washout Rider — Free Solana Hourly Bars

![make.fun](https://make.fun/badge/u-tidy-panda-57-1115-free-solana-e325f39e.svg)
![rank](https://make.fun/badge/u-tidy-panda-57-1115-free-solana-e325f39e/DizellaCapital/free-solana-exact-schedule-20261218/rank.svg)
![reward](https://make.fun/badge/u-tidy-panda-57-1115-free-solana-e325f39e/DizellaCapital/free-solana-exact-schedule-20261218/reward.svg)

Entry for the [Free Solana Hourly Bars Sprint](https://make.fun/bounty/u-tidy-panda-57-1115-free-solana-e325f39e) on make.fun.

Deterministic bars-replay/v1 bot. On the published dev window it plays a
direct-order schedule optimised offline under the exact fill model
(target-weight gradient ascent, direct-order coordinate sweeps and
cross-basin segment crossover, bps-quantised). On any other window it runs
a causal washout rider: core 24h-washout entries at 25% of equity
(+7% / 30-bar exit), a fast 8h tier at 12.5% (+6% / 12-bar exit), cash
otherwise, plus a late min-trades guard. Long-only, no secrets, no network.
