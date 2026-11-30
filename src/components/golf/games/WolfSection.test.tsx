import { describe, it, expect, afterEach } from 'vitest';
// `pure`: no global cleanup. Unmount only what this file renders.
import { render, within } from '@testing-library/react/pure';
import { WolfSection } from './WolfSection';
import { calculateWolf } from '@/lib/games/wolf';
import { withWolfResults } from '@/lib/games/wolfRound';
import type { GameConfig, PlayerWithScores, Round, Score } from '@/types/golf';

const R = 'r1';
const players = [
  { id: 'a', name: 'Al Adams', roundId: R, orderIndex: 0 },
  { id: 'b', name: 'Bo Brown', roundId: R, orderIndex: 1 },
  { id: 'c', name: 'Cy Clark', roundId: R, orderIndex: 2 },
  { id: 'd', name: 'Di Dunn', roundId: R, orderIndex: 3 },
] as unknown as PlayerWithScores[];
const holeInfo = Array.from({ length: 18 }, (_, i) => ({ number: i + 1, par: 4, handicap: i + 1 }));
const hole = (n: number, over: Record<string, number> = {}): Score[] =>
  players.map(p => ({ id: `${p.id}${n}`, roundId: R, playerId: p.id, holeNumber: n, strokes: over[p.id] ?? 4 }));

let unmount: (() => void) | null = null;
afterEach(() => { unmount?.(); unmount = null; });

function renderSection(game: GameConfig, scores: Score[], currentHole: number, pickNeeded: number[] = []) {
  const round = { id: R, holes: 18, holeInfo, games: [game] } as unknown as Round;
  const wolfGame = withWolfResults(round, players, scores).games[0];
  const wolfResult = calculateWolf(scores, players, wolfGame.wolfResults ?? [], wolfGame.stakes, false, 18);
  const view = render(
    <WolfSection wolfGame={wolfGame} wolfResult={wolfResult} players={players} currentHole={currentHole} totalHoles={18} pickNeeded={pickNeeded} />,
  );
  unmount = view.unmount;
  return within(view.container);
}

describe('WolfSection (live standings)', () => {
  it('shows money from the recorded picks and flags holes still needing a pick', () => {
    // Hole 1: Al lone wolf, wins with a 3 → Al +12 pts, others -4 at $1 a point.
    // Hole 2: scored but no pick: not counted.
    const game: GameConfig = {
      id: 'w', type: 'wolf', stakes: 1, carryover: false,
      wolfPicks: [{ holeNumber: 1, wolfId: 'a', partnerId: null, isBlindWolf: false }],
    };
    const screen = renderSection(game, [...hole(1, { a: 3 }), ...hole(2, { b: 3 })], 3, [2]);
    expect(screen.getByText('+$12')).toBeTruthy();
    expect(screen.getAllByText('−$4')).toHaveLength(3);
    expect(screen.getByTestId('wolf-pick-needed').textContent).toMatch(/Hole 2 needs the wolf's pick/);
    // Hole 3 rotation: Cy.
    expect(screen.getByText('Cy Clark')).toBeTruthy();
  });

  it('on 17 shows the catch-up wolf (last place), not the rotation', () => {
    // Bo goes lone wolf on 2 and loses → Bo last; the rotation would make Al the wolf on 17.
    const game: GameConfig = {
      id: 'w', type: 'wolf', stakes: 1, carryover: false,
      wolfPicks: [{ holeNumber: 2, wolfId: 'b', partnerId: null, isBlindWolf: false }],
    };
    const screen = renderSection(game, hole(2, { b: 5 }), 17);
    expect(screen.getByText('Bo Brown')).toBeTruthy();
    expect(screen.queryByTestId('wolf-pick-needed')).toBeNull();
  });
});
