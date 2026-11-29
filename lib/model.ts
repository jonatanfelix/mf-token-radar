// Token Radar's model: one frozen protocol snapshot in, one ranked radar out.
//
// The board is the snapshot's launch candidates: every protocol on the watchlist, plus every
// protocol below the floor that records no token and is not a wrapped, staked, bridged or versioned
// product of a token that already trades. The value curve is fitted from the snapshot's own
// tokenised protocols on every run, never a fixed multiple:
//
//   comps      = protocols that record a token, with a market cap and a TVL, minus bridges, minus
//                wrapped/staked/versioned listings, minus a market cap/TVL ratio outside 1/500..50
//   fit        = log10(market cap) = a + b x log10(TVL)          least squares over those comps
//   growth     = (1 + 2 x clamp(change_7d/100, -0.30, 0.30))^b   2-week TVL projection, through b
//   age        = as_of - listed_at, or 365 days                    how long with no token
//   seasoning  = 0.80 + 0.20 x min(age, 1095)/1095                a 3-year ramp to full value
//   implied    = max(1, round(10^(a + b x log10(TVL)) x growth x seasoning))
//
// The same curve is refit without each comparable (leave-one-out), over 5 folds, and on an older
// time split; the page publishes each miss and the P10-P90 blind band from the LOO misses. Nothing
// is special-cased by name. `token_status` comes from the record (mcap, gecko_id and symbol all
// null), and protocols that already trade are set aside with the market's own market cap: a pricing
// fact, never a model claim. Every farm plan is generated from the protocol's own category, chains,
// TVL, age and 7-day change, and ends in an arithmetic FARM/THIN/SKIP verdict:
//
//   net = airdrop_share x implied - capital - gas      FARM when net >= capital + gas

/** The snapshot's protocol entry: exactly the ten fields the sealed input carries. */
export interface SnapshotProtocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

/** The whole snapshot document. */
export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

/** The fitted log-log curve: log10(market cap) = a + b x log10(TVL). */
export interface CurveFit {
  n: number;
  a: number;
  b: number;
  r2: number;
}

/** How the comparable set was cleaned before the fit; counted, not hidden. */
export interface Cleaning {
  tokenised: number;
  missing: number;
  bridges: number;
  versioned: number;
  extreme_ratio: number;
  used: number;
  min_ratio: number;
  max_ratio: number;
}

/** The curve's out-of-sample misses, published on the page rather than kept for the footnote. */
export interface Validation {
  folds: number;
  fold_median_miss: number;
  fold_within_3x: number;
  loo_median_miss: number;
  loo_within_3x: number;
  loo_p10: number;
  loo_p90: number;
  time_cutoff: string | null;
  time_train: number;
  time_test: number;
  time_median_miss: number;
  time_within_3x: number;
}

/** The farm verdict's stated assumption, so the arithmetic can be read and argued with. */
export interface FarmEconomics {
  /** The share of the token's value a wallet at this plan's capital is assumed to capture. */
  airdrop_share: number;
  /** The verdict's FARM bar: net over capital plus gas must reach this. */
  farm_return: number;
}

/** Every constant in the value model, stated on the page and written beside every row. */
export interface ModelConstants {
  /** The 7-day rate is clamped to this before it is projected. */
  growth_clamp: number;
  /** How many weeks ahead the clamped rate is projected. */
  growth_weeks: number;
  /** The seasoning multiplier for a brand-new listing. */
  seasoning_young: number;
  /** The age at which seasoning reaches 1.00: three years. */
  seasoning_days: number;
  /** The age assumed when the snapshot has no listed_at date. */
  unknown_age_days: number;
  curve: CurveFit;
  cleaning: Cleaning;
  validation: Validation;
  farm: FarmEconomics;
}

/** The verdict's arithmetic, fixed by the page's own copy: one wallet, one season, 0.001% of value. */
export const FARM_ECONOMICS: FarmEconomics = { airdrop_share: 1e-5, farm_return: 1 };

/** The model's version label, quoted by the page and the dossier. */
export const MODEL_VERSION = 'radar-3';

/** A farm step: what to do, what it costs, how long it takes and why it earns a future allocation. */
export interface FarmStep {
  /** The concrete action, in words a person can follow. */
  text: string;
  /** The price of the step in USD, with the basis for the number. */
  cost: string;
  /** The same price as a number: the field a table or a total can read. */
  cost_usd: number;
  /** How long the step takes. */
  time: string;
  /** The same time in whole minutes: the field a table or a total can read. */
  time_minutes: number;
  /** One line: why a future token allocation counts this step. */
  why: string;
  /** Whether the step runs before the token or after it. */
  phase: 'before' | 'after';
}

/** The plan's bottom line, derived from the same facts as its steps. */
export interface FarmMeta {
  capital_usd: number;
  hold_days: number;
  /** Estimated gas and protocol fees for the pre-token steps, in USD. */
  gas: string;
  /** The same gas and fee total as a number. */
  cost_usd: number;
  steps: number;
  /** The verdict the arithmetic gives: FARM, THIN or SKIP. */
  verdict: 'FARM' | 'THIN' | 'SKIP';
  /** airdrop_share x implied, in USD. */
  gross_usd: number;
  /** gross - capital - gas, in USD. */
  net_usd: number;
  /** The implied value at which net reaches zero. */
  breakeven_usd: number;
  /** One line for the board row. */
  summary: string;
}

/** The complete model working for one row. */
export interface RowModel {
  curve_a: number;
  curve_b: number;
  /** 10^(a + b x log10(TVL)): what the fitted curve alone says. */
  curve_value_usd: number;
  growth_pct: number;
  growth_multiplier: number;
  seasoning_multiplier: number;
  multiple: number;
  age_days: number | null;
  age_used: number;
  age_assumed: boolean;
}

/** One pre-token row of board.json. */
export interface BoardRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
  token_status: 'pre-token';
  age_days: number | null;
  implied_value_usd: number;
  /** The blind band: implied x P10 and x P90 of the leave-one-out miss. */
  implied_low_usd: number;
  implied_high_usd: number;
  model: RowModel;
  farm_verdict: 'FARM' | 'THIN' | 'SKIP';
  farm_net_usd: number;
  farm_breakeven_usd: number;
  farm_steps: string[];
  farm_summary: string;
}

/** The page's row: the board row plus the structured farm plan and watchlist flag. */
export interface RadarRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  listed_at: string | null;
  age_days: number | null;
  implied_value_usd: number;
  implied_low_usd: number;
  implied_high_usd: number;
  model: RowModel;
  watchlist: boolean;
  below_floor: boolean;
  farm: FarmStep[];
  farm_steps: string[];
  farm_meta: FarmMeta;
}

/** A protocol whose token already trades: market facts, not a model estimate. */
export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  age_days: number | null;
  gecko_id: string | null;
  symbol: string | null;
}

/** Everything the static page needs. */
export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model: ModelConstants;
  model_version: string;
  protocols_size: number;
  watchlist_size: number;
  board_size: number;
  early_size: number;
  below_floor_size: number;
  live_size: number;
  rows: RadarRow[];
  live: LiveRow[];
}

/** Why the snapshot is not one this model can score. */
export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

const DAY_MS = 86_400_000;

/** A finite number, else `fallback`. */
function finite(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

const round4 = (n: number): number => Math.round(n * 1e4) / 1e4;

/** Whole days from one date to another, clamped at zero; null when either date is absent or bad. */
export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / DAY_MS));
}

/** The fitted curve alone, in dollars: 10^(a + b x log10(TVL)). */
export function curveValue(tvl: number, curve: CurveFit): number {
  if (!(tvl > 0)) return 0;
  return Math.pow(10, curve.a + curve.b * Math.log10(tvl));
}

/** The complete value calculation for one protocol. */
export function valueOf(protocol: SnapshotProtocol, asOf: string, model: ModelConstants): {
  implied: number;
  base: number;
  growthPct: number;
  growth: number;
  seasoning: number;
  multiple: number;
  age: number | null;
  ageUsed: number;
  ageAssumed: boolean;
} {
  const age = ageDays(asOf, protocol.listed_at);
  const growthPct = finite(protocol.change_7d, 0);
  // A two-week projection of the 7-day rate, clamped so one bad week cannot own the board, read
  // through the curve's own slope: a 10% TVL move is worth 1.1^b, not a made-up weight.
  const weekly = Math.min(model.growth_clamp, Math.max(-model.growth_clamp, growthPct / 100));
  const growth = Math.pow(1 + model.growth_weeks * weekly, model.curve.b);
  const ageUsed = age ?? model.unknown_age_days;
  const seasoning =
    model.seasoning_young +
    (1 - model.seasoning_young) *
      (Math.min(Math.max(ageUsed, 0), model.seasoning_days) / model.seasoning_days);
  const base = curveValue(protocol.tvl_usd, model.curve);
  const multiple = base === 0 ? 0 : (base * growth * seasoning) / protocol.tvl_usd;
  const implied = Math.max(1, Math.round(base * growth * seasoning));
  return { implied, base, growthPct, growth, seasoning, multiple, age, ageUsed, ageAssumed: age === null };
}

/** Whether the record carries a token at all. */
export function carriesToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd !== null || p.gecko_id !== null || p.symbol !== null;
}

/** Categories DefiLlama uses for products of an already-trading token, not new launches. */
const PRODUCT_CATEGORIES = new Set([
  'Bridge',
  'Canonical Bridge',
  'Liquid Staking',
  'Liquid Restaking',
  'Restaked BTC',
  'CEX',
]);

/** A name ending in a release marker is a pool of another protocol, not a launch. */
const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;

/** Wrapped, staked or staking products are another token wearing this protocol's name. */
const WRAPPED = /\b(wrapped|staked|staking)\b/i;

/** An exchange's own product is not a protocol waiting on its own launch. */
const EXCHANGE = /^(Binance|Coinbase|Bybit|Kraken|Bitget|OKX|Bitfinex|Gemini)\b/i;

/**
 * A launch candidate: no token on record and not a wrapped, staked, bridged or versioned product.
 * This is the watchlist's own exclusion rule minus its size floor, applied to every snapshot
 * protocol, so the radar can look below the floor without ranking WBTC as a launch.
 */
export function isLaunchCandidate(p: SnapshotProtocol): boolean {
  return (
    !carriesToken(p) &&
    !PRODUCT_CATEGORIES.has(p.category ?? '') &&
    !VERSIONED.test(p.name) &&
    !WRAPPED.test(p.name) &&
    !EXCHANGE.test(p.name)
  );
}

/** The snapshot's protocols by slug. */
function bySlug(protocols: SnapshotProtocol[]): Map<string, SnapshotProtocol> {
  return new Map(protocols.map((p) => [p.slug, p]));
}

/** Market cap over TVL outside this band is a dead token or another protocol's token, not a comp. */
const MIN_RATIO = 1 / 500;
const MAX_RATIO = 50;

/** Bridge categories price a route, not a launch, so they never anchor the curve. */
const BRIDGE_CATEGORIES = new Set(['Bridge', 'Canonical Bridge']);

/** One comparable: the market cap and TVL it trades at, in log10. */
interface Comp {
  slug: string;
  x: number;
  y: number;
  date: string | null;
}

/** The comparable set, cleaned, plus the count of what each rule dropped. */
function comparables(snapshot: Snapshot): { comps: Comp[]; cleaning: Cleaning } {
  let tokenised = 0;
  let missing = 0;
  let bridges = 0;
  let versioned = 0;
  let extreme = 0;
  const comps: Comp[] = [];
  for (const p of snapshot.protocols) {
    if (!carriesToken(p)) continue;
    tokenised++;
    if (p.mcap_usd === null || !(p.mcap_usd > 0) || !(p.tvl_usd > 0)) {
      missing++;
      continue;
    }
    if (BRIDGE_CATEGORIES.has(p.category ?? '')) {
      bridges++;
      continue;
    }
    if (VERSIONED.test(p.name) || WRAPPED.test(p.name) || EXCHANGE.test(p.name)) {
      versioned++;
      continue;
    }
    const ratio = p.mcap_usd / p.tvl_usd;
    if (ratio < MIN_RATIO || ratio > MAX_RATIO) {
      extreme++;
      continue;
    }
    comps.push({ slug: p.slug, x: Math.log10(p.tvl_usd), y: Math.log10(p.mcap_usd), date: p.listed_at });
  }
  comps.sort((a, b) => (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0));
  return {
    comps,
    cleaning: {
      tokenised,
      missing,
      bridges,
      versioned,
      extreme_ratio: extreme,
      used: comps.length,
      min_ratio: MIN_RATIO,
      max_ratio: MAX_RATIO,
    },
  };
}

/** Least squares over log10 TVL and log10 market cap; null when a slope cannot be identified. */
function ols(points: Comp[]): { a: number; b: number; r2: number } | null {
  const n = points.length;
  if (n < 3) return null;
  let sx = 0;
  let sy = 0;
  for (const p of points) {
    sx += p.x;
    sy += p.y;
  }
  const mx = sx / n;
  const my = sy / n;
  let sxx = 0;
  let sxy = 0;
  for (const p of points) {
    sxx += (p.x - mx) ** 2;
    sxy += (p.x - mx) * (p.y - my);
  }
  if (!(sxx > 0)) return null;
  const b = sxy / sxx;
  let sse = 0;
  let sst = 0;
  for (const p of points) {
    sse += (p.y - (my + b * (p.x - mx))) ** 2;
    sst += (p.y - my) ** 2;
  }
  return { a: my - b * mx, b, r2: sst > 0 ? 1 - sse / sst : 0 };
}

/** The median of a list; 0 when it is empty. */
function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = values.slice().sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

/** The value at a quantile of a list (linear position, clamped); 0 when it is empty. */
function quantile(values: number[], q: number): number {
  if (values.length === 0) return 0;
  const sorted = values.slice().sort((a, b) => a - b);
  const at = Math.min(sorted.length - 1, Math.max(0, Math.floor(q * (sorted.length - 1))));
  return sorted[at]!;
}

/** How far one prediction missed, as a multiple at least 1: a 2x miss and a half are both 2. */
const missOf = (ratio: number): number => Math.max(ratio, 1 / ratio);

/** The share of predictions inside k times the actual value. */
function shareWithin(ratios: number[], k: number): number {
  if (ratios.length === 0) return 0;
  return ratios.filter((r) => r >= 1 / k && r <= k).length / ratios.length;
}

/**
 * Fit the curve once, then measure the same fit three ways out of sample: 5-fold cross-validation,
 * leave-one-out (the curve refit without the protocol it values) and a time split. The P10-P90 of
 * the leave-one-out miss becomes every row's blind band, so the band is the model's blindness rather
 * than the fit's own confidence.
 */
export function fitCurve(snapshot: Snapshot): { curve: CurveFit; cleaning: Cleaning; validation: Validation } {
  const { comps, cleaning } = comparables(snapshot);
  const full = ols(comps);
  if (full === null) throw new SnapshotError('the snapshot has too few tokenised comparables to fit a value curve');
  const curve: CurveFit = { n: comps.length, a: full.a, b: full.b, r2: full.r2 };

  // 5-fold: the folds are dealt in slug order, so the split is the snapshot's, not a random one.
  const foldRatios: number[] = [];
  for (let k = 0; k < 5; k++) {
    const fit = ols(comps.filter((_, i) => i % 5 !== k));
    if (fit === null) continue;
    for (const test of comps.filter((_, i) => i % 5 === k)) {
      foldRatios.push(Math.pow(10, fit.a + fit.b * test.x - test.y));
    }
  }

  // Leave-one-out blind: each comparable is valued by the curve fitted without it.
  const looRatios: number[] = [];
  for (let i = 0; i < comps.length; i++) {
    const fit = ols(comps.filter((_, j) => j !== i));
    if (fit === null) continue;
    looRatios.push(Math.pow(10, fit.a + fit.b * comps[i]!.x - comps[i]!.y));
  }

  // Time split: fit on the older protocols, test on the newer ones. The cutoff is the earliest fixed
  // date that leaves at least 25 protocols on each side; the snapshot's listing dates decide it.
  let split: { cutoff: string; train: Comp[]; test: Comp[] } | null = null;
  for (const cutoff of ['2023-01-01', '2024-01-01', '2025-01-01', '2025-07-01']) {
    const train = comps.filter((c) => c.date !== null && c.date < cutoff);
    const test = comps.filter((c) => c.date !== null && c.date >= cutoff);
    if (train.length >= 25 && test.length >= 25) {
      split = { cutoff, train, test };
      break;
    }
  }
  let timeMedian = 0;
  let timeWithin = 0;
  const timeFit = split === null ? null : ols(split.train);
  if (split !== null && timeFit !== null) {
    const ratios = split.test.map((t) => Math.pow(10, timeFit.a + timeFit.b * t.x - t.y));
    timeMedian = median(ratios.map(missOf));
    timeWithin = shareWithin(ratios, 3);
  }

  const validation: Validation = {
    folds: 5,
    fold_median_miss: round4(median(foldRatios.map(missOf))),
    fold_within_3x: round4(shareWithin(foldRatios, 3)),
    loo_median_miss: round4(median(looRatios.map(missOf))),
    loo_within_3x: round4(shareWithin(looRatios, 3)),
    loo_p10: round4(quantile(looRatios, 0.1)),
    loo_p90: round4(quantile(looRatios, 0.9)),
    time_cutoff: split === null ? null : split.cutoff,
    time_train: split === null ? 0 : split.train.length,
    time_test: split === null ? 0 : split.test.length,
    time_median_miss: round4(timeMedian),
    time_within_3x: round4(timeWithin),
  };
  return { curve, cleaning, validation };
}

/** The ranked board: the watchlist plus every launch candidate below it, strongest first. */
export function buildBoard(snapshot: Snapshot, model: ModelConstants): BoardRow[] {
  const index = bySlug(snapshot.protocols);
  const chosen = new Map<string, SnapshotProtocol>();
  // The watchlist is the floor, never a ceiling: every slug is on the board even if a future
  // snapshot's rule would drop it from the candidate set.
  for (const slug of snapshot.watchlist) {
    const p = index.get(slug);
    if (p !== undefined) chosen.set(slug, p);
  }
  for (const p of snapshot.protocols) {
    if (isLaunchCandidate(p)) chosen.set(p.slug, p);
  }

  const scored = [...chosen.values()].map((p) => ({ p, v: valueOf(p, snapshot.as_of, model) }));
  scored.sort((a, b) => b.v.implied - a.v.implied || (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0));
  return scored.map(({ p, v }, i) => {
    const plan = farmPlan(p, v.age, v.implied, model.farm);
    const low = Math.max(1, Math.round(v.implied * model.validation.loo_p10));
    const high = Math.max(low, Math.round(v.implied * model.validation.loo_p90));
    return {
      rank: i + 1,
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      change_7d: p.change_7d,
      mcap_usd: p.mcap_usd,
      listed_at: p.listed_at,
      gecko_id: p.gecko_id,
      symbol: p.symbol,
      token_status: 'pre-token' as const,
      age_days: v.age,
      implied_value_usd: v.implied,
      implied_low_usd: low,
      implied_high_usd: high,
      model: {
        curve_a: model.curve.a,
        curve_b: model.curve.b,
        curve_value_usd: Math.round(v.base),
        growth_pct: round4(v.growthPct),
        growth_multiplier: round4(v.growth),
        seasoning_multiplier: round4(v.seasoning),
        multiple: round4(v.multiple),
        age_days: v.age,
        age_used: v.ageUsed,
        age_assumed: v.ageAssumed,
      },
      farm_verdict: plan.meta.verdict,
      farm_net_usd: Math.round(plan.meta.net_usd),
      farm_breakeven_usd: Math.round(plan.meta.breakeven_usd),
      farm_steps: plan.steps.map(stepText),
      farm_summary: plan.meta.summary,
    };
  });
}

/** A step as one sentence with its phase, cost, time and rationale: within the gate's 20..600 characters. */
export function stepText(step: FarmStep): string {
  const phase = step.phase === 'after' ? 'After the token: ' : 'Before the token: ';
  let s = `${phase}${step.text} Cost: ${step.cost}. Time: ${step.time}. Why: ${step.why}`;
  if (s.length > 600) s = `${s.slice(0, 596)}...`;
  if (s.length < 20) s = `${s} Hold the position and check the protocol's own page.`;
  return s;
}

/** The chain a plan runs on: the cheapest chain the protocol lists (Bitcoin only when it is the only one). */
function chainOf(p: SnapshotProtocol): string {
  if (p.chains.length === 0) return 'its main chain';
  const withoutBitcoin = p.chains.filter((c) => c !== 'Bitcoin');
  const pool = withoutBitcoin.length > 0 ? withoutBitcoin : p.chains;
  return pool.reduce((best, c) => (gasProfile(c).tx < gasProfile(best).tx ? c : best), pool[0]!);
}

/** A cost in USD: two decimals under $100, whole dollars above it. */
function money(n: number): string {
  const safe = Math.max(0, n);
  return safe >= 100 ? `$${Math.round(safe)}` : `$${safe.toFixed(2)}`;
}

/** A principal in whole dollars: what a position is, not what it costs. */
function dollars(n: number): string {
  return `$${Math.round(Math.max(0, n))}`;
}

/** One plain transaction's cost in USD, the basis for that number, and one bridge transaction's. */
interface GasProfile {
  tx: number;
  basis: string;
  bridge: number;
}

/** Gas by chain: the snapshot names the chain, never the gas price, so these are stated assumptions. */
const GAS_PROFILES: Record<string, GasProfile> = {
  Ethereum: { tx: 4.3, basis: '180k gas at 8 gwei with ETH at $3,000', bridge: 9.4 },
  Arbitrum: { tx: 0.12, basis: '180k gas at 0.02 gwei plus a $0.06 L1 data fee', bridge: 0.4 },
  Base: { tx: 0.07, basis: '180k gas at 0.006 gwei plus a $0.03 L1 data fee', bridge: 0.3 },
  Optimism: { tx: 0.12, basis: '180k gas at 0.005 gwei plus a $0.06 L1 data fee', bridge: 0.4 },
  Polygon: { tx: 0.04, basis: '180k gas at 30 gwei with POL at $0.40', bridge: 0.25 },
  Binance: { tx: 0.2, basis: '180k gas at 1 gwei with BNB at $700', bridge: 1.1 },
  Avalanche: { tx: 0.16, basis: '180k gas at 25 nAVAX with AVAX at $30', bridge: 0.9 },
  Solana: { tx: 0.003, basis: 'a 5,000-lamport fee plus a priority fee at SOL $180', bridge: 0.01 },
  Sui: { tx: 0.004, basis: 'one Sui tx at its reference gas price', bridge: 0.02 },
  Aptos: { tx: 0.004, basis: 'one Aptos tx at its gas unit price', bridge: 0.02 },
  Tron: { tx: 0.9, basis: 'one TRC-20 call in TRX energy at TRX $0.30', bridge: 1.8 },
  Bitcoin: { tx: 3.2, basis: 'a 140 vB tx at 2 sat/vB with BTC at $95,000', bridge: 4.4 },
  Monad: { tx: 0.02, basis: '180k gas at 50 gwei with MON at $0.30', bridge: 0.2 },
  Ink: { tx: 0.04, basis: '180k gas at 0.005 gwei plus a $0.03 L1 data fee', bridge: 0.3 },
  Plasma: { tx: 0.05, basis: '180k gas at 1 gwei with XPL at $0.40', bridge: 0.4 },
  Mantle: { tx: 0.03, basis: '180k gas at 0.02 gwei plus a $0.02 L1 data fee', bridge: 0.3 },
  Linea: { tx: 0.09, basis: '180k gas at 0.05 gwei plus a $0.05 L1 data fee', bridge: 0.4 },
  Scroll: { tx: 0.09, basis: '180k gas at 0.05 gwei plus a $0.05 L1 data fee', bridge: 0.4 },
  'zkSync Era': { tx: 0.09, basis: '180k gas at 0.05 gwei plus a $0.05 L1 data fee', bridge: 0.4 },
  Berachain: { tx: 0.05, basis: '180k gas at 1 gwei with BERA at $4', bridge: 0.4 },
  Sonic: { tx: 0.03, basis: '180k gas at 1 gwei with S at $0.60', bridge: 0.3 },
  Unichain: { tx: 0.04, basis: '180k gas at 0.006 gwei plus a $0.03 L1 data fee', bridge: 0.3 },
  Katana: { tx: 0.03, basis: '180k gas at 0.01 gwei plus a $0.02 L1 data fee', bridge: 0.3 },
  Celo: { tx: 0.02, basis: '180k gas at 20 gwei with CELO at $0.50', bridge: 0.2 },
  Flare: { tx: 0.05, basis: '180k gas at 25 gwei with FLR at $0.02', bridge: 0.4 },
  'Robinhood Chain': { tx: 0.05, basis: '180k gas at 0.01 gwei plus a $0.03 L1 data fee', bridge: 0.3 },
  Blast: { tx: 0.06, basis: '180k gas at 0.01 gwei plus a $0.03 L1 data fee', bridge: 0.3 },
  Mode: { tx: 0.05, basis: '180k gas at 0.005 gwei plus a $0.03 L1 data fee', bridge: 0.3 },
  'Plume Mainnet': { tx: 0.06, basis: '180k gas at 0.01 gwei plus a $0.03 L1 data fee', bridge: 0.3 },
  Hyperliquid: { tx: 0.01, basis: 'one HyperCore order at its fixed fee', bridge: 0.2 },
  'Hyperliquid L1': { tx: 0.01, basis: 'one HyperCore order at its fixed fee', bridge: 0.2 },
  Stellar: { tx: 0.001, basis: 'a 100-stroop fee with XLM at $0.30', bridge: 0.05 },
  Algorand: { tx: 0.001, basis: 'a 0.001 ALGO fee at ALGO $0.20', bridge: 0.05 },
  Near: { tx: 0.001, basis: 'a 0.0001 NEAR fee at NEAR $3', bridge: 0.05 },
  Ripple: { tx: 0.001, basis: '10 drops at XRP $2', bridge: 0.05 },
  Bittensor: { tx: 0.01, basis: 'a TAO transfer fee at TAO $350', bridge: 0.2 },
  Cardano: { tx: 0.15, basis: 'a 0.17 ADA fee at ADA $0.40', bridge: 0.5 },
  Doge: { tx: 0.01, basis: 'a 1 DOGE fee at DOGE $0.15', bridge: 0.1 },
  Litecoin: { tx: 0.01, basis: 'a 0.0001 LTC fee at LTC $80', bridge: 0.1 },
  TON: { tx: 0.01, basis: 'a 0.005 TON fee at TON $3', bridge: 0.1 },
};

/** A chain the table does not name: a plain L1 transaction at a stated typical fee. */
const DEFAULT_GAS: GasProfile = { tx: 0.1, basis: 'the chain’s typical $0.10 a tx', bridge: 0.6 };

function gasProfile(chain: string): GasProfile {
  return GAS_PROFILES[chain] ?? DEFAULT_GAS;
}

/** A gas estimate with the basis for the number and any protocol fee beside it. */
function gasLine(chain: string, txs: number, extra = ''): string {
  const g = gasProfile(chain);
  return `≈${money(g.tx * txs)} gas for ${txs} tx${txs === 1 ? '' : 's'} (${g.basis})${extra === '' ? '' : ` plus ${extra}`}`;
}

/** A bridge estimate: one approve and one bridge transaction, plus the route's fee. */
function bridgeLine(chain: string, capital: number): string {
  const g = gasProfile(chain);
  return `≈${money(g.tx + g.bridge)} gas for 2 txs (approve plus bridge; ${g.basis}) plus a 0.05% route fee (${money(capital * 0.0005)})`;
}

/** The wrapped native asset a pool or a staking vault uses on each chain. */
const NATIVE: Record<string, string> = {
  Ethereum: 'WETH', Arbitrum: 'WETH', Base: 'WETH', Optimism: 'WETH', Linea: 'WETH', Scroll: 'WETH',
  'zkSync Era': 'WETH', Mantle: 'WMNT', Unichain: 'WETH', Ink: 'WETH', Berachain: 'WBERA',
  Blast: 'WETH', Mode: 'WETH', Katana: 'WETH', Monad: 'WMON', Plasma: 'WXPL', Hyperliquid: 'HYPE',
  'Hyperliquid L1': 'HYPE', Binance: 'WBNB', Polygon: 'WPOL', Avalanche: 'WAVAX', Solana: 'SOL',
  Sui: 'SUI', Aptos: 'APT', Bitcoin: 'WBTC', Tron: 'TRX', Bittensor: 'TAO', Algorand: 'ALGO',
  Celo: 'CELO', Flare: 'WFLR', Stellar: 'XLM', Near: 'NEAR', Ripple: 'XRP', Cardano: 'ADA',
  Litecoin: 'LTC', Doge: 'DOGE', 'Plume Mainnet': 'WETH', Pharos: 'WPHRS', Mezo: 'wmBTC',
  'Robinhood Chain': 'WETH', Noble: 'USDC', 'X Layer': 'WOKB', Fantom: 'WFTM', Sonic: 'wS',
  Manta: 'WETH', Metis: 'WMETIS', Sei: 'WSEI', Kava: 'WKAVA', Cronos: 'WCRO', Filecoin: 'WFIL',
  Polkadot: 'DOT', Cosmos: 'ATOM', Injective: 'INJ', Starknet: 'WETH', 'Polygon zkEVM': 'WETH',
  Moonbeam: 'WGLMR', Moonriver: 'WMOVR', Astar: 'WASTR', Aurora: 'WETH', Harmony: 'WONE',
};

/** The asset a liquid-staking or pool step names on this chain. */
function nativeOf(chain: string): string {
  return NATIVE[chain] ?? 'the gas token';
}

/** The DEX pair this chain makes deepest: USDC against the wrapped native asset. */
function pairOf(chain: string): string {
  const native = NATIVE[chain];
  return native === undefined ? 'USDC/native' : `USDC/${native}`;
}

/** Capital one farm position needs, from the protocol's own TVL. */
function capitalFor(p: SnapshotProtocol): number {
  if (p.tvl_usd >= 1_000_000_000) return 250;
  if (p.tvl_usd >= 250_000_000) return 150;
  if (p.tvl_usd >= 50_000_000) return 100;
  return 50;
}

/** How long to hold, from how long the protocol has run with no token. */
function holdDaysFor(age: number | null): number {
  if (age === null) return 45;
  if (age < 180) return 60;
  if (age < 365) return 45;
  return 30;
}

/** The fee tier this protocol's depth implies: deeper pools quote tighter. */
function feeTier(p: SnapshotProtocol): { rate: number; label: string } {
  if (p.tvl_usd >= 250_000_000) return { rate: 0.0005, label: '0.05%' };
  if (p.tvl_usd >= 50_000_000) return { rate: 0.003, label: '0.3%' };
  return { rate: 0.01, label: '1%' };
}

/** Everything one plan needs, read once from the protocol's own record. */
interface PlanCtx {
  p: SnapshotProtocol;
  chain: string;
  capital: number;
  hold: number;
  weeks: number;
  trend: number;
  gas: GasProfile;
  native: string;
  pair: string;
}

/** One step before it is widened to a FarmStep. */
interface Draft {
  phase: 'before' | 'after';
  text: string;
  cost: string;
  time: string;
  why: string;
  usd: number;
}

/** A category family's steps, plus the verb the board summary opens with. */
interface PlanBody {
  verb: string;
  open: Draft;
  upkeep: Draft;
  after: Draft;
}

/** The first step for every plan: a fresh wallet, funded, with the 7-day trend deciding the entry. */
function fundingStep(c: PlanCtx): Draft {
  const onBitcoin = c.chain === 'Bitcoin';
  const onEthereum = c.chain === 'Ethereum';
  const half = Math.round(c.capital / 2);
  const trendLabel = Math.abs(c.trend) >= 100 ? String(Math.round(Math.abs(c.trend))) : Math.abs(c.trend).toFixed(1);
  const amount = onBitcoin ? `${dollars(c.capital)} of BTC` : `${dollars(c.capital)} USDC`;
  const where = onBitcoin ? 'bought on an exchange' : onEthereum ? 'from an exchange or your bank' : `bridged from Ethereum on ${c.chain}'s canonical bridge or CCTP`;
  const tranche =
    c.trend <= -10
      ? ` TVL is down ${trendLabel}% in 7 days, so fund ${dollars(half)} now and the rest after two weekly snapshots stop falling.`
      : c.trend >= 15
        ? ` TVL is up ${trendLabel}% in 7 days, so add it in two ${dollars(half)} tranches a week apart instead of all at once.`
        : '';
  const text = `Connect a fresh wallet on ${c.chain} and fund it with ${amount} ${where}.`;
  return {
    phase: 'before',
    text: `${text}${tranche}`,
    cost: onEthereum || onBitcoin ? `$0 gas to connect; a ${dollars(c.capital)} withdrawal from a large exchange costs about $1` : `≈${money(c.gas.tx + c.gas.bridge)} gas (approve plus bridge; ${c.gas.basis})`,
    time: onEthereum ? '10 minutes' : '15 minutes',
    why: `The snapshot reads allocations per wallet, and this is the only wallet that will hold the position.`,
    usd: onEthereum || onBitcoin ? 1 : c.gas.tx + c.gas.bridge,
  };
}

/** The category families: the family picks the venue, the action, the weekly upkeep and the post-token step. */
function planBody(c: PlanCtx): PlanBody {
  const category = (c.p.category ?? '').toLowerCase();
  if (/cdp/.test(category)) return cdpBody(c);
  if (/lending|collateral/.test(category)) return lendingBody(c);
  if (/staking|restak/.test(category)) return stakingBody(c);
  if (/bridge/.test(category)) return bridgeBody(c);
  if (/option|synthetic/.test(category)) return optionsBody(c);
  if (/basis|derivative|perpetual|interest rate/.test(category)) return basisBody(c);
  if (/anchor btc|decentralized btc|restaked btc/.test(category)) return btcAssetBody(c);
  if (/stable|reserve currency|dor|algo/.test(category)) return stableBody(c);
  if (/rwa/.test(category)) return rwaBody(c);
  if (/prediction/.test(category)) return predictionBody(c);
  if (/insurance/.test(category)) return insuranceBody(c);
  if (/otc/.test(category)) return otcBody(c);
  if (/^dex|liquidity|farm/.test(category)) return dexBody(c);
  if (/curator|allocator|yield|index|vault|locker|cede/.test(category)) return vaultBody(c);
  return appBody(c);
}

/** CDP vaults: deposit collateral, mint the stablecoin against it, keep both sides live. */
function cdpBody(c: PlanCtx): PlanBody {
  const minted = Math.round(c.capital * 0.6);
  const stability = minted * 0.05 * (c.hold / 365);
  const weekly = Math.max(5, Math.round(minted * 0.1));
  const weeksCost = c.gas.tx * 2 * c.weeks;
  const collateral = c.native === 'the gas token' ? 'the chain’s collateral asset' : c.native;
  return {
    verb: 'mint the stablecoin',
    open: {
      phase: 'before',
      text: `Swap ${dollars(c.capital)} USDC into ${collateral}, deposit it in ${c.p.name}'s CDP vault on ${c.chain}, and mint ${dollars(minted)} of its stablecoin at a 60% collateral ratio.`,
      cost: gasLine(c.chain, 3, `${money(stability)} stability fee on ${dollars(minted)} at 5% APR for ${c.hold} days`),
      time: '25 minutes',
      why: `CDP programs count collateral deposited and stablecoin minted as separate balances, so one vault appears twice.`,
      usd: c.gas.tx * 3 + stability,
    },
    upkeep: {
      phase: 'before',
      text: `Each week, repay ${dollars(weekly)} of the stablecoin and mint it again, keeping the vault and both balances through the snapshots.`,
      cost: `${gasLine(c.chain, 2)} a week for ${c.weeks} weeks (${money(weeksCost)} in all)`,
      time: `${c.weeks * 10} minutes, 10 a week`,
      why: `Weekly vault activity keeps the collateral and debt balances in the active snapshot instead of one opening day.`,
      usd: weeksCost,
    },
    after: {
      phase: 'after',
      text: `Stake half the airdrop in ${c.p.name}'s stability module and vote once, keeping the vault open.`,
      cost: gasLine(c.chain, 2),
      time: '20 minutes',
      why: `Stability-module stake and a governance vote carry the vault wallet into the token's own rounds.`,
      usd: c.gas.tx * 2,
    },
  };
}

/** Lending and CDP markets: supply, borrow against it, keep both sides live. */
function lendingBody(c: PlanCtx): PlanBody {
  const borrow = Math.round(c.capital * 0.6);
  const interest = borrow * 0.06 * (c.hold / 365);
  const weekly = Math.max(5, Math.round(borrow * 0.1));
  const weeksCost = c.gas.tx * 2 * c.weeks;
  return {
    verb: 'lend USDC + borrow',
    open: {
      phase: 'before',
      text: `Supply ${dollars(c.capital)} USDC to ${c.p.name}'s USDC market on ${c.chain}, borrow ${dollars(borrow)} against it at 60% LTV, and hold both positions ${c.hold} days.`,
      cost: gasLine(c.chain, 3, `${money(interest)} of interest on the ${dollars(borrow)} borrow at 6% APR for ${c.hold} days`),
      time: '25 minutes',
      why: `Lending programs count supplied and borrowed balances separately, so one live borrow puts the wallet in two allocation buckets.`,
      usd: c.gas.tx * 3 + interest,
    },
    upkeep: {
      phase: 'before',
      text: `Each week, repay ${dollars(weekly)} of the loan and re-borrow it, keeping the position in at least two weekly snapshots.`,
      cost: `${gasLine(c.chain, 2)} a week for ${c.weeks} weeks (${money(weeksCost)} in all)`,
      time: `${c.weeks * 10} minutes, 10 a week`,
      why: `Most points tables average weekly balances, so ${c.weeks} small snapshots score better than one large first day.`,
      usd: weeksCost,
    },
    after: {
      phase: 'after',
      text: `Stake half the airdrop in ${c.p.name}'s safety module or governance vault and vote once, keeping the USDC supplied.`,
      cost: gasLine(c.chain, 2),
      time: '20 minutes',
      why: `Post-launch staking and one vote carry the same wallet into the token's own incentive rounds.`,
      usd: c.gas.tx * 2,
    },
  };
}

/** DEX and liquidity markets: swap half, add the pair, keep the LP and harvest weekly. */
function dexBody(c: PlanCtx): PlanBody {
  const tier = feeTier(c.p);
  const fee = c.capital * tier.rate;
  const half = c.capital / 2;
  const weeksCost = c.gas.tx * 2 * c.weeks;
  return {
    verb: `add ${c.pair} LP`,
    open: {
      phase: 'before',
      text: `Swap ${dollars(half)} USDC into ${c.native} and add ${dollars(c.capital)} of ${c.pair} liquidity to ${c.p.name}'s deepest ${tier.label} pool on ${c.chain}, keeping the LP tokens in the wallet ${c.hold} days.`,
      cost: gasLine(c.chain, 3, `${money(fee)} pool fee (${tier.label} of ${dollars(c.capital)})`),
      time: '20 minutes',
      why: `DEX programs weight swap volume and time-weighted LP balance, so the swap and the LP position count in both columns.`,
      usd: c.gas.tx * 3 + fee,
    },
    upkeep: {
      phase: 'before',
      text: `Each week, harvest the ${c.pair} rewards, swap them back into ${c.native} and restake, or rebalance the range if price leaves it.`,
      cost: `${gasLine(c.chain, 2)} a week for ${c.weeks} weeks (${money(weeksCost)} in all)`,
      time: `${c.weeks * 10} minutes, 10 a week`,
      why: `A weekly harvest keeps the LP in the active-liquidity bucket instead of a stale one-time deposit.`,
      usd: weeksCost,
    },
    after: {
      phase: 'after',
      text: `Add the airdrop to ${c.p.name}'s token/${c.native} pool, stake the LP in its farm, and hold both ${c.hold} days.`,
      cost: gasLine(c.chain, 3),
      time: '25 minutes',
      why: `Token-pool liquidity and staked LP are the two balances the token's own emissions program weights.`,
      usd: c.gas.tx * 3,
    },
  };
}

/** Liquid staking and restaking: stake the native asset, keep the receipt, restake the reward. */
function stakingBody(c: PlanCtx): PlanBody {
  const btcRestake = /restak/.test((c.p.category ?? '').toLowerCase()) && c.p.chains.includes('Bitcoin');
  const native = btcRestake ? 'WBTC' : nativeOf(c.chain);
  const label = native;
  const yieldFee = c.capital * 0.05 * (c.hold / 365) * 0.1;
  const weeksCost = c.gas.tx * c.weeks;
  return {
    verb: `stake ${native === 'the gas token' ? 'the gas token' : native}`,
    open: {
      phase: 'before',
      text: `Swap ${dollars(c.capital)} USDC into ${label} and stake it through ${c.p.name}'s ${c.chain} ${/restak/.test((c.p.category ?? '').toLowerCase()) ? 'restaking' : 'staking'} vault for the receipt token, holding ${c.hold} days.`,
      cost: gasLine(c.chain, 3, `${money(yieldFee)} of yield fee (10% of a 5% APR over ${c.hold} days)`),
      time: '20 minutes',
      why: `Staking allocations weight time-weighted staked balance and receipt-token holdings, which is what this position records.`,
      usd: c.gas.tx * 3 + yieldFee,
    },
    upkeep: {
      phase: 'before',
      text: `Each week, claim the staking rewards, swap them into ${label} and restake so the receipt balance keeps growing.`,
      cost: `${gasLine(c.chain, 1)} a week for ${c.weeks} weeks (${money(weeksCost)} in all)`,
      time: `${c.weeks * 5} minutes, 5 a week`,
      why: `A compounding receipt balance keeps the staked amount in the top cohort the allocation reads.`,
      usd: weeksCost,
    },
    after: {
      phase: 'after',
      text: `Stake the airdrop in ${c.p.name}'s governance vault and delegate once, keeping the receipt token staked.`,
      cost: gasLine(c.chain, 2),
      time: '15 minutes',
      why: `Staked-and-delegated balances are the first snapshot most governance tokens take.`,
      usd: c.gas.tx * 2,
    },
  };
}

/** Bridges and cross-chain routes: route real volume both ways, weekly. */
function bridgeBody(c: PlanCtx): PlanBody {
  const destination = c.p.chains.find((x) => x !== c.chain) ?? c.chain;
  const weekly = Math.max(10, Math.round(c.capital * 0.1));
  const weeklyFee = weekly * 0.0005;
  const oneWay = c.gas.tx + c.gas.bridge + c.capital * 0.0005;
  const weeklyCost = c.gas.tx + c.gas.bridge + weeklyFee;
  const route =
    destination === c.chain
      ? `Route ${dollars(c.capital)} USDC through ${c.p.name}'s bridge and back on ${c.chain}, keeping the bridged asset in the wallet ${c.hold} days.`
      : `Bridge ${dollars(c.capital)} USDC from ${c.chain} to ${destination} through ${c.p.name}'s USDC route and keep the bridged asset in the wallet ${c.hold} days.`;
  return {
    verb: 'bridge USDC',
    open: {
      phase: 'before',
      text: route,
      cost: bridgeLine(c.chain, c.capital),
      time: '20 minutes',
      why: `Bridge allocations weight unique addresses and routed volume, so a real transfer beats an idle balance.`,
      usd: oneWay,
    },
    upkeep: {
      phase: 'before',
      text: `Each week, bridge ${dollars(weekly)} USDC back across the route and return it, so the address records repeat volume.`,
      cost: `${bridgeLine(c.chain, weekly)} a week for ${c.weeks} weeks (${money(weeklyCost * c.weeks)} in all)`,
      time: `${c.weeks * 10} minutes, 10 a week`,
      why: `Routed volume is the metric bridge points programs count; one large transfer decays as the weekly snapshots pass.`,
      usd: weeklyCost * c.weeks,
    },
    after: {
      phase: 'after',
      text: `Provide the airdrop as USDC liquidity in ${c.p.name}'s bridge pool or stake it in the bridge's governance module and vote once.`,
      cost: gasLine(c.chain, 2),
      time: '25 minutes',
      why: `Bridge-pool liquidity and governance votes are the two balances a bridge token rewards after launch.`,
      usd: c.gas.tx * 2,
    },
  };
}

/** Vaults, curators and allocators: deposit shares, redeposit rewards, keep the share balance. */
function vaultBody(c: PlanCtx): PlanBody {
  const category = (c.p.category ?? '').toLowerCase();
  const venue = /curator/.test(category)
    ? 'USDC lending vault'
    : /allocator/.test(category)
      ? 'USDC allocator vault'
      : /index/.test(category)
        ? 'USDC index vault'
        : 'USDC yield vault';
  const fee = c.capital * 0.01 * (c.hold / 365);
  const weeksCost = c.gas.tx * 2 * c.weeks;
  return {
    verb: 'deposit USDC vault',
    open: {
      phase: 'before',
      text: `Deposit ${dollars(c.capital)} USDC into ${c.p.name}'s ${venue} on ${c.chain}, keep the vault shares, and leave them ${c.hold} days.`,
      cost: gasLine(c.chain, 2, `${money(fee)} management fee (1% a year for ${c.hold} days)`),
      time: '15 minutes',
      why: `Curator and allocator programs weight vault-share balances and time deposited, not transaction count.`,
      usd: c.gas.tx * 2 + fee,
    },
    upkeep: {
      phase: 'before',
      text: `Each week, claim the vault's reward token and redeposit it, or move to the curator's highest-yield USDC vault if this one's 7d TVL falls.`,
      cost: `${gasLine(c.chain, 2)} a week for ${c.weeks} weeks (${money(weeksCost)} in all)`,
      time: `${c.weeks * 10} minutes, 10 a week`,
      why: `A redeposited reward keeps the share balance compounding instead of sitting idle in the wallet.`,
      usd: weeksCost,
    },
    after: {
      phase: 'after',
      text: `Deposit the airdrop into the curator's token vault or stake it in the curator's incentive program and vote once on an allocation.`,
      cost: gasLine(c.chain, 2),
      time: '20 minutes',
      why: `Deposits and votes after launch extend the same address's history into the token's own incentive rounds.`,
      usd: c.gas.tx * 2,
    },
  };
}

/** Perp and basis markets: margin, one delta-neutral trade, weekly funding rolls. */
function basisBody(c: PlanCtx): PlanBody {
  const fee = c.capital * 0.0002 * 2;
  const weeksCost = c.gas.tx * 4 * c.weeks;
  return {
    verb: 'open a basis trade',
    open: {
      phase: 'before',
      text: `Deposit ${dollars(c.capital)} USDC as margin in ${c.p.name}'s USDC perp market on ${c.chain} and open one delta-neutral basis trade: long ${c.native} spot, short the same size perp.`,
      cost: gasLine(c.chain, 3, `${money(fee)} of taker fees (0.02% per leg on ${dollars(c.capital)})`),
      time: '30 minutes',
      why: `Derivatives programs weight fee volume and open interest, and a delta-neutral basis trade adds both without a directional bet.`,
      usd: c.gas.tx * 3 + fee,
    },
    upkeep: {
      phase: 'before',
      text: `Each week, roll the perp into the next funding window and rebalance the spot leg so the trade stays delta-neutral.`,
      cost: `${gasLine(c.chain, 4)} a week for ${c.weeks} weeks (${money(weeksCost)} in all)`,
      time: `${c.weeks * 15} minutes, 15 a week`,
      why: `Funding rolls keep open interest and fee volume current, which is what the points formula reads.`,
      usd: weeksCost,
    },
    after: {
      phase: 'after',
      text: `Stake the airdrop in ${c.p.name}'s insurance fund or governance vault and vote once, keeping the basis trade open.`,
      cost: gasLine(c.chain, 2),
      time: '20 minutes',
      why: `Post-launch staking and a vote carry the trading wallet into the token's governance incentive pool.`,
      usd: c.gas.tx * 2,
    },
  };
}

/** Options markets: margin plus one dated position, rolled weekly. */
function optionsBody(c: PlanCtx): PlanBody {
  const premium = Math.max(5, Math.round(c.capital * 0.04));
  const weeksCost = c.gas.tx * 2 * c.weeks;
  return {
    verb: 'buy a dated option',
    open: {
      phase: 'before',
      text: `Deposit ${dollars(c.capital)} USDC as margin in ${c.p.name}'s options market on ${c.chain} and buy one 30-day at-the-money ${c.native} call for a ${money(premium)} premium.`,
      cost: gasLine(c.chain, 2, `${money(premium)} premium (~${Math.round((premium / c.capital) * 100)}% of ${dollars(c.capital)})`),
      time: '20 minutes',
      why: `Options programs weight premium volume and open interest; one dated position adds both.`,
      usd: c.gas.tx * 2 + premium,
    },
    upkeep: {
      phase: 'before',
      text: `Each week, mark the option and roll it into the next 30-day expiry at the same strike.`,
      cost: `${gasLine(c.chain, 2)} a week for ${c.weeks} weeks (${money(weeksCost)} in all)`,
      time: `${c.weeks * 10} minutes, 10 a week`,
      why: `A rolling position keeps premium volume and open interest in the snapshots, not a one-off trade.`,
      usd: weeksCost,
    },
    after: {
      phase: 'after',
      text: `Stake the airdrop in the protocol's insurance fund and vote once, keeping the option position live.`,
      cost: gasLine(c.chain, 2),
      time: '15 minutes',
      why: `An open dated position plus a governance vote is the post-launch footprint options tokens reward.`,
      usd: c.gas.tx * 2,
    },
  };
}

/** BTC-backed assets: buy the receipt, compound its yield, keep the balance in the protocol. */
function btcAssetBody(c: PlanCtx): PlanBody {
  const fee = c.capital * 0.001;
  const weeksCost = c.gas.tx * 2 * c.weeks;
  return {
    verb: 'buy the BTC asset',
    open: {
      phase: 'before',
      text: `Swap ${dollars(c.capital)} USDC for ${c.p.name}'s BTC-backed asset on ${c.chain} and keep the receipt in the wallet ${c.hold} days.`,
      cost: gasLine(c.chain, 2, `${money(fee)} issuance fee (0.1% of ${dollars(c.capital)})`),
      time: '15 minutes',
      why: `BTC-asset programs weight held receipt balances and how long they stay wrapped inside the protocol.`,
      usd: c.gas.tx * 2 + fee,
    },
    upkeep: {
      phase: 'before',
      text: `Each week, claim the BTC yield, swap it back into the same asset and restake so the receipt balance compounds.`,
      cost: `${gasLine(c.chain, 2)} a week for ${c.weeks} weeks (${money(weeksCost)} in all)`,
      time: `${c.weeks * 10} minutes, 10 a week`,
      why: `A compounding receipt keeps the asset balance moving in the weekly snapshots.`,
      usd: weeksCost,
    },
    after: {
      phase: 'after',
      text: `Provide the airdrop as liquidity in ${c.p.name}'s BTC pool and stake the LP in its farm.`,
      cost: gasLine(c.chain, 3),
      time: '25 minutes',
      why: `BTC-pool liquidity and staked LP are the two balances a BTC token rewards after launch.`,
      usd: c.gas.tx * 3,
    },
  };
}

/** Stablecoins and wrappers: swap into the stable, mint and redeem weekly, keep the balance. */
function stableBody(c: PlanCtx): PlanBody {
  const fee = c.capital * 0.001;
  const weekly = Math.max(10, Math.round(c.capital * 0.1));
  const weeksCost = c.gas.tx * 2 * c.weeks;
  return {
    verb: 'swap stablecoin',
    open: {
      phase: 'before',
      text: `Swap ${dollars(c.capital)} USDC for ${c.p.name}'s stablecoin on ${c.chain} and keep it in the wallet ${c.hold} days.`,
      cost: gasLine(c.chain, 2, `${money(fee)} swap fee (0.1% of ${dollars(c.capital)})`),
      time: '15 minutes',
      why: `Stablecoin programs weight balances and mint-or-redeem volume from unique addresses.`,
      usd: c.gas.tx * 2 + fee,
    },
    upkeep: {
      phase: 'before',
      text: `Each week, redeem ${dollars(weekly)} of the stablecoin to USDC and mint it back, keeping the balance in weekly snapshots.`,
      cost: `${gasLine(c.chain, 2)} a week for ${c.weeks} weeks (${money(weeksCost)} in all)`,
      time: `${c.weeks * 10} minutes, 10 a week`,
      why: `Mint-and-redeem volume from one address is what the program averages, not a flat deposit.`,
      usd: weeksCost,
    },
    after: {
      phase: 'after',
      text: `Provide the airdrop's stablecoin as liquidity in ${c.p.name}'s pool or stake it in the stability module and vote once.`,
      cost: gasLine(c.chain, 2),
      time: '20 minutes',
      why: `Pool liquidity and a stability-module stake are the post-launch balances a stable token rewards.`,
      usd: c.gas.tx * 2,
    },
  };
}

/** Tokenised treasuries: mint the receipt, compound the yield, keep the balance. */
function rwaBody(c: PlanCtx): PlanBody {
  const fee = c.capital * 0.001;
  const weeksCost = c.gas.tx * 2 * c.weeks;
  return {
    verb: 'mint T-bill receipt',
    open: {
      phase: 'before',
      text: `Mint ${dollars(c.capital)} USDC into ${c.p.name}'s tokenised T-bill product on ${c.chain}, keep the receipt token, and hold ${c.hold} days.`,
      cost: gasLine(c.chain, 2, `${money(fee)} issuance fee (0.1% of ${dollars(c.capital)})`),
      time: '15 minutes',
      why: `RWA allocations weight receipt-token balances and how long they sit in the wallet.`,
      usd: c.gas.tx * 2 + fee,
    },
    upkeep: {
      phase: 'before',
      text: `Each week, claim the T-bill yield, swap it back to USDC and mint again so the receipt balance compounds.`,
      cost: `${gasLine(c.chain, 3)} a week for ${c.weeks} weeks (${money(c.gas.tx * 3 * c.weeks)} in all)`,
      time: `${c.weeks * 10} minutes, 10 a week`,
      why: `A compounding receipt shows a growing balance in every weekly snapshot, not a flat deposit.`,
      usd: c.gas.tx * 3 * c.weeks,
    },
    after: {
      phase: 'after',
      text: `Move the airdrop into ${c.p.name}'s tokenised treasury vault and vote once on the next maturity.`,
      cost: gasLine(c.chain, 2),
      time: '20 minutes',
      why: `Treasury-vault deposits and a maturity vote are the post-launch actions the token's program measures.`,
      usd: c.gas.tx * 2,
    },
  };
}

/** Prediction markets: buy a priced share, roll half of it weekly, keep the position live. */
function predictionBody(c: PlanCtx): PlanBody {
  const fee = c.capital * 0.02;
  const weeksCost = c.gas.tx * 2 * c.weeks;
  return {
    verb: 'buy YES shares',
    open: {
      phase: 'before',
      text: `Buy ${dollars(c.capital)} of YES shares in one liquid market on ${c.p.name} on ${c.chain} at a price between 0.40 and 0.60, and hold for ${c.hold} days.`,
      cost: gasLine(c.chain, 2, `${money(fee)} trading fee (2% of ${dollars(c.capital)})`),
      time: '15 minutes',
      why: `Prediction programs weight traded volume and open interest, and a priced position counts in both.`,
      usd: c.gas.tx * 2 + fee,
    },
    upkeep: {
      phase: 'before',
      text: `Each week, close half the position and reopen it at the current price so the volume stays current.`,
      cost: `${gasLine(c.chain, 2)} a week for ${c.weeks} weeks (${money(weeksCost)} in all)`,
      time: `${c.weeks * 10} minutes, 10 a week`,
      why: `Two-sided trading each week is the volume column the program averages.`,
      usd: weeksCost,
    },
    after: {
      phase: 'after',
      text: `Provide the airdrop as liquidity in ${c.p.name}'s market-making pool and vote once on a market listing.`,
      cost: gasLine(c.chain, 2),
      time: '20 minutes',
      why: `Market-making liquidity and a listing vote are the post-launch actions a prediction token rewards.`,
      usd: c.gas.tx * 2,
    },
  };
}

/** Insurance: buy cover, renew it before expiry, keep the policy and the underwriting stake. */
function insuranceBody(c: PlanCtx): PlanBody {
  const premium = c.capital * 0.02;
  const weeksCost = c.gas.tx * c.weeks;
  return {
    verb: 'buy cover',
    open: {
      phase: 'before',
      text: `Buy ${dollars(c.capital)} of cover for ${c.hold} days on ${c.p.name}'s ${c.chain} market, naming the covered asset and the limit in the policy.`,
      cost: gasLine(c.chain, 2, `${money(premium)} premium (2% of ${dollars(c.capital)})`),
      time: '15 minutes',
      why: `Insurance programs weight premium paid and cover held, not deposits.`,
      usd: c.gas.tx * 2 + premium,
    },
    upkeep: {
      phase: 'before',
      text: `Each week, check the policy's remaining term and renew it a week before expiry.`,
      cost: `${gasLine(c.chain, 1)} a week for ${c.weeks} weeks (${money(weeksCost)} in all)`,
      time: `${c.weeks * 5} minutes, 5 a week`,
      why: `Continuous cover is the balance the program records; a lapsed policy drops out of the snapshot.`,
      usd: weeksCost,
    },
    after: {
      phase: 'after',
      text: `Stake the airdrop in ${c.p.name}'s underwriting pool and vote once on a claim.`,
      cost: gasLine(c.chain, 2),
      time: '20 minutes',
      why: `Underwriting stake and a claim vote are the post-launch positions insurance tokens reward.`,
      usd: c.gas.tx * 2,
    },
  };
}

/** OTC desks: settle one real order, repeat it weekly, keep the settlement receipt. */
function otcBody(c: PlanCtx): PlanBody {
  const fee = c.capital * 0.001;
  const weekly = Math.max(10, Math.round(c.capital * 0.1));
  const weeklyFee = weekly * 0.001;
  const weeksCost = c.gas.tx * 2 * c.weeks + weeklyFee * c.weeks;
  return {
    verb: 'fill one OTC order',
    open: {
      phase: 'before',
      text: `Fill one ${dollars(c.capital)} USDC order through ${c.p.name}'s OTC desk on ${c.chain} and keep the settlement receipt.`,
      cost: gasLine(c.chain, 2, `${money(fee)} desk fee (0.1% of ${dollars(c.capital)})`),
      time: '20 minutes',
      why: `OTC programs weight settled notional and repeat counterparties, which the receipt records.`,
      usd: c.gas.tx * 2 + fee,
    },
    upkeep: {
      phase: 'before',
      text: `Each week, fill one ${dollars(weekly)} USDC order through the desk so the address shows repeat volume.`,
      cost: `${gasLine(c.chain, 2)} plus ${money(weeklyFee)} desk fee a week for ${c.weeks} weeks (${money(weeksCost)} in all)`,
      time: `${c.weeks * 10} minutes, 10 a week`,
      why: `Repeat settled orders are the column the program averages after the first trade.`,
      usd: weeksCost,
    },
    after: {
      phase: 'after',
      text: `Stake the airdrop in the desk's governance vault and vote once on a settlement rule.`,
      cost: gasLine(c.chain, 2),
      time: '15 minutes',
      why: `A governance stake and vote keep the trading wallet in the token's own rounds.`,
      usd: c.gas.tx * 2,
    },
  };
}

/** Everything else: one real position in the protocol's own product, matched to what the category sells. */
function appBody(c: PlanCtx): PlanBody {
  const category = (c.p.category ?? '').toLowerCase();
  const name = (c.p.name ?? '').toLowerCase();
  const weekly = Math.max(10, Math.round(c.capital / 10));
  if (category === 'chain') {
    const half = c.capital / 2;
    return {
      verb: 'swap + stake gas',
      open: {
        phase: 'before',
        text: `Swap ${dollars(half)} USDC into ${c.native} and stake it with one validator through ${c.p.name} on ${c.chain}, keeping the other ${dollars(half)} as USDC in the same wallet.`,
        cost: gasLine(c.chain, 3),
        time: '25 minutes',
        why: `Chain programs weight bridged TVL and staked balance, so both the deposit and the stake count.`,
        usd: c.gas.tx * 3,
      },
      upkeep: {
        phase: 'before',
        text: `Each week, claim the staking rewards and restake them with the same validator.`,
        cost: `${gasLine(c.chain, 1)} a week for ${c.weeks} weeks (${money(c.gas.tx * c.weeks)} in all)`,
        time: `${c.weeks * 5} minutes, 5 a week`,
        why: `A growing staked balance is what the chain's weekly snapshot reads.`,
        usd: c.gas.tx * c.weeks,
      },
      after: {
        phase: 'after',
        text: `Stake the airdrop with the same validator or deposit it in the chain's governance vault and vote once.`,
        cost: gasLine(c.chain, 2),
        time: '20 minutes',
        why: `Validator stake and a governance vote are the post-launch balances a chain token rewards.`,
        usd: c.gas.tx * 2,
      },
    };
  }
  if (/ai|agent|inference/.test(category)) {
    return {
      verb: 'pay for inference',
      open: {
        phase: 'before',
        text: `Pay ${dollars(c.capital)} USDC for inference or agent credits through ${c.p.name}'s contract on ${c.chain} and keep the on-chain usage receipt.`,
        cost: gasLine(c.chain, 2),
        time: '15 minutes',
        why: `AI programs weight paid usage and on-chain receipts, not a passive balance.`,
        usd: c.gas.tx * 2,
      },
      upkeep: {
        phase: 'before',
        text: `Each week, spend $10 of the credit on one call so the usage record stays current.`,
        cost: `${gasLine(c.chain, 1)} a week for ${c.weeks} weeks (${money(c.gas.tx * c.weeks)} in all)`,
        time: `${c.weeks * 5} minutes, 5 a week`,
        why: `Repeat paid calls are the usage the allocation formula averages.`,
        usd: c.gas.tx * c.weeks,
      },
      after: {
        phase: 'after',
        text: `Lock the airdrop for API credits or stake it in the agent registry and keep using the app.`,
        cost: gasLine(c.chain, 2),
        time: '15 minutes',
        why: `Locked credits and a live API key keep the wallet in the token's usage cohort.`,
        usd: c.gas.tx * 2,
      },
    };
  }
  if (/payment|card/.test(category)) {
    const onBitcoin = c.chain === 'Bitcoin';
    const asset = onBitcoin ? 'BTC' : 'USDC';
    const fee = c.capital * (onBitcoin ? 0.001 : 0.005);
    const feeText = onBitcoin ? '0.1% routing fee' : '0.5% payment fee';
    return {
      verb: 'route a payment',
      open: {
        phase: 'before',
        text: `Send ${dollars(c.capital)} of ${asset} through ${c.p.name}'s payment rail on ${c.chain} and keep the receipt for the transaction history.`,
        cost: gasLine(c.chain, 2, `${money(fee)} (${feeText} on ${dollars(c.capital)})`),
        time: '15 minutes',
        why: `Payment programs weight routed volume and repeat users, which the receipt records.`,
        usd: c.gas.tx * 2 + fee,
      },
      upkeep: {
        phase: 'before',
        text: `Each week, route $20 of a real payment through ${c.p.name} so the address shows repeat volume.`,
        cost: `${gasLine(c.chain, 1)} a week for ${c.weeks} weeks (${money(c.gas.tx * c.weeks)} in all)`,
        time: `${c.weeks * 5} minutes, 5 a week`,
        why: `Repeat payment volume is the cohort the program counts, not a single large transfer.`,
        usd: c.gas.tx * c.weeks,
      },
      after: {
        phase: 'after',
        text: `Keep routing payments through ${c.p.name} and hold the airdrop in the same wallet.`,
        cost: gasLine(c.chain, 1),
        time: '10 minutes',
        why: `The same wallet's payment history is what the token's first user snapshot reads.`,
        usd: c.gas.tx,
      },
    };
  }
  if (/privacy/.test(category)) {
    const fee = c.capital * 0.003;
    return {
      verb: 'shield a transfer',
      open: {
        phase: 'before',
        text: `Shield ${dollars(c.capital)} USDC through ${c.p.name} on ${c.chain}, make one private transfer, and withdraw it again so both sides are recorded.`,
        cost: gasLine(c.chain, 4, `${money(fee)} shielding fee (0.3% of ${dollars(c.capital)})`),
        time: '25 minutes',
        why: `Privacy programs weight shielded volume and transfer count, so a full shield-and-withdraw cycle counts twice.`,
        usd: c.gas.tx * 4 + fee,
      },
      upkeep: {
        phase: 'before',
        text: `Each week, make one small private transfer so the shielded balance stays active.`,
        cost: `${gasLine(c.chain, 2)} a week for ${c.weeks} weeks (${money(c.gas.tx * 2 * c.weeks)} in all)`,
        time: `${c.weeks * 10} minutes, 10 a week`,
        why: `Weekly shielded transfers keep the address in the active cohort the program averages.`,
        usd: c.gas.tx * 2 * c.weeks,
      },
      after: {
        phase: 'after',
        text: `Keep the shielded balance and stake the airdrop in the protocol's privacy pool.`,
        cost: gasLine(c.chain, 2),
        time: '15 minutes',
        why: `A staked private balance is the post-launch position privacy tokens reward.`,
        usd: c.gas.tx * 2,
      },
    };
  }
  if (/launch/.test(category) || /launchpad/.test(name)) {
    return {
      verb: 'join one sale',
      open: {
        phase: 'before',
        text: `Deposit ${dollars(c.capital)} USDC into one open sale on ${c.p.name} on ${c.chain} and keep the allocation through the vesting start.`,
        cost: gasLine(c.chain, 2),
        time: '15 minutes',
        why: `Launchpads weight committed capital and the number of sales joined.`,
        usd: c.gas.tx * 2,
      },
      upkeep: {
        phase: 'before',
        text: `Each week, commit $25 to one new sale on ${c.p.name} so the address has repeat participation.`,
        cost: `${gasLine(c.chain, 1)} a week for ${c.weeks} weeks (${money(c.gas.tx * c.weeks)} in all)`,
        time: `${c.weeks * 5} minutes, 5 a week`,
        why: `Repeat participation is the column launchpad allocations weight after committed capital.`,
        usd: c.gas.tx * c.weeks,
      },
      after: {
        phase: 'after',
        text: `Stake the airdrop in the launchpad's staking pool and vote on one listing.`,
        cost: gasLine(c.chain, 2),
        time: '15 minutes',
        why: `Staked launchpad tokens and a listing vote keep the wallet in the token's own rounds.`,
        usd: c.gas.tx * 2,
      },
    };
  }
  return {
    verb: 'run one tx',
    open: {
      phase: 'before',
      text: `Run ${dollars(c.capital)} USDC through ${c.p.name}'s main product on ${c.chain} in one transaction and keep the receipt in the wallet ${c.hold} days.`,
      cost: gasLine(c.chain, 2),
      time: '15 minutes',
      why: `The program reads one real position from this address, and a funded, dated transaction is what it counts.`,
      usd: c.gas.tx * 2,
    },
    upkeep: {
      phase: 'before',
      text: `Each week, make one more ${dollars(weekly)} USDC transaction through ${c.p.name} so the address stays active.`,
      cost: `${gasLine(c.chain, 1)} a week for ${c.weeks} weeks (${money(c.gas.tx * c.weeks)} in all)`,
      time: `${c.weeks * 5} minutes, 5 a week`,
      why: `Weekly activity at a steady size is what an allocation snapshot can measure.`,
      usd: c.gas.tx * c.weeks,
    },
    after: {
      phase: 'after',
      text: `Move the airdrop into ${c.p.name}'s token pool and stake it, then vote once.`,
      cost: gasLine(c.chain, 2),
      time: '20 minutes',
      why: `Token-pool staking and a vote are the post-launch footprint the program rewards.`,
      usd: c.gas.tx * 2,
    },
  };
}

/**
 * A protocol's farm plan, derived only from its own record: category picks the venue and the action,
 * chains pick the gas and the pair, TVL picks the capital and the fee tier, age picks the hold and
 * whether a weekly upkeep step belongs, and 7-day growth splits the entry. No protocol name is
 * hand-written into a plan.
 */
/** A signed USD amount, for a net that can be negative: +$177 or -$260. */
function signedMoney(n: number): string {
  return `${n < 0 ? '-' : '+'}${money(Math.abs(n))}`;
}

/** The whole minutes a step's time string names, so the plan carries a number as well as prose. */
function minutesOf(time: string): number {
  const found = /(\d+)\s*minute/i.exec(time);
  return found === null ? 15 : Number(found[1]);
}

/**
 * A protocol's farm plan, derived only from its own record: category picks the venue and the action,
 * chains pick the gas and the pair, TVL picks the capital and the fee tier, age picks the hold and
 * whether a weekly upkeep step belongs, and 7-day growth splits the entry. No protocol name is
 * hand-written into a plan. The verdict is arithmetic, not a slogan:
 *
 *   net = airdrop_share x implied - capital - gas
 */
export function farmPlan(
  p: SnapshotProtocol,
  age: number | null,
  implied: number,
  farm: FarmEconomics,
): { steps: FarmStep[]; meta: FarmMeta } {
  const chain = chainOf(p);
  const capital = capitalFor(p);
  const hold = holdDaysFor(age);
  const ctx: PlanCtx = {
    p,
    chain,
    capital,
    hold,
    weeks: Math.max(1, Math.ceil(hold / 7)),
    trend: finite(p.change_7d, 0),
    gas: gasProfile(chain),
    native: nativeOf(chain),
    pair: pairOf(chain),
  };
  const body = planBody(ctx);
  const drafts: Draft[] = [fundingStep(ctx), body.open];
  // A weekly step is worth its gas only on a young protocol and a cheap chain: never churn 20% of
  // the capital through fees just to fill a template.
  if ((age === null || age < 365) && body.upkeep.usd <= capital * 0.2) drafts.push(body.upkeep);
  drafts.push(body.after);
  const steps: FarmStep[] = drafts.map((d) => ({
    text: d.text,
    cost: d.cost,
    cost_usd: Math.round(d.usd * 100) / 100,
    time: d.time,
    time_minutes: minutesOf(d.time),
    why: d.why,
    phase: d.phase,
  }));
  const upfront = drafts.filter((d) => d.phase === 'before').reduce((n, d) => n + d.usd, 0);
  const gross = implied * farm.airdrop_share;
  const cost = capital + upfront;
  const net = gross - cost;
  const breakeven = farm.airdrop_share > 0 ? cost / farm.airdrop_share : 0;
  const verdict: FarmMeta['verdict'] = net >= cost * farm.farm_return ? 'FARM' : net >= 0 ? 'THIN' : 'SKIP';
  const summary =
    verdict === 'FARM'
      ? `${verdict} · ${body.verb} · net ${signedMoney(net)}`
      : verdict === 'THIN'
        ? `THIN · pays from ${money(breakeven)} · net ${signedMoney(net)}`
        : `SKIP · never beats a T-bill; pays from ${money(breakeven)}`;
  const meta: FarmMeta = {
    capital_usd: capital,
    hold_days: hold,
    gas: money(upfront),
    cost_usd: Math.round(upfront * 100) / 100,
    steps: steps.length,
    verdict,
    gross_usd: Math.round(gross * 100) / 100,
    net_usd: Math.round(net * 100) / 100,
    breakeven_usd: Math.round(breakeven),
    summary,
  };
  return { steps, meta };
}

/** Every protocol whose record carries a token, strongest market cap first. */
export function liveRows(snapshot: Snapshot): LiveRow[] {
  return snapshot.protocols
    .filter(carriesToken)
    .sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0) || b.tvl_usd - a.tvl_usd)
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      change_7d: p.change_7d,
      mcap_usd: p.mcap_usd,
      listed_at: p.listed_at,
      age_days: ageDays(snapshot.as_of, p.listed_at),
      gecko_id: p.gecko_id,
      symbol: p.symbol,
    }));
}

/** A board row in the compact form the static page reads. */
function radarRow(row: BoardRow, snapshot: Snapshot, farm: FarmEconomics): RadarRow {
  const p = snapshot.protocols.find((x) => x.slug === row.slug);
  const plan = p === undefined ? null : farmPlan(p, row.age_days, row.implied_value_usd, farm);
  return {
    rank: row.rank,
    slug: row.slug,
    name: row.name,
    category: row.category,
    chains: row.chains,
    tvl_usd: row.tvl_usd,
    change_7d: row.change_7d,
    listed_at: row.listed_at,
    age_days: row.age_days,
    implied_value_usd: row.implied_value_usd,
    implied_low_usd: row.implied_low_usd,
    implied_high_usd: row.implied_high_usd,
    model: row.model,
    watchlist: snapshot.watchlist.includes(row.slug),
    below_floor: row.tvl_usd < snapshot.floor_usd,
    farm: plan === null ? [] : plan.steps,
    farm_steps: row.farm_steps,
    farm_meta:
      plan === null
        ? {
            capital_usd: 0,
            hold_days: 0,
            gas: '$0.00',
            cost_usd: 0,
            steps: 0,
            verdict: 'SKIP' as const,
            gross_usd: 0,
            net_usd: 0,
            breakeven_usd: 0,
            summary: 'no plan',
          }
        : plan.meta,
  };
}

/** The whole dataset the page renders, from one snapshot: the fit happens here, once per run. */
export function buildRadar(snapshot: Snapshot): { board: BoardRow[]; radar: RadarData } {
  const fit = fitCurve(snapshot);
  const model: ModelConstants = {
    growth_clamp: 0.3,
    growth_weeks: 2,
    seasoning_young: 0.8,
    seasoning_days: 1095,
    unknown_age_days: 365,
    curve: fit.curve,
    cleaning: fit.cleaning,
    validation: fit.validation,
    farm: FARM_ECONOMICS,
  };
  const board = buildBoard(snapshot, model);
  const live = liveRows(snapshot);
  const early = board.filter((r) => !snapshot.watchlist.includes(r.slug)).length;
  const belowFloor = board.filter((r) => r.tvl_usd < snapshot.floor_usd).length;
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model,
    model_version: MODEL_VERSION,
    protocols_size: snapshot.protocols.length,
    watchlist_size: snapshot.watchlist.length,
    board_size: board.length,
    early_size: early,
    below_floor_size: belowFloor,
    live_size: live.length,
    rows: board.map((r) => radarRow(r, snapshot, model.farm)),
    live,
  };
  return { board, radar };
}

/** The snapshot out of a file's text, refused unless it has the shape the model scores. */
export function parseSnapshot(text: string): Snapshot {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new SnapshotError('snapshot.json is not JSON');
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new SnapshotError('snapshot.json is not a JSON object');
  const o = raw as Record<string, unknown>;
  if (typeof o.as_of !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(o.as_of)) throw new SnapshotError('snapshot.json has no as_of date');
  if (typeof o.source !== 'string') throw new SnapshotError('snapshot.json has no source');
  if (typeof o.floor_usd !== 'number' || !Number.isSafeInteger(o.floor_usd) || o.floor_usd <= 0) throw new SnapshotError('snapshot.json has no floor_usd');
  if (!Array.isArray(o.protocols)) throw new SnapshotError('snapshot.json has no protocols array');
  if (!Array.isArray(o.watchlist) || o.watchlist.some((s) => typeof s !== 'string')) throw new SnapshotError('snapshot.json has no watchlist of slugs');
  const protocols = o.protocols.map((v, i) => {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new SnapshotError(`snapshot.json's protocol ${i} is not an object`);
    const p = v as Record<string, unknown>;
    if (typeof p.slug !== 'string' || typeof p.name !== 'string' || typeof p.tvl_usd !== 'number' || !Number.isFinite(p.tvl_usd)) {
      throw new SnapshotError(`snapshot.json's protocol ${i} lacks a slug, a name or a TVL`);
    }
    return {
      slug: p.slug,
      name: p.name,
      category: typeof p.category === 'string' ? p.category : null,
      chains: Array.isArray(p.chains) ? p.chains.filter((c): c is string => typeof c === 'string') : [],
      tvl_usd: p.tvl_usd,
      change_7d: typeof p.change_7d === 'number' && Number.isFinite(p.change_7d) ? p.change_7d : null,
      mcap_usd: typeof p.mcap_usd === 'number' && Number.isFinite(p.mcap_usd) ? p.mcap_usd : null,
      listed_at: typeof p.listed_at === 'string' ? p.listed_at : null,
      gecko_id: typeof p.gecko_id === 'string' ? p.gecko_id : null,
      symbol: typeof p.symbol === 'string' ? p.symbol : null,
    };
  });
  return {
    as_of: o.as_of,
    source: o.source,
    floor_usd: o.floor_usd,
    protocols,
    watchlist: o.watchlist as string[],
  };
}

/** Why a board is not one the gate will take, or null. */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  if (board.length < 100 || board.length > 4000) return `the board holds ${board.length} rows, not 100 to 4,000`;
  const slugs = new Set(board.map((r) => r.slug));
  const missing = snapshot.watchlist.filter((s) => !slugs.has(s));
  if (missing.length > 0) return `the board misses ${missing.length} watchlist slug${missing.length === 1 ? '' : 's'}: ${missing.slice(0, 5).join(', ')}`;
  if (slugs.size !== board.length) return 'a slug appears twice on the board';
  for (let i = 0; i < board.length; i++) {
    if (board[i]!.rank !== i + 1) return `rank ${i + 1} is ${board[i]!.rank}`;
  }
  for (let i = 1; i < board.length; i++) {
    if (board[i]!.implied_value_usd > board[i - 1]!.implied_value_usd) return `row ${i + 1} outranks row ${i} on implied value`;
  }
  if (board.length >= 2 && board[0]!.implied_value_usd === board[board.length - 1]!.implied_value_usd) {
    return `all ${board.length} rows share the same implied value`;
  }
  for (const r of board) {
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0) return `${r.slug} has implied value ${r.implied_value_usd}`;
    if (r.implied_value_usd > 100_000_000_000_000) return `${r.slug} has an implied value past the gate's cap`;
    if (!Number.isSafeInteger(r.implied_low_usd) || !Number.isSafeInteger(r.implied_high_usd)) return `${r.slug} has a band that is not whole dollars`;
    if (r.implied_low_usd > r.implied_value_usd || r.implied_high_usd < r.implied_value_usd) return `${r.slug} has a blind band that misses its point estimate`;
    if (r.farm_steps.length < 3 || r.farm_steps.length > 12) return `${r.slug} has ${r.farm_steps.length} farm steps`;
    for (const s of r.farm_steps) if (s.length < 20 || s.length > 600) return `${r.slug} has a farm step of ${s.length} characters`;
  }
  return null;
}

/** The page's whole dataset as one script: no fetch, no network. */
export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}
