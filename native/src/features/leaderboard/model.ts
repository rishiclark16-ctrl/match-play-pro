/**
 * Live leaderboard: standings and one card per game. Pure (bun test).
 * Strokes, money and game results all come from computeRoundMoney, so this screen
 * agrees with the scorecard's money strip and the results.
 */
import { computeRoundMoney, liveMoneyThroughHole, lastHoleOf } from '../../engine';
import { isCustomPrimitive } from '@/types/houseGame';
import type { RoundData } from '../../data/contracts';
import type { PlayerWithScores } from '../../engine';
import type { MoneyGame, RoundMoney } from '@/lib/games/roundMoney';

export type Mode = 'gross' | 'net';
export interface Standing {
  id: string; name: string; position: string; isLeader: boolean;
  thru: number; strokes: number; toPar: number;
}
export interface GameLine { id: string; name: string; detail: string; amount: number }
export interface GameCard { key: string; title: string; stake: number; status: string; lines: GameLine[] }
export interface Board {
  money: RoundMoney;
  hasHandicaps: boolean;
  final: boolean;
}

export const toParText = (n: number) => (n === 0 ? 'E' : n > 0 ? `+${n}` : `−${Math.abs(n)}`);
const first = (name: string) => (name || 'Player').trim().split(/\s+/)[0];

export function buildBoard(data: RoundData): Board {
  const { round, players, scores, presses, propBets } = data;
  const total = lastHoleOf(round);
  const final = round.status === 'complete';
  const money = computeRoundMoney({
    round, players, scores, presses, propBets,
    throughHole: final ? undefined : liveMoneyThroughHole(scores, 1, total),
  });
  return { money, final, hasHandicaps: money.players.some(p => (p.playingHandicap ?? 0) > 0) };
}

/** Sorted by to-par (players who haven't started go last); ties share a position ("T1"). */
export function standings(players: PlayerWithScores[], mode: Mode): Standing[] {
  const rows = players.map(p => ({
    id: p.id, name: p.name, thru: p.holesPlayed,
    strokes: mode === 'net' ? p.totalNetStrokes ?? p.totalStrokes : p.totalStrokes,
    toPar: mode === 'net' ? p.netRelativeToPar ?? p.totalRelativeToPar : p.totalRelativeToPar,
  }));
  const started = rows.filter(r => r.thru > 0).sort((a, b) => a.toPar - b.toPar || b.thru - a.thru);
  const best = started[0]?.toPar;
  return [...started, ...rows.filter(r => r.thru === 0)].map(r => {
    if (!r.thru) return { ...r, position: '–', isLeader: false };
    const at = started.findIndex(q => q.toPar === r.toPar);
    const tied = started.filter(q => q.toPar === r.toPar).length > 1;
    return { ...r, position: `${tied ? 'T' : ''}${at + 1}`, isLeader: r.toPar === best };
  });
}

export function leaderHeadline(rows: Standing[]): string | null {
  const leaders = rows.filter(r => r.isLeader);
  if (!leaders.length) return null;
  const names = leaders.map(l => first(l.name));
  return leaders.length > 1 ? `${names.join(' & ')} tied` : `${names[0]} leads`;
}

export interface Mix { birdies: number; pars: number; bogeys: number; doubles: number; total: number }
export function scoreMix(data: RoundData): Mix {
  const par = new Map(data.round.holeInfo.map(h => [h.number, h.par]));
  const mix: Mix = { birdies: 0, pars: 0, bogeys: 0, doubles: 0, total: 0 };
  for (const s of data.scores) {
    const p = par.get(s.holeNumber);
    if (p == null) continue;
    const d = s.strokes - p;
    if (d < 0) mix.birdies++; else if (d === 0) mix.pars++; else if (d === 1) mix.bogeys++; else mix.doubles++;
    mix.total++;
  }
  return mix;
}

const TEAM_TITLE = { best: 'Best ball match', aggregate: 'Low total match', best_and_aggregate: 'Low ball, low total' } as const;
const TITLE: Record<string, string> = {
  skins: 'Skins', nassau: 'Nassau', match: 'Match play', wolf: 'Wolf', vegas: 'Vegas', nines: 'Nines',
  defender: 'Defender', sixes: 'Sixes', house: 'House game', custom: 'Custom game',
};

export function gameCards(data: RoundData, board: Board): GameCard[] {
  const { money } = board;
  const { results, breakdown, players } = money;
  const name = (id?: string | null) => first(players.find(p => p.id === id)?.name ?? '');
  const lines = (game: MoneyGame, detail: (id: string) => string): GameLine[] => players.map(p => ({
    id: p.id, name: p.name, detail: detail(p.id), amount: breakdown.get(p.id)?.[game] ?? 0,
  }));
  const thru = (n: number) => (n > 0 ? `Thru ${n}` : 'Not started');
  const points = (rows: { playerId: string; totalPoints: number }[] | undefined) => (id: string) =>
    rows ? `${rows.find(r => r.playerId === id)?.totalPoints ?? 0} pts` : '';

  const cards: GameCard[] = [];
  const seen = new Set<string>();
  for (const g of data.round.games ?? []) {
    if (seen.has(g.type) || !(g.type in TITLE)) continue;
    seen.add(g.type);
    let title = TITLE[g.type];
    let status = '';
    let l: GameLine[];
    switch (g.type) {
      case 'match': {
        const r = results.matchResult;
        if (g.matchPlayFormat === 'fourball' && g.matchPlayTeams?.length === 2) title = TEAM_TITLE[g.teamScoring ?? 'best'];
        status = !r || r.matchStatus === 'not_started' ? 'Not started'
          : `${r.statusText}${r.matchStatus === 'ongoing' || r.matchStatus === 'dormie' ? ` · thru ${r.holesPlayed}, ${r.holesRemaining} to play` : ''}`;
        const teams = g.matchPlayTeams;
        l = lines('match', id => teams?.find(t => t.playerIds.includes(id))?.name ?? '');
        break;
      }
      case 'skins': {
        const r = results.skinsResult;
        status = r?.carryover ? `${r.carryover} skin${r.carryover > 1 ? 's' : ''} carried over` : 'No carryover';
        l = lines('skins', id => {
          const n = r?.standings.find(s => s.playerId === id)?.skins ?? 0;
          return `${n} skin${n === 1 ? '' : 's'}`;
        });
        break;
      }
      case 'nassau': {
        const c = results.nassauResult?.currentHoleStatus;
        const seg = (label: string, leader: string | null | undefined, margin: number | undefined) =>
          `${label}: ${leader ? `${name(leader)} ${Math.abs(margin ?? 0)} up` : 'all square'}`;
        status = c ? [seg('Front', c.front9Leader, c.front9Margin), seg('Back', c.back9Leader, c.back9Margin), seg('Overall', c.overallLeader, c.overallMargin)].join(' · ') : '';
        if (data.round.holes === 9 && c) status = seg('Match', c.front9Leader, c.front9Margin);
        l = lines('nassau', () => '');
        break;
      }
      case 'wolf': {
        status = results.wolfStandings ? 'Points from the holes picked so far' : 'No picks yet';
        l = lines('wolf', points(results.wolfStandings));
        break;
      }
      case 'vegas': {
        const r = results.vegasResult;
        status = r ? `${thru(r.holesPlayed)} · points ${r.teamATotal} to ${r.teamBTotal}` : 'Not started';
        l = lines('vegas', () => '');
        break;
      }
      case 'nines': {
        status = thru(results.ninesResult?.holesScored ?? 0);
        l = lines('nines', points(results.ninesResult?.standings));
        break;
      }
      case 'defender': {
        status = thru(results.defenderResult?.holesScored ?? 0);
        l = lines('defender', points(results.defenderResult?.standings));
        break;
      }
      case 'sixes': {
        const r = results.sixesResult;
        status = thru(r?.holesScored ?? 0);
        l = lines('sixes', id => {
          const n = r?.standings.find(s => s.playerId === id)?.segmentsWon ?? 0;
          return `${n} segment${n === 1 ? '' : 's'} won`;
        });
        break;
      }
      case 'house': l = lines('houseGame', () => ''); break;
      default: {
        title = g.spec?.name || TITLE.custom;
        l = lines('custom', () => '');
      }
    }
    cards.push({ key: g.type, title, stake: g.stakes, status, lines: l });
  }
  if (data.propBets.length) {
    cards.push({ key: 'props', title: 'Side bets', stake: 0, status: `${data.propBets.length} bet${data.propBets.length > 1 ? 's' : ''}`, lines: lines('propBets', () => '') });
  }
  return cards;
}

export interface CustomRule { id: string; label: string; description: string; value: string | number | boolean | null }
export function customRules(data: RoundData): CustomRule[] {
  const house = data.round.games?.find(g => g.type === 'house');
  return (house?.activePrimitives ?? []).filter(p => isCustomPrimitive(p as never)).map(p => {
    const r = p as { id: string; value: CustomRule['value']; label?: string; description?: string };
    return { id: r.id, value: r.value, label: r.label ?? r.id.replace('custom_', '').replace(/_/g, ' '), description: r.description ?? '' };
  });
}
