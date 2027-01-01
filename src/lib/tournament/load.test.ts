import { describe, it, expect } from 'vitest';
import type { TournamentCard } from './types';
import { readConfig } from './config';
import { computeTournament } from './board';

// Load check: a big field (20 groups, 80 players, two days) with every option switched on.
// The board is recomputed on every score broadcast, so it must stay well inside a frame budget.
const PARS = [4, 4, 3, 5, 4, 4, 3, 4, 5, 4, 3, 4, 5, 4, 4, 3, 4, 5];
const SI = [7, 1, 15, 3, 11, 5, 17, 9, 13, 8, 16, 2, 4, 10, 6, 18, 12, 14];
let seed = 42;
const rand = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);

function field(players: number, days: string[], complete = false): TournamentCard[] {
  const cards: TournamentCard[] = [];
  for (const [d, day] of days.entries()) for (let p = 0; p < players; p++) {
    const hcp = Math.floor(rand() * 30);
    const strokes = SI.map(si => Math.floor(hcp / 18) + (si <= hcp % 18 ? 1 : 0));
    cards.push({
      entrantKey: `u:${p}`, name: `Player ${p}`, roundId: `r${d}-${Math.floor(p / 4)}`, pars: PARS,
      gross: PARS.map((par, h) => (!complete && d === days.length - 1 && h > 13 ? null : par + Math.floor(rand() * 4) - 1 + (strokes[h] > 0 && rand() < 0.5 ? 1 : 0))),
      strokes, si: SI, seat: p % 4, day, handicap: hcp,
    });
  }
  return cards;
}

const config = readConfig({
  teams: { mode: 'pairs', scoring: 'best_ball', counts: 1, alsoIndividual: true }, flights: 3,
  skins: { fee: 5, net: true }, contests: [{ type: 'ctp', holes: 'par3s', prize: 10 }, { type: 'long_drive', holes: [18], prize: 10 }],
  ryder: { on: true, sides: Object.fromEntries(Array.from({ length: 80 }, (_, i) => [`u:${i}`, i % 2 ? 'B' : 'A'])) },
});

describe('tournament board under load', () => {
  it('80 players over two days computes in well under 100 ms', () => {
    const cards = field(80, ['2026-12-21', '2026-12-22']);
    const input = { format: 'net' as const, entryFee: 50, payouts: [0.4, 0.3, 0.2, 0.1], config, final: false };
    computeTournament(cards, input); // warm up
    const runs = 10;
    const t0 = performance.now();
    let view = computeTournament(cards, input);
    for (let i = 1; i < runs; i++) view = computeTournament(cards, input);
    const ms = (performance.now() - t0) / runs;
    console.log(`computeTournament, 80 players x 2 days, all options: ${ms.toFixed(1)} ms`);
    expect(ms).toBeLessThan(100);
    expect(view.overall.length).toBe(80);
    expect(view.flights.length).toBe(3);
    // Entry money all lands in the main pot or the contest prizes.
    expect(Math.round((view.pot + view.contestPot) * 100)).toBe(50 * 80 * 100);
    // Final: every cent of the main pot is paid out.
    seed = 7;
    const fin = computeTournament(field(80, ['2026-12-21', '2026-12-22'], true), { ...input, final: true });
    const paid = [...fin.winnings.values()].reduce((a, b) => a + b, 0);
    expect(Math.round(paid * 100)).toBeGreaterThanOrEqual(Math.round(fin.pot * 100));
  });
});
