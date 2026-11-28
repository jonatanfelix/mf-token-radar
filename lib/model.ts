// Token Radar's model: one frozen protocol snapshot in, one ranked radar out.
//
// The board is the snapshot's launch candidates: every protocol on the watchlist, plus every
// protocol below the floor that records no token and is not a wrapped, staked, bridged or versioned
// product of a token that already trades. The ranking is the same arithmetic for every row:
//
//   base      = tvl_usd x 0.35                       the peer multiple of a young protocol's TVL
//   momentum  = clamp(1 + change_7d/100 x 0.6,       the 7-day move, damped and bounded
//                       0.55, 1.85)
//   age       = as_of - listed_at, or 365 days       how long it has run with no token
//   maturity  = 1.10 - 0.65 x min(age, 1460)/1460    the peer multiple shrinks with maturity
//   implied   = max(1, round(base x momentum x maturity))
//
// Nothing is special-cased by name. `token_status` comes from the record (mcap, gecko_id and symbol
// all null), and protocols that already trade are set aside with the market's own market cap: a
// pricing fact, never a model claim. Every farm plan is generated from the protocol's own category,
// chains, TVL and age.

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

/** Every constant in the value model, stated on the page and written beside every row. */
export interface ModelConstants {
  /** The peer multiple applied to TVL before momentum and maturity. */
  base_multiple: number;
  /** Momentum added per 1% of seven-day TVL growth. */
  momentum_weight: number;
  /** The lowest momentum multiplier (a -75% week). */
  momentum_floor: number;
  /** The highest momentum multiplier. */
  momentum_cap: number;
  /** The multiple for a brand-new listing, before maturity decay. */
  maturity_young: number;
  /** The multiple for a protocol 1,460 days old (or older). */
  maturity_old: number;
  /** The age at which maturity decay stops: four years. */
  maturity_days: number;
  /** The age assumed when the snapshot has no listed_at date. */
  unknown_age_days: number;
}

export const MODEL: ModelConstants = {
  base_multiple: 0.35,
  momentum_weight: 0.6,
  momentum_floor: 0.55,
  momentum_cap: 1.85,
  maturity_young: 1.1,
  maturity_old: 0.45,
  maturity_days: 1460,
  unknown_age_days: 365,
};

/** The model's version label, quoted by the page and the dossier. */
export const MODEL_VERSION = 'radar-2';

/** A farm step: what to do, what it costs and how long it takes. */
export interface FarmStep {
  text: string;
  cost: string;
  time: string;
}

/** The plan's bottom line, derived from the same facts as its steps. */
export interface FarmMeta {
  capital_usd: number;
  hold_days: number;
  gas: string;
  steps: number;
}

/** The complete model working for one row. */
export interface RowModel {
  base_multiple: number;
  growth_pct: number;
  momentum_multiplier: number;
  maturity_multiplier: number;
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
  model: RowModel;
  farm_steps: string[];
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

/** The complete value calculation for one protocol. */
export function valueOf(protocol: SnapshotProtocol, asOf: string, model: ModelConstants = MODEL): {
  implied: number;
  growthPct: number;
  momentum: number;
  maturity: number;
  multiple: number;
  age: number | null;
  ageUsed: number;
  ageAssumed: boolean;
} {
  const age = ageDays(asOf, protocol.listed_at);
  const growthPct = finite(protocol.change_7d, 0);
  const momentum = Math.min(
    model.momentum_cap,
    Math.max(model.momentum_floor, 1 + (growthPct / 100) * model.momentum_weight),
  );
  const ageUsed = age ?? model.unknown_age_days;
  const maturity =
    model.maturity_young -
    (model.maturity_young - model.maturity_old) *
      (Math.min(Math.max(ageUsed, 0), model.maturity_days) / model.maturity_days);
  const multiple = model.base_multiple * momentum * maturity;
  const implied = Math.max(1, Math.round(protocol.tvl_usd * multiple));
  return { implied, growthPct, momentum, maturity, multiple, age, ageUsed, ageAssumed: age === null };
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

/** The ranked board: the watchlist plus every launch candidate below it, strongest first. */
export function buildBoard(snapshot: Snapshot, model: ModelConstants = MODEL): BoardRow[] {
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
  return scored.map(({ p, v }, i) => ({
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
    token_status: 'pre-token',
    age_days: v.age,
    implied_value_usd: v.implied,
    model: {
      base_multiple: model.base_multiple,
      growth_pct: round4(v.growthPct),
      momentum_multiplier: round4(v.momentum),
      maturity_multiplier: round4(v.maturity),
      multiple: round4(v.multiple),
      age_days: v.age,
      age_used: v.ageUsed,
      age_assumed: v.ageAssumed,
    },
    farm_steps: farmSteps(p, v.age).map(stepText),
  }));
}

/** A step as one sentence with its cost and time: within the gate's 20..600 characters. */
export function stepText(step: FarmStep): string {
  let s = `${step.text} Cost: ${step.cost}. Time: ${step.time}.`;
  if (s.length > 600) s = `${s.slice(0, 596)}...`;
  if (s.length < 20) s = `${s} Hold the position and check the protocol's own page.`;
  return s;
}

/** The first chain a protocol names, or a neutral phrase. */
function chainOf(p: SnapshotProtocol): string {
  return p.chains.length > 0 ? p.chains[0]! : 'its main chain';
}

/** The protocol's chain footprint in a few words: the main chain and how many chains it counts. */
function chainLabel(p: SnapshotProtocol): string {
  const first = chainOf(p);
  return p.chains.length > 1 ? `${first}, one of ${p.chains.length} chains it counts` : first;
}

/** Gas band by the chain the position lives on: a chain fact, not a protocol name. */
function gasFor(chain: string): string {
  if (chain === 'Ethereum') return '$8 to $20';
  if (chain === 'Bitcoin') return '$2 to $6';
  if (chain === 'Solana' || chain === 'Sui' || chain === 'Aptos') return 'under $0.25';
  if (chain === 'Base' || chain === 'Arbitrum' || chain === 'Optimism' || chain === 'Polygon' || chain === 'BNB Chain' || chain === 'Avalanche' || chain === 'Tron' || chain === 'TON') return 'under $1';
  return '$1 to $3';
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

/** The category's first concrete action, in words a farmer can follow. */
function actionFor(p: SnapshotProtocol, capital: number, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  if (c.includes('curator') || c.includes('allocator')) {
    return `Deposit $${capital} into one of ${name}'s vaults on ${chain}, keep the vault shares, and leave them in place.`;
  }
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) {
    return `Supply $${capital} of USDC to ${name} on ${chain}, borrow a small amount against it, and keep both positions open.`;
  }
  if (c.includes('dex') || c.includes('yield') || c.includes('farm') || c.includes('liquidity')) {
    return `Provide $${capital} of liquidity to ${name}'s deepest pool on ${chain} and keep the position open.`;
  }
  if (c.includes('staking') || c.includes('restak')) {
    return `Stake $${capital} of ${chain}'s staking asset through ${name} and keep the receipt token.`;
  }
  if (c.includes('rwa') || c.includes('stable') || c.includes('index')) {
    return `Mint or deposit $${capital} of the protocol's yield asset through ${name} on ${chain} and hold it.`;
  }
  if (c.includes('basis') || c.includes('derivative') || c.includes('perpetual') || c.includes('option')) {
    return `Deposit $${capital} of USDC as margin with ${name} on ${chain} and open one small hedged position.`;
  }
  if (c.includes('insurance')) {
    return `Buy $${capital} of cover from ${name} on ${chain} and keep the policy active.`;
  }
  if (c.includes('payment') || c.includes('card')) {
    return `Move $${capital} of USDC through ${name} on ${chain} and keep the transaction history.`;
  }
  if (c.includes('chain') || c.includes('governance') || c.includes('stake pool')) {
    return `Bridge or deposit $${capital} of USDC into ${name} on ${chain} and keep using its app.`;
  }
  return `Deposit $${capital} of USDC into ${name} on ${chain} and keep the position open.`;
}

/** The weekly qualifying action the category rewards. */
function cadenceFor(p: SnapshotProtocol, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) {
    return `Each week, borrow a little more against the position, repay part of it, or vote, on ${chain}.`;
  }
  if (c.includes('dex') || c.includes('yield') || c.includes('farm') || c.includes('liquidity')) {
    return `Each week, rebalance or add a little liquidity on ${chain} so the position stays active.`;
  }
  return `Each week, make one qualifying deposit, swap, borrow or vote on ${chain}.`;
}

/**
 * A protocol's six-step farm plan, derived only from its own record: category picks the action and
 * cadence, chains pick the gas and the venue, TVL picks the capital, and age picks the hold. No
 * protocol name is hand-written into a plan.
 */
export function farmSteps(p: SnapshotProtocol, age: number | null): FarmStep[] {
  const chain = chainOf(p);
  const chains = chainLabel(p);
  const capital = capitalFor(p);
  const hold = holdDaysFor(age);
  const gas = gasFor(chain);
  const action = actionFor(p, capital, chain);
  const cadence = cadenceFor(p, chain);
  return [
    {
      text: `Use a fresh wallet that holds only the funds you plan to farm, and keep its seed phrase offline.`,
      cost: `${gas} of gas for the first transaction`,
      time: '5 minutes',
    },
    {
      text: action,
      cost: `$${capital} of capital plus ${gas} of gas`,
      time: '15 minutes to set up',
    },
    {
      text: cadence,
      cost: `${gas} of gas a week`,
      time: '10 minutes a week',
    },
    {
      text: `Hold the position for at least ${hold} days, across at least two weekly snapshots, on ${chains}.`,
      cost: `the $${capital} stays in the position`,
      time: `${hold} days`,
    },
    {
      text: `Open ${p.name}'s own rewards or points page before withdrawing and claim only from the link it publishes.`,
      cost: 'no fee to check; never pay to claim',
      time: '10 minutes',
    },
    {
      text: `Log the wallet, the dates and every transaction so the position can be repeated or unwound.`,
      cost: 'nothing but the log',
      time: '5 minutes',
    },
  ];
}

/** The plan's summary line: capital, hold, gas band and step count, from the same facts as the steps. */
export function farmMeta(p: SnapshotProtocol, age: number | null): FarmMeta {
  return { capital_usd: capitalFor(p), hold_days: holdDaysFor(age), gas: gasFor(chainOf(p)), steps: 6 };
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
function radarRow(row: BoardRow, snapshot: Snapshot): RadarRow {
  const p = snapshot.protocols.find((x) => x.slug === row.slug);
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
    model: row.model,
    watchlist: snapshot.watchlist.includes(row.slug),
    below_floor: row.tvl_usd < snapshot.floor_usd,
    farm: p === undefined ? [] : farmSteps(p, row.age_days),
    farm_steps: row.farm_steps,
    farm_meta: p === undefined ? { capital_usd: 0, hold_days: 0, gas: 'n/a', steps: 0 } : farmMeta(p, row.age_days),
  };
}

/** The whole dataset the page renders, from one snapshot. */
export function buildRadar(snapshot: Snapshot, model: ModelConstants = MODEL): { board: BoardRow[]; radar: RadarData } {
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
    rows: board.map((r) => radarRow(r, snapshot)),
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
  if (board.length === 0) return 'the board is empty';
  const slugs = new Set(board.map((r) => r.slug));
  const missing = snapshot.watchlist.filter((s) => !slugs.has(s));
  if (missing.length > 0) return `the board misses ${missing.length} watchlist slug${missing.length === 1 ? '' : 's'}: ${missing.slice(0, 5).join(', ')}`;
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
    if (r.farm_steps.length < 3 || r.farm_steps.length > 12) return `${r.slug} has ${r.farm_steps.length} farm steps`;
    for (const s of r.farm_steps) if (s.length < 20 || s.length > 600) return `${r.slug} has a farm step of ${s.length} characters`;
  }
  return null;
}

/** The page's whole dataset as one script: no fetch, no network. */
export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}
