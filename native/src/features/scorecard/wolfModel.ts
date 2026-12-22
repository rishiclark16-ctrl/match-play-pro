/**
 * Pure Wolf pick logic for the scorecard (mirrors web scorecard/WolfPickBar.tsx).
 * Money is never computed here: the saved pick goes into GameConfig.wolfPicks and
 * withWolfResults + computeRoundMoney score it.
 */
import { applyWolfPick, getWolfHoleContext, isWolfCatchUpHole, wolfPickNeededHoles } from '@/lib/games/wolf';
import type { GameConfig, WolfPick } from '@/types/golf';
import type { RoundData } from '../../data/contracts';
import { formatMoney } from '../../engine';

export interface WolfOption { key: string; label: string; sub?: string; partnerId: string | null; blind: boolean; selected: boolean; disabled: boolean }
export interface WolfBarView {
  gameId: string; wolfId: string; wolfName: string;
  carried: number; catchUp: boolean; decided: boolean; pickLabel: string;
  needsPick: boolean; otherNeeded: number[];
  partners: WolfOption[]; lone: WolfOption; blind: WolfOption;
}

const first = (n: string) => n.split(' ')[0] || n;
const $ = (n: number) => formatMoney(n, { signed: false });

export function wolfBarView(data: RoundData, hole: number): WolfBarView | null {
  const game = data.round.games?.find(g => g.type === 'wolf');
  if (!game) return null;
  const seated = [...data.players].sort((a, b) => a.orderIndex - b.orderIndex);
  if (seated.length !== 3 && seated.length !== 4) return null;
  const ctx = getWolfHoleContext(seated, hole, game.wolfResults ?? [], game.stakes, game.carryover ?? false,
    { picks: game.wolfPicks ?? [], totalHoles: data.round.holes });
  if (!ctx) return null;
  const wolf = seated.find(p => p.id === ctx.wolfId);
  if (!wolf) return null;
  const needed = wolfPickNeededHoles(game, seated, data.scores, data.round.holeInfo ?? []);
  const anyScore = data.scores.some(s => s.holeNumber === hole && seated.some(p => p.id === s.playerId));
  const decided = ctx.decisionMade;
  const sel = (pid: string | null, blind: boolean) => decided && ctx.partnerId === pid && ctx.isBlindWolf === blind;
  const stake = game.stakes || 0;
  const mult = game.blindWolfMultiplier ?? 2;
  const blindAllowed = !anyScore || (decided && ctx.isBlindWolf);
  return {
    gameId: game.id, wolfId: wolf.id, wolfName: first(wolf.name),
    carried: ctx.carryovers, catchUp: isWolfCatchUpHole(hole, data.round.holes), decided,
    pickLabel: ctx.isBlindWolf ? `${first(wolf.name)} blind lone wolf`
      : ctx.isLoneWolf ? `${first(wolf.name)} lone wolf` : `${first(wolf.name)} + ${ctx.partnerName ?? ''}`,
    needsPick: needed.includes(hole), otherNeeded: needed.filter(h => h !== hole),
    partners: seated.filter(p => p.id !== wolf.id).map(p => ({
      key: p.id, label: first(p.name), sub: stake ? `${$(stake * 2)} a man` : undefined,
      partnerId: p.id, blind: false, selected: sel(p.id, false), disabled: false,
    })),
    lone: { key: 'lone', label: 'Lone wolf', sub: stake ? `${$(stake * 4)} from each` : undefined, partnerId: null, blind: false, selected: sel(null, false), disabled: false },
    blind: {
      key: 'blind', label: 'Blind wolf', partnerId: null, blind: true, selected: sel(null, true), disabled: !blindAllowed,
      sub: blindAllowed ? (stake ? `${$(stake * 4 * mult)} from each` : 'Before tee shots') : 'Only before tee shots',
    },
  };
}

/** The round's games with this hole's pick recorded (or replaced). */
export function gamesWithPick(games: GameConfig[], view: WolfBarView, hole: number, opt: WolfOption): GameConfig[] {
  const pick: WolfPick = { holeNumber: hole, wolfId: view.wolfId, partnerId: opt.partnerId, isBlindWolf: opt.blind };
  return applyWolfPick(games, view.gameId, pick);
}
