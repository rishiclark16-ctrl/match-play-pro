/**
 * Everything a tournament can be set up with beyond format / fee / payouts.
 * Stored as `tournaments.settings` (jsonb); readConfig fills defaults and clamps,
 * so an old row, a newer app's row or a hand-edited row always reads safely.
 */
export type TeamMode = 'none' | 'group' | 'pairs';
export type TeamScoring = 'best_ball' | 'scramble' | 'aggregate';

export interface Contest {
  id: string;
  type: 'ctp' | 'long_drive';
  /** Hole numbers, or every par 3 on the card. */
  holes: number[] | 'par3s';
  /** Prize per hole, in dollars, taken off the top of the pot. */
  prize: number;
  /** Winner's entrant key per hole number. */
  winners: Record<string, string>;
}

export interface FieldEntry { name: string; handicap: number | null }
export interface Pairing { time: string; names: string[] }
export interface FinalResult { key: string; name: string; place: number | null; payout: number }

export interface TournamentConfig {
  /** Share of each player's playing handicap, 0–1 (0.9 = 90%). */
  handicapPct: number;
  /** Highest playing handicap allowed; null = no cap. */
  handicapCap: number | null;
  teams: { mode: TeamMode; scoring: TeamScoring; counts: number; alsoIndividual: boolean };
  /** 1 = one field; 2–4 = flights split by handicap. */
  flights: number;
  tiebreak: 'countback' | 'share';
  /** Skins across the whole field; fee per player goes to a separate skins pot. */
  skins: { fee: number; net: boolean } | null;
  contests: Contest[];
  /** Ryder Cup: two sides, every group plays a match; points 1 / ½ / 0. */
  ryder: { on: boolean; nameA: string; nameB: string; sides: Record<string, 'A' | 'B'> };
  /** League or season this tournament counts toward. */
  series: string | null;
  /** Players and handicaps for pairings (before anyone tees off). */
  field: FieldEntry[];
  pairings: Pairing[];
  /** Final standings, written when the organizer finishes the tournament (for seasons). */
  results: FinalResult[] | null;
}

export const DEFAULT_CONFIG: TournamentConfig = {
  handicapPct: 1,
  handicapCap: null,
  teams: { mode: 'none', scoring: 'best_ball', counts: 1, alsoIndividual: true },
  flights: 1,
  tiebreak: 'countback',
  skins: null,
  contests: [],
  ryder: { on: false, nameA: 'Team A', nameB: 'Team B', sides: {} },
  series: null,
  field: [],
  pairings: [],
  results: null,
};

const num = (v: unknown, lo: number, hi: number, d: number) => {
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d;
};
const str = (v: unknown, max: number, d: string) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : d);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Raw = any;

export function readConfig(raw: Raw): TournamentConfig {
  const r: Raw = raw && typeof raw === 'object' ? raw : {};
  const t: Raw = r.teams ?? {};
  const mode: TeamMode = ['group', 'pairs'].includes(t.mode) ? t.mode : 'none';
  const scoring: TeamScoring = ['scramble', 'aggregate'].includes(t.scoring) ? t.scoring : 'best_ball';
  const contests: Contest[] = Array.isArray(r.contests) ? r.contests.slice(0, 20).flatMap((c: Raw, i: number) => {
    if (!c || !['ctp', 'long_drive'].includes(c.type)) return [];
    const holes = c.holes === 'par3s' ? 'par3s' : Array.isArray(c.holes) ? c.holes.map(Number).filter((h: number) => h >= 1 && h <= 36).slice(0, 18) : [];
    if (holes !== 'par3s' && !holes.length) return [];
    const winners: Record<string, string> = {};
    if (c.winners && typeof c.winners === 'object') for (const [k, v] of Object.entries(c.winners)) if (typeof v === 'string') winners[k] = v.slice(0, 120);
    return [{ id: str(c.id, 40, `c${i}`), type: c.type, holes, prize: num(c.prize, 0, 10000, 0), winners }];
  }) : [];
  const sides: Record<string, 'A' | 'B'> = {};
  if (r.ryder?.sides && typeof r.ryder.sides === 'object') for (const [k, v] of Object.entries(r.ryder.sides)) if (v === 'A' || v === 'B') sides[k] = v;
  return {
    handicapPct: num(r.handicapPct, 0, 1, 1),
    handicapCap: r.handicapCap == null ? null : num(r.handicapCap, 0, 54, 54),
    teams: { mode, scoring, counts: num(t.counts, 1, 4, 1), alsoIndividual: t.alsoIndividual !== false },
    flights: Math.round(num(r.flights, 1, 4, 1)),
    tiebreak: r.tiebreak === 'share' ? 'share' : 'countback',
    skins: r.skins && typeof r.skins === 'object' ? { fee: num(r.skins.fee, 0, 10000, 0), net: r.skins.net !== false } : null,
    contests,
    ryder: { on: !!r.ryder?.on, nameA: str(r.ryder?.nameA, 30, 'Team A'), nameB: str(r.ryder?.nameB, 30, 'Team B'), sides },
    series: typeof r.series === 'string' && r.series.trim() ? r.series.trim().slice(0, 60) : null,
    field: Array.isArray(r.field) ? r.field.slice(0, 200).flatMap((f: Raw) => (f && typeof f.name === 'string' && f.name.trim()
      ? [{ name: f.name.trim().slice(0, 60), handicap: f.handicap == null || f.handicap === '' ? null : num(f.handicap, -10, 54, 0) }] : [])) : [],
    pairings: Array.isArray(r.pairings) ? r.pairings.slice(0, 60).map((p: Raw) => ({ time: str(p?.time, 10, ''), names: Array.isArray(p?.names) ? p.names.filter((n: unknown) => typeof n === 'string').slice(0, 6) : [] })) : [],
    results: Array.isArray(r.results) ? r.results.slice(0, 300).map((x: Raw) => ({ key: String(x.key ?? ''), name: String(x.name ?? ''), place: x.place == null ? null : Number(x.place), payout: Number(x.payout ?? 0) })) : null,
  };
}

/** Dollars set aside for contests (per hole), taken off the top of the main pot. */
export function contestPrizes(config: TournamentConfig, pars: number[]): number {
  return config.contests.reduce((sum, c) => sum + c.prize * contestHoles(c, pars).length, 0);
}

export function contestHoles(c: Contest, pars: number[]): number[] {
  if (c.holes !== 'par3s') return c.holes;
  return pars.flatMap((p, i) => (p === 3 ? [i + 1] : []));
}

/** One line for each setting that isn't the default ("Best ball, 2 count", "2 flights"…). */
export function describeConfig(c: TournamentConfig): string[] {
  const out: string[] = [];
  if (c.ryder.on) out.push(`Ryder Cup: ${c.ryder.nameA} v ${c.ryder.nameB}`);
  if (c.teams.mode !== 'none') {
    const how = c.teams.scoring === 'scramble' ? 'Scramble' : c.teams.scoring === 'aggregate' ? 'Team total' : `Best ball, ${c.teams.counts} ${c.teams.counts === 1 ? 'counts' : 'count'}`;
    out.push(`${how} · ${c.teams.mode === 'pairs' ? 'pairs in each group' : 'each group is a team'}`);
  }
  if (c.handicapPct < 1) out.push(`${Math.round(c.handicapPct * 100)}% handicaps`);
  if (c.handicapCap != null) out.push(`Handicaps capped at ${c.handicapCap}`);
  if (c.flights > 1) out.push(`${c.flights} flights by handicap`);
  if (c.skins) out.push(`${c.skins.net ? 'Net' : 'Gross'} skins${c.skins.fee ? `, $${c.skins.fee} a player` : ''}`);
  for (const k of c.contests) {
    const where = k.holes === 'par3s' ? 'every par 3' : `hole${k.holes.length > 1 ? 's' : ''} ${k.holes.join(', ')}`;
    out.push(`${k.type === 'ctp' ? 'Closest to the pin' : 'Long drive'} on ${where}${k.prize ? `, $${k.prize}` : ''}`);
  }
  if (c.series) out.push(`Counts toward ${c.series}`);
  return out;
}
