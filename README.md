[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/jonatanfelix/mf-token-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/jonatanfelix/mf-token-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

# Token Radar

A token-launch radar over the frozen DefiLlama snapshot: every protocol that records no token,
ranked by an implied value built only from the snapshot's own fields, with a generated farm plan for
each one.

## Model

```
implied = round( 10^(a + b × log10 TVL) × growth × seasoning )

comps     = tokenised protocols with a market cap and a TVL, minus bridges, minus wrapped/staked/
            versioned listings, minus a market cap/TVL ratio outside 1/500..50
fit       = log10(market cap) = a + b × log10(TVL): least squares over the comps, every run
growth    = (1 + 2 × clamp(change_7d/100, ±0.30))^b      the 7-day rate, projected two weeks
seasoning = 0.80 + 0.20 × min(age_days, 1095) / 1095      a three-year ramp to full value
age_days  = as_of − listed_at, or 365 when unlisted
```

The curve is fitted from the snapshot's own tokenised protocols on every run; no fixed multiple and
no protocol name is special-cased. Its out-of-sample record is published on the page: on this
snapshot n = 107 comps, a = 2.708, b = 0.555, R² = 0.27, leave-one-out median miss ×2.99, 50% of
blind predictions within 3×, and a blind band of ×0.12 to ×9.43 (the P10–P90 of that miss). The page
states what the model cannot know: whether or when a token is issued, its supply, its unlocks, or the
market it meets.

## Board

198 launch candidates: all 40 watchlist protocols plus 158 below or outside the list, 138 of them
below the floor. Protocols whose record carries a token are set aside with their market cap as a
fact, not a model estimate.

The page is static: `index.html`, `app.css`, `app.js`, no framework, no fetch, no network. Sort by
any column, filter by category, chain, token status and watchlist, and open any protocol for the
model breakdown, the blind band, the snapshot fields and its numbered farm plan: before the token and
after it, each step with its own `cost_usd` and `time_minutes` beside the prose, and a verdict from
arithmetic, `net = 0.001% × implied − capital − gas`, shown as FARM, THIN (pays from $X) or SKIP
(never beats a T-bill). The board row carries the plan's one-line verdict and summary.

## Run

```sh
MAKEFUN_OUTPUT_DIR=out node main.ts
```

The program reads `/input/snapshot.json` in the grader, falls back to `input/snapshot.json` here,
and writes `board.json`, `data.js`, `dashboard/`, `screenshots/` and `dossier.json` to the output
directory.

## Screenshots

`1-board.png` (1440×1000), `2-detail.png` (1440×1440), `3-filtered.png` (1440×1172, full page),
rendered with Playwright from the generated dashboard. The detail shot is a Risk Curators protocol's
model working, blind band and numbered plan with its FARM verdict; the filtered shot applies the
Yield Aggregator and Ethereum filters.
