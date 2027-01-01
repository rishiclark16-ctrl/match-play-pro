import type { Standing, TournamentCard, TournamentFormat } from './types';
import { contestHoles, contestPrizes, type Contest, type TournamentConfig } from './config';
import { buildLeaderboard } from './leaderboard';
import { buildTeamLeaderboard } from './teams';
import { assignFlights, entrantsOf, FLIGHT_NAMES } from './flights';
import { fieldSkins, type SkinWin } from './skins';
import { ryderMatches, ryderPoints, type RyderMatch } from './ryder';

export interface FlightBoard { name: string; standings: Standing[]; pot: number }
export interface ContestRow { contest: Contest; hole: number; winnerKey: string | null; winnerName: string | null; prize: number }

export interface TournamentView {
  flights: FlightBoard[];
  /** Everyone in one list (the only list when there are no flights). */
  overall: Standing[];
  teams: Standing[] | null;
  skins: { wins: SkinWin[]; perSkin: number; pot: number; byKey: Map<string, number> } | null;
  contests: ContestRow[];
  ryder: { matches: RyderMatch[]; points: ReturnType<typeof ryderPoints> } | null;
  /** Main pot after contest prizes come off the top. */
  pot: number;
  contestPot: number;
  /** Money in line per entrant across the board (place + skins + contests). */
  winnings: Map<string, number>;
}

export interface TournamentInput {
  format: TournamentFormat;
  entryFee: number;
  payouts: number[];
  config: TournamentConfig;
  final: boolean;
}

/** Everything the tournament screen, TV board and recap show, from the cards. Pure. */
export function computeTournament(cards: TournamentCard[], t: TournamentInput): TournamentView {
  const c = t.config;
  const entrants = entrantsOf(cards);
  const pars = cards[0]?.pars ?? [];
  const contestPot = Math.min(t.entryFee * entrants.length, contestPrizes(c, pars));
  const pot = Math.max(0, t.entryFee * entrants.length - contestPot);
  const countback = t.final && c.tiebreak === 'countback';
  const teamsPlay = c.teams.mode !== 'none';
  // With a team event the pot goes to the teams unless players also play for it.
  const indivPot = teamsPlay && !c.teams.alsoIndividual ? 0 : teamsPlay ? pot / 2 : pot;
  const teamPot = teamsPlay ? pot - indivPot : 0;

  const settingsFor = (fee: number) => ({ format: t.format, entryFee: fee, payouts: t.payouts, tiebreak: c.tiebreak, final: t.final });
  // buildLeaderboard pays entryFee × field; give it the per-head share of this pot.
  const perHead = entrants.length ? indivPot / entrants.length : 0;
  const overall = buildLeaderboard(cards, settingsFor(perHead));

  let flights: FlightBoard[];
  if (c.flights > 1 && entrants.length >= c.flights * 2) {
    const map = assignFlights(entrants, c.flights);
    flights = Array.from({ length: c.flights }, (_, i) => {
      const mine = cards.filter(card => map.get(card.entrantKey) === i);
      const standings = buildLeaderboard(mine, settingsFor(perHead));
      return { name: `${FLIGHT_NAMES[i]} Flight`, standings, pot: perHead * new Set(mine.map(m => m.entrantKey)).size };
    });
    // Overall shows rank only; money is paid inside each flight.
    overall.forEach(s => { s.payout = 0; });
  } else {
    flights = [{ name: 'Field', standings: overall, pot: indivPot }];
  }

  const teams = teamsPlay ? buildTeamLeaderboard(cards, c.teams, t.format, teamPot, t.payouts, countback) : null;

  let skins: TournamentView['skins'] = null;
  if (c.skins) {
    const skinsPot = c.skins.fee * entrants.length;
    const r = fieldSkins(cards, c.skins.net, skinsPot);
    skins = { ...r, pot: skinsPot };
  }

  const names = new Map(entrants.map(e => [e.key, e.name]));
  const contests: ContestRow[] = c.contests.flatMap(k => contestHoles(k, pars).map(hole => {
    const w = k.winners[String(hole)] ?? null;
    return { contest: k, hole, winnerKey: w, winnerName: w ? names.get(w) ?? null : null, prize: k.prize };
  }));

  const ryder = c.ryder.on ? (() => { const m = ryderMatches(cards, c.ryder.sides, t.format !== 'gross'); return { matches: m, points: ryderPoints(m) }; })() : null;

  const winnings = new Map<string, number>();
  const add = (k: string, v: number) => { if (v) winnings.set(k, Math.round(((winnings.get(k) ?? 0) + v) * 100) / 100); };
  for (const f of flights) for (const s of f.standings) add(s.entrantKey, s.payout);
  if (teams) for (const tm of teams) {
    const members = cards.filter(card => tm.entrantKey === (c.teams.mode === 'group' ? `g:${card.roundId}` : `p:${card.roundId}:${Math.floor((card.seat ?? 0) / 2)}`));
    const keys = [...new Set(members.map(m => m.entrantKey))];
    keys.forEach(k => add(k, tm.payout / keys.length));
  }
  if (skins) for (const [k, v] of skins.byKey) add(k, v);
  for (const r of contests) if (r.winnerKey) add(r.winnerKey, r.prize);

  return { flights, overall, teams, skins, contests, ryder, pot, contestPot, winnings };
}
