import { useMemo } from 'react';
import { Player, PlayerWithScores, Press, Round, Score } from '@/types/golf';
import { PropBet } from '@/types/betting';
import { StrokesPerHoleMap } from '@/lib/games/skins';
import { NetSettlement } from '@/lib/games/settlement';
import { calculateMatchPlay, MatchPlayResult } from '@/lib/games/matchPlay';
import { computeRoundMoney, gameSettlements, type GameResults, type RoundMoney } from '@/lib/games/roundMoney';
import { splitGhostMoney } from '@/lib/games/moneyLedger';
import {
  calculateMatchPlayStrokes,
  buildMatchPlayStrokesMap,
} from '@/lib/handicapUtils';
import { buildPlayersWithScores } from '@/lib/buildPlayersWithScores';
import { gameIsNet } from '@/lib/games/net';
import { strokesForGame } from '@/lib/games/gameStrokes';
import { mainGameResult } from '@/lib/games/mainGame';
import { usesCurrentRules } from '@/lib/games/rules';
import { buildConfig } from '@/engine/HouseGameEngine';

type HouseGameConfig = ReturnType<typeof buildConfig>;

const JUNK_TYPES: ReadonlySet<string> = new Set(['greenie', 'sandie', 'barkie', 'oozle', 'chippy']);

export interface JunkSummaryEntry {
  name: string;
  won: number;
  net: number;
}

export interface RoundCompletePlayersState {
  playersWithScores: PlayerWithScores[];
  strokesPerHoleMap: StrokesPerHoleMap | undefined;
  matchPlayResult: MatchPlayResult | null;
  sortedPlayers: PlayerWithScores[];
  winner: PlayerWithScores | undefined;
  /** Winners of the main game (none = it ended level). Undefined: the scores decide. */
  winners: PlayerWithScores[] | undefined;
  hasTie: boolean;
  ghostPlayerIds: Set<string>;
}

export interface RoundCompleteSettlementsState {
  /** The round's money (computeRoundMoney): totals, per-game breakdown, payments. */
  money: RoundMoney | null;
  /** Each game's result, from the same calculation. */
  gameResults: GameResults | null;
  settlements: NetSettlement[];
  ghostPotEntries: NetSettlement[];
  ghostPotAmount: number;
  nonGhostSettlements: NetSettlement[];
  houseGameConfig: HouseGameConfig | null;
  houseGameSettlements: NetSettlement[];
  isRainShortened: boolean;
  wonJunkBets: PropBet[];
  junkSummary: JunkSummaryEntry[];
}

interface UseRoundCompletePlayersArgs {
  round: Round | null;
  rawPlayers: Player[];
  rawScores: Score[];
  presses?: Press[];
  useNetScoring: boolean;
}

/**
 * Computes the player-side derived state for the RoundComplete page that does
 * NOT depend on game-results: playersWithScores (incl. net scoring), match-play
 * strokes map, sort order, winner, tie state, and ghost-player ids.
 *
 * Behavior is identical to the inline useMemos that previously lived in the
 * page — this hook only reorganizes the calculation.
 */
export function useRoundCompletePlayers({
  round,
  rawPlayers,
  rawScores,
  presses,
  useNetScoring,
}: UseRoundCompletePlayersArgs): RoundCompletePlayersState {
  // Same builder as the live scorecard, so net games get the same per-hole strokes.
  const playersWithScores = useMemo(
    (): PlayerWithScores[] => (round && rawPlayers.length > 0 ? buildPlayersWithScores(round, rawPlayers, rawScores) : []),
    [round, rawPlayers, rawScores],
  );

  // Build strokes map for match play net scoring
  const strokesPerHoleMap = useMemo((): StrokesPerHoleMap | undefined => {
    if (!round || rawPlayers.length !== 2) return undefined;

    const [p1, p2] = rawPlayers;
    const totalCoursePar = round.holeInfo.reduce((sum, h) => sum + h.par, 0);
    const matchInfo = calculateMatchPlayStrokes(
      { id: p1.id, name: p1.name, handicap: p1.handicap, manualStrokes: p1.manualStrokes },
      { id: p2.id, name: p2.name, handicap: p2.handicap, manualStrokes: p2.manualStrokes },
      round.slope || 113,
      round.holes,
      round.handicapMode || 'auto',
      round.rating,
      totalCoursePar
    );
    return buildMatchPlayStrokesMap(matchInfo, round.holeInfo);
  }, [round, rawPlayers]);

  // Calculate match play result using proper net scoring
  // Net or gross comes from the match game itself, the same rule the live tracker and
  // preview use. Only very old rounds (matchPlay flag, no match game) fall back to the
  // device's net-scoring setting.
  const matchPlayResult = useMemo((): MatchPlayResult | null => {
    const matchGame = round?.games?.find(g => g.type === 'match' && g.matchPlayFormat !== 'fourball');
    if (!round || (!round.matchPlay && !matchGame) || playersWithScores.length !== 2) return null;
    if (matchGame && usesCurrentRules(matchGame)) {
      return calculateMatchPlay(rawScores, playersWithScores, round.holeInfo, strokesForGame(matchGame, playersWithScores, round.holeInfo), round.holes);
    }
    const net = matchGame ? gameIsNet(matchGame) : useNetScoring;
    return calculateMatchPlay(
      rawScores,
      playersWithScores,
      round.holeInfo,
      net ? strokesPerHoleMap : undefined,
      round.holes
    );
  }, [round, playersWithScores, rawScores, strokesPerHoleMap, useNetScoring]);

  // Sort by net or gross strokes based on settings (lowest first)
  const sortedPlayers = useMemo(() => {
    return [...playersWithScores].sort((a, b) => {
      if (useNetScoring) {
        return (a.totalNetStrokes ?? a.totalStrokes) - (b.totalNetStrokes ?? b.totalStrokes);
      }
      return a.totalStrokes - b.totalStrokes;
    });
  }, [playersWithScores, useNetScoring]);

  // Rule 9: the main game decides who won.
  const main = useMemo(
    () => (round && rawPlayers.length > 1
      ? mainGameResult(round, computeRoundMoney({ round, players: rawPlayers, scores: rawScores, presses })) : null),
    [round, rawPlayers, rawScores, presses],
  );
  const winners = useMemo(
    () => (main ? playersWithScores.filter(p => main.winnerIds.includes(p.id)) : undefined),
    [main, playersWithScores],
  );

  // Determine winner - use match play result if match play is enabled
  const winner = useMemo(() => {
    if (winners?.length) return winners[0];
    if (matchPlayResult?.winnerId) {
      return playersWithScores.find(p => p.id === matchPlayResult.winnerId) || sortedPlayers[0];
    }
    return sortedPlayers[0];
  }, [winners, matchPlayResult, playersWithScores, sortedPlayers]);

  const hasTie = useMemo(() => {
    if (winners) return winners.length === 0;
    if (matchPlayResult) {
      return matchPlayResult.matchStatus === 'halved';
    }
    if (sortedPlayers.length < 2) return false;
    if (useNetScoring) {
      return (sortedPlayers[0]?.totalNetStrokes ?? 0) === (sortedPlayers[1]?.totalNetStrokes ?? 0);
    }
    return sortedPlayers[0]?.totalStrokes === sortedPlayers[1]?.totalStrokes;
  }, [winners, matchPlayResult, sortedPlayers, useNetScoring]);

  // Ghost player ids (used for filtering settlements)
  const ghostPlayerIds = useMemo(
    () => new Set(rawPlayers.filter(p => p.isGhost).map(p => p.id)),
    [rawPlayers]
  );

  return {
    playersWithScores,
    strokesPerHoleMap,
    matchPlayResult,
    sortedPlayers,
    winner,
    winners,
    hasTie,
    ghostPlayerIds,
  };
}

interface UseRoundCompleteSettlementsArgs {
  round: Round | null;
  rawPlayers: Player[];
  rawScores: Score[];
  presses?: Press[];
  ghostPlayerIds: Set<string>;
  propBets: PropBet[];
}

/**
 * The final settlement (computeRoundMoney: the same calculation as the live tracker
 * and the in-round preview), split into the ghost pot and real players' settlements,
 * plus house-game derived state and the junk-bet summary.
 */
export function useRoundCompleteSettlements({
  round,
  rawPlayers,
  rawScores,
  presses,
  ghostPlayerIds,
  propBets,
}: UseRoundCompleteSettlementsArgs): RoundCompleteSettlementsState {
  const money = useMemo(
    () => (round && rawPlayers.length > 0 ? computeRoundMoney({ round, players: rawPlayers, scores: rawScores, presses, propBets }) : null),
    [round, rawPlayers, rawScores, presses, propBets],
  );
  const gameResults = money?.results ?? null;
  const settlements = useMemo(() => money?.settlements ?? [], [money]);

  // Ghost pot (what real players owe a ghost) and real players' settlements. The group
  // tab uses the same split (buildLedgerEntries), so the two always agree.
  const ghostSplit = useMemo(() => splitGhostMoney(settlements, ghostPlayerIds), [settlements, ghostPlayerIds]);
  const ghostPotEntries = ghostSplit.potEntries;
  const ghostPotAmount = ghostSplit.potAmount;
  const nonGhostSettlements = ghostSplit.realSettlements;

  // House game derived config (used for banners + rain-shortened detection)
  const houseGameConfig = useMemo<HouseGameConfig | null>(() => {
    const houseGameEntry = round?.games?.find(g => g.type === 'house');
    if (!houseGameEntry?.activePrimitives?.length) return null;
    return buildConfig(houseGameEntry.activePrimitives);
  }, [round]);

  // House game money on its own (its share of the settlement above)
  const houseGameSettlements = useMemo(
    (): NetSettlement[] => (money ? gameSettlements(money, 'houseGame') : []),
    [money],
  );

  // Rain-shortened: did the round end early (< holes played for back 9)?
  const isRainShortened = useMemo(() => {
    if (!houseGameConfig?.settlementConfig.rainShortened) return false;
    const holesPlayed = Math.max(0, ...rawPlayers.map(p =>
      rawScores.filter(s => s.playerId === p.id).length
    ));
    return holesPlayed < (round?.holes ?? 18);
  }, [houseGameConfig, rawPlayers, rawScores, round]);

  // Won junk bets (greenie/sandie/barkie/oozle/chippy) from prop_bets table
  const wonJunkBets = useMemo(
    () => propBets.filter(b => JUNK_TYPES.has(b.type) && !!b.winnerId),
    [propBets]
  );

  // Per-player junk summary: net earnings (won bets - paid bets)
  const junkSummary = useMemo<JunkSummaryEntry[]>(() => {
    const map = new Map<string, JunkSummaryEntry>();
    rawPlayers.forEach(p => map.set(p.id, { name: p.name, won: 0, net: 0 }));
    wonJunkBets.forEach(bet => {
      if (!bet.winnerId) return;
      const winner = map.get(bet.winnerId);
      if (winner) { winner.won++; winner.net += bet.stakes * (rawPlayers.length - 1); }
      rawPlayers.filter(p => p.id !== bet.winnerId).forEach(p => {
        const entry = map.get(p.id);
        if (entry) entry.net -= bet.stakes;
      });
    });
    return Array.from(map.values()).filter(e => e.won > 0 || e.net !== 0);
  }, [wonJunkBets, rawPlayers]);

  return {
    money,
    gameResults,
    settlements,
    ghostPotEntries,
    ghostPotAmount,
    nonGhostSettlements,
    houseGameConfig,
    houseGameSettlements,
    isRainShortened,
    wonJunkBets,
    junkSummary,
  };
}
