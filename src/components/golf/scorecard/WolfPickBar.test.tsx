import { describe, it, expect, vi, afterEach } from 'vitest';
// `pure`: no global cleanup. Unmount only what this file renders (another file's leaked
// hook components would throw in a global cleanup).
import { render, within, fireEvent, waitFor } from '@testing-library/react/pure';
import { WolfPickBar } from './WolfPickBar';
import type { GameConfig, Player, Round, Score, WolfPick } from '@/types/golf';

const R = 'r1';
const players: Player[] = [
  { id: 'a', name: 'Al Adams', roundId: R, orderIndex: 0 },
  { id: 'b', name: 'Bo Brown', roundId: R, orderIndex: 1 },
  { id: 'c', name: 'Cy Clark', roundId: R, orderIndex: 2 },
  { id: 'd', name: 'Di Dunn', roundId: R, orderIndex: 3 },
];
const holeInfo = Array.from({ length: 18 }, (_, i) => ({ number: i + 1, par: 4, handicap: i + 1 }));
const roundWith = (games: GameConfig[]) => ({ id: R, holes: 18, holeInfo, games }) as unknown as Round;
const wolfGame = (wolfPicks: WolfPick[] = []): GameConfig => ({ id: 'w', type: 'wolf', stakes: 2, carryover: false, wolfPicks });
const score = (playerId: string, holeNumber: number, strokes = 4): Score => ({ id: `${playerId}${holeNumber}`, roundId: R, playerId, holeNumber, strokes });

let unmount: (() => void) | null = null;
let screen: ReturnType<typeof within>;
afterEach(() => { unmount?.(); unmount = null; });

function setup(opts: { games?: GameConfig[]; scores?: Score[]; hole?: number; canEdit?: boolean } = {}) {
  const onSavePick = vi.fn().mockResolvedValue({ success: true });
  const onGoToHole = vi.fn();
  const view = render(
    <WolfPickBar
      round={roundWith(opts.games ?? [wolfGame()])}
      players={players}
      scores={opts.scores ?? []}
      currentHole={opts.hole ?? 1}
      canEdit={opts.canEdit ?? true}
      onSavePick={onSavePick}
      onGoToHole={onGoToHole}
    />,
  );
  unmount = view.unmount;
  screen = within(view.container);
  return { onSavePick, onGoToHole };
}

describe('WolfPickBar', () => {
  it('renders nothing without a Wolf game', () => {
    setup({ games: [{ id: 's', type: 'skins', stakes: 1 }] });
    expect(screen.queryByTestId('wolf-pick-bar')).toBeNull();
  });

  it('shows the wolf from the rotation and records a partner', async () => {
    const { onSavePick } = setup({ hole: 2 });
    expect(screen.getByTestId('wolf-name').textContent).toBe('Bo is the wolf');
    fireEvent.click(screen.getByRole('button', { name: 'Cy' }));
    await waitFor(() => expect(onSavePick).toHaveBeenCalledWith('w', { holeNumber: 2, wolfId: 'b', partnerId: 'c', isBlindWolf: false }));
  });

  it('records lone wolf and blind wolf', async () => {
    const { onSavePick } = setup();
    fireEvent.click(screen.getByRole('button', { name: /Lone wolf/ }));
    await waitFor(() => expect(onSavePick).toHaveBeenLastCalledWith('w', { holeNumber: 1, wolfId: 'a', partnerId: null, isBlindWolf: false }));
    fireEvent.click(screen.getByRole('button', { name: /Blind wolf/ }));
    await waitFor(() => expect(onSavePick).toHaveBeenLastCalledWith('w', { holeNumber: 1, wolfId: 'a', partnerId: null, isBlindWolf: true }));
  });

  it('blind wolf is only offered before anyone has a score on the hole', () => {
    setup({ scores: [score('b', 1)] });
    const blind = screen.getByRole('button', { name: /Blind wolf/ }) as HTMLButtonElement;
    expect(blind.disabled).toBe(true);
    expect(blind.textContent).toMatch(/Only before tee shots/);
  });

  it('shows a recorded pick and lets the scorekeeper change it, keeping the wolf', async () => {
    const { onSavePick } = setup({ games: [wolfGame([{ holeNumber: 1, wolfId: 'a', partnerId: 'd', isBlindWolf: false }])] });
    expect(screen.getByTestId('wolf-pick').textContent).toBe('Al + Di');
    expect(screen.queryByRole('button', { name: 'Bo' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Change' }));
    expect(screen.getByRole('button', { name: 'Di' }).getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: 'Bo' }));
    await waitFor(() => expect(onSavePick).toHaveBeenCalledWith('w', { holeNumber: 1, wolfId: 'a', partnerId: 'b', isBlindWolf: false }));
  });

  it('a scored hole with no pick says the pick is needed', () => {
    setup({ scores: players.map(p => score(p.id, 1)) });
    expect(screen.getByRole('alert').textContent).toMatch(/Pick needed/);
  });

  it('links to earlier holes that still need a pick', () => {
    const { onGoToHole } = setup({ hole: 4, scores: players.map(p => score(p.id, 2)) });
    fireEvent.click(screen.getByRole('button', { name: 'Hole 2 needs a pick' }));
    expect(onGoToHole).toHaveBeenCalledWith(2);
  });

  it('lists at most three earlier holes, then a count', () => {
    const scores = [2, 3, 4, 5, 6].flatMap(h => players.map(p => score(p.id, h)));
    setup({ hole: 7, scores });
    expect(screen.getAllByRole('button', { name: /needs a pick/ })).toHaveLength(3);
    expect(screen.getByText('+2 more')).toBeTruthy();
  });

  it('players who are not scorekeepers see the pick but cannot make it', () => {
    setup({ canEdit: false });
    expect(screen.queryByRole('button', { name: /Lone wolf/ })).toBeNull();
    expect(screen.getByText(/Waiting for the scorekeeper/)).toBeTruthy();
  });
});
