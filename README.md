[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/jonatanfelix/mf-token-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/jonatanfelix/mf-token-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

# Token Radar

A token-launch radar over the frozen DefiLlama snapshot: every protocol that records no token,
ranked by an implied value built only from the snapshot's own fields, with a generated farm plan for
each one.

## Model

```
implied = round( TVL × 0.35 × momentum × maturity )

momentum = clamp(1 + change_7d/100 × 0.6, 0.55, 1.85)
maturity = 1.10 − 0.65 × min(age_days, 1460) / 1460
age_days = as_of − listed_at, or 365 when unlisted
```

TVL sets the base, seven-day growth bends it, and the multiple shrinks with time with no token. No
protocol name is special-cased. The constants are stated in the page, shown on every board row, and
worked through again on each detail view.

## Board

198 launch candidates: all 40 watchlist protocols plus 158 below or outside the list, 138 of them
below the floor. Protocols whose record carries a token are set aside with their market cap as a
fact, not a model estimate.

The page is static: `index.html`, `app.css`, `app.js`, no framework, no fetch, no network. Sort by
any column, filter by category, chain, token status and watchlist, and open any protocol for the
model breakdown, the snapshot fields and its numbered farm plan: before the token and after it,
each step with a USD cost and its basis, a time estimate and one line on why it earns a future
allocation. The board row carries the plan's one-line summary.

## Run

```sh
MAKEFUN_OUTPUT_DIR=out node main.ts
```

The program reads `/input/snapshot.json` in the grader, falls back to `input/snapshot.json` here,
and writes `board.json`, `data.js`, `dashboard/`, `screenshots/` and `dossier.json` to the output
directory.

## Screenshots

`1-board.png` (1440×1000), `2-detail.png` (1440×1440, full page), `3-filtered.png` (1440×1440,
full page), rendered with Playwright from the generated dashboard. The detail shot is a lending
protocol's numbered plan; the filtered shot applies the Risk Curators, Ethereum and watchlist filters.
