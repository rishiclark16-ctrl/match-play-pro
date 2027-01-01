import { useState, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { ChevronDown, ChevronUp, Sparkles } from 'lucide-react';
import { Player } from '@/types/golf';
import { canPress, createPress } from '@/lib/games/nassau';
import { calculateStableford } from '@/lib/games/stableford';
import { calculateBestBall } from '@/lib/games/bestball';
import { calculateWolf, wolfPickNeededHoles } from '@/lib/games/wolf';
import { isWolfWithPicks } from '@/lib/games/wolfRound';
import { calculateMatchPlay } from '@/lib/games/matchPlay';
import { buildConfig } from '@/engine/HouseGameEngine';
import { isCustomPrimitive } from '@/types/houseGame';
import { isPenaltyPropBet } from '@/types/betting';
import { gameIsNet } from '@/lib/games/net';
import { computeRoundMoney, lastHoleOf } from '@/lib/games/roundMoney';
import { strokesForGame } from '@/lib/games/gameStrokes';
import { nextUnplayedHole, pressOffer } from '@/lib/games/pairs';
import { payingPropBets } from '@/lib/games/moneyLedger';
import { roundUsesCurrentRules, usesCurrentRules } from '@/lib/games/rules';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';

import { GamesSectionProps, GameCard, LiveDot, Divider } from './games/shared';
import { NassauSectionWithScores } from './games/NassauSectionWithScores';
import { PairBetsSection } from './games/PairBetsSection';
import { nassauLines } from '@/lib/games/nassauLines';
import { SkinsSection } from './games/SkinsSection';
import { MatchPlaySection } from './games/MatchPlaySection';
import { StablefordSection } from './games/StablefordSection';
import { BestBallSection } from './games/BestBallSection';
import { WolfSection } from './games/WolfSection';
import { StrokePlaySection } from './games/StrokePlaySection';
import { PropBetsSection } from './games/PropBetsSection';
import { HouseGameSection } from './games/HouseGameSection';
import { VegasSection } from './games/VegasSection';
import { NinesSection } from './games/NinesSection';
import { DefenderSection } from './games/DefenderSection';
import { SixesSection } from './games/SixesSection';
import { CustomGameSection } from './games/CustomGameSection';

export function GamesSection({ round, players, scores, currentHole, onAddPress, propBets = [] }: GamesSectionProps) {
  const [isExpanded, setIsExpanded] = useState(true);
  const [pressConfirmPlayer, setPressConfirmPlayer] = useState<Player | null>(null);

  // The one money calculation, live: a card can't disagree with the money it pays.
  const live = useMemo(
    () => computeRoundMoney({ round, players, scores, propBets, throughHole: lastHoleOf(round), live: true }),
    [round, players, scores, propBets],
  );
  const results = live.results;

  const skinsGame = round.games?.find(g => g.type === 'skins');
  const nassauGame = round.games?.find(g => g.type === 'nassau');
  const stablefordGame = round.games?.find(g => g.type === 'stableford');
  const bestBallGame = round.games?.find(g => g.type === 'bestball');
  const wolfGame = round.games?.find(g => g.type === 'wolf');
  const matchGame = round.games?.find(g => g.type === 'match');
  const vegasGame = round.games?.find(g => g.type === 'vegas');
  const ninesGame = round.games?.find(g => g.type === 'nines');
  const defenderGame = round.games?.find(g => g.type === 'defender');
  const sixesGame = round.games?.find(g => g.type === 'sixes');
  const houseGameEntry = round.games?.find(g => g.type === 'house');
  const hasMatchPlay = matchGame || round.matchPlay;

  // Calculate the highest hole with all players scored
  const holesPlayed = useMemo(() => {
    let maxHole = 0;
    for (let hole = 1; hole <= round.holes; hole++) {
      const holeScores = scores.filter(s => s.holeNumber === hole);
      if (holeScores.length === players.length) {
        maxHole = hole;
      } else {
        break;
      }
    }
    return maxHole;
  }, [scores, players.length, round.holes]);

  const skinsResult = players.length >= 2 ? results.skinsResult : undefined;
  const nassauResult = players.length === 2 ? results.nassauResult : undefined;

  const stablefordResult = useMemo(() => {
    if (!stablefordGame || players.length < 2) return null;
    const useStrokesMap = strokesForGame(stablefordGame, live.players, round.holeInfo);
    return calculateStableford(scores, players, round.holeInfo, stablefordGame.modifiedStableford ?? false, useStrokesMap);
  }, [stablefordGame, scores, players, live.players, round.holeInfo]);

  const bestBallResult = useMemo(() => {
    if (!bestBallGame?.teams || bestBallGame.teams.length < 2) return null;
    const useStrokesMap = strokesForGame(bestBallGame, live.players, round.holeInfo);
    return calculateBestBall(scores, players, bestBallGame.teams, round.holeInfo, holesPlayed, useStrokesMap);
  }, [bestBallGame, scores, players, live.players, round.holeInfo, holesPlayed]);

  const wolfResult = useMemo(() => {
    if (!wolfGame || (players.length !== 3 && players.length !== 4)) return null;
    return calculateWolf(scores, players, wolfGame.wolfResults || [], wolfGame.stakes, wolfGame.carryover ?? false, round.holes);
  }, [wolfGame, scores, players, round.holes]);

  const wolfPickNeeded = useMemo(() => {
    if (!wolfGame || !isWolfWithPicks(wolfGame) || (players.length !== 3 && players.length !== 4)) return [];
    return wolfPickNeededHoles(wolfGame, players, scores, round.holeInfo);
  }, [wolfGame, scores, players, round.holeInfo]);

  const { vegasResult, ninesResult, defenderResult, sixesResult } = results;

  const matchPlayResult = useMemo(() => {
    if (!hasMatchPlay) return null;
    if (results.matchResult) return results.matchResult;
    // Very old rounds: match play switched on with no game and no money.
    return players.length === 2 && !matchGame ? calculateMatchPlay(scores, players, round.holeInfo, undefined, round.holes) : null;
  }, [hasMatchPlay, matchGame, results.matchResult, scores, players, round.holeInfo, round.holes]);
  const matchStrokes = useMemo(() => strokesForGame(matchGame, live.players, round.holeInfo), [matchGame, live.players, round.holeInfo]);

  // A press starts on the next hole nobody has played.
  const press = useMemo(() => {
    if (!nassauGame || players.length !== 2) return null;
    if (usesCurrentRules(nassauGame)) {
      return pressOffer({ game: nassauGame, players: live.players, scores, holeInfo: round.holeInfo, presses: round.presses ?? [], currentHole });
    }
    if (!nassauResult) return null;
    const startHole = nextUnplayedHole(scores, currentHole);
    const down = players.find(p => p.id !== nassauResult.overall.winnerId);
    return nassauResult.overall.winnerId && down && startHole < round.holes
      && canPress(startHole, -nassauResult.overall.margin, round.presses || [], round.holes)
      ? { playerId: down.id, down: nassauResult.overall.margin, startHole } : null;
  }, [nassauGame, nassauResult, players, live.players, scores, currentHole, round.holeInfo, round.presses, round.holes]);

  const houseGameResult = players.length >= 2 ? results.houseGameResult : undefined;

  const autoPressThreshold: number | null = useMemo(() => {
    // Under the 3.10 rules the presses come from the card itself.
    if (!houseGameEntry?.activePrimitives?.length || usesCurrentRules(houseGameEntry)) return null;
    const config = buildConfig(houseGameEntry.activePrimitives);
    if (config.pressRules.trigger === 'x_down' && config.pressRules.threshold) return config.pressRules.threshold;
    return null;
  }, [houseGameEntry]);

  const propBetsSummary = useMemo(() => {
    if (!propBets || propBets.length === 0) return null;
    const wonBets = payingPropBets(propBets, roundUsesCurrentRules(round)).filter(pb => pb.winnerId);
    if (wonBets.length === 0) return null;
    const playerStats = new Map<string, { count: number; earnings: number; types: string[] }>();
    wonBets.forEach(bet => {
      const stats = playerStats.get(bet.winnerId!) || { count: 0, earnings: 0, types: [] };
      stats.count++;
      // A snake is a penalty: the recorded player pays everyone (as in the money).
      stats.earnings += (isPenaltyPropBet(bet.type) ? -1 : 1) * bet.stakes * (players.length - 1);
      stats.types.push(bet.type);
      playerStats.set(bet.winnerId!, stats);
    });
    return { totalBets: wonBets.length, playerStats };
  }, [propBets, players.length, round]);

  const hasPropBets = propBets.length > 0;
  const hasStrokePlay = round.strokePlay;
  const customGames = (round.games ?? []).filter(g => g.type === 'custom' && g.spec);

  if (!skinsGame && !nassauGame && !stablefordGame && !bestBallGame && !wolfGame && !vegasGame && !ninesGame && !defenderGame && !sixesGame && !hasMatchPlay && !hasPropBets && !hasStrokePlay && !houseGameEntry && !customGames.length)
    return null;

  const handleConfirmPress = () => {
    if (pressConfirmPlayer && nassauGame && press) {
      onAddPress(createPress(pressConfirmPlayer.id, press.startHole, nassauGame.stakes));
      setPressConfirmPlayer(null);
    }
  };

  // Collect visible sections to know where to insert dividers
  const sections: React.ReactNode[] = [];

  if (houseGameEntry && houseGameResult) {
    sections.push(
      <HouseGameSection key="house" result={houseGameResult} players={players} holeInfo={round.holeInfo} currentHole={currentHole} pressThreshold={autoPressThreshold} existingPresses={round.presses || []} totalHoles={round.holes} onAutoPress={onAddPress} stake={houseGameEntry.stakes || 1} />
    );
  }

  if (hasMatchPlay && matchPlayResult) {
    sections.push(<MatchPlaySection key="match" matchGame={matchGame} matchPlayResult={matchPlayResult} players={players} strokes={matchStrokes} />);
  }
  if (matchGame && results.matchPairs) {
    sections.push(<PairBetsSection key="match-pairs" title={`Match $${matchGame.stakes}`} net={gameIsNet(matchGame)} players={players}
      pairs={results.matchPairs.map(p => ({ players: p.players, lines: [{ label: 'Match', text: p.result.holesPlayed ? p.result.statusText : 'Not started' }] }))} />);
  }
  if (nassauGame && results.nassauPairs && players.length > 2) {
    sections.push(<PairBetsSection key="nassau-pairs" title={`Nassau $${nassauGame.stakes}`} net={gameIsNet(nassauGame)} players={players}
      pairs={results.nassauPairs.map(p => ({ players: p.players, lines: nassauLines(p, players) }))} />);
  }

  if (nassauGame && nassauResult) {
    sections.push(
      <NassauSectionWithScores key="nassau" nassauGame={nassauGame} nassauResult={nassauResult} players={players} round={round} scores={scores} strokes={strokesForGame(nassauGame, live.players, round.holeInfo)} pair={results.nassauPairs?.[0]} press={press} onPressClick={setPressConfirmPlayer} />
    );
  }

  if (skinsGame && skinsResult) {
    sections.push(<SkinsSection key="skins" skinsGame={skinsGame} skinsResult={skinsResult} players={players} />);
  }

  if (stablefordGame && stablefordResult) {
    sections.push(<StablefordSection key="stableford" stablefordGame={stablefordGame} stablefordResult={stablefordResult} />);
  }

  if (bestBallGame && bestBallResult) {
    sections.push(<BestBallSection key="bestball" bestBallGame={bestBallGame} bestBallResult={bestBallResult} />);
  }

  if (wolfGame && wolfResult) {
    sections.push(<WolfSection key="wolf" wolfGame={wolfGame} wolfResult={wolfResult} players={players} currentHole={currentHole} totalHoles={round.holes} pickNeeded={wolfPickNeeded} />);
  }

  if (vegasGame && vegasResult) {
    sections.push(<VegasSection key="vegas" vegasGame={vegasGame} vegasResult={vegasResult} players={players} />);
  }

  if (ninesGame && ninesResult) {
    sections.push(<NinesSection key="nines" ninesGame={ninesGame} ninesResult={ninesResult} players={players} />);
  }

  if (defenderGame && defenderResult) {
    sections.push(<DefenderSection key="defender" defenderGame={defenderGame} defenderResult={defenderResult} players={players} currentHole={currentHole} />);
  }

  if (sixesGame && sixesResult) {
    sections.push(<SixesSection key="sixes" sixesGame={sixesGame} sixesResult={sixesResult} players={players} />);
  }

  for (const g of customGames) {
    sections.push(<CustomGameSection key={`custom-${g.id}`} game={g} players={players} scores={scores} holeInfo={round.holeInfo} />);
  }

  if (hasStrokePlay && players.length > 0) {
    sections.push(<StrokePlaySection key="stroke" players={players} />);
  }

  // Custom rules reminder section (AI-created rules that need manual tracking)
  const customRules = (houseGameEntry?.activePrimitives ?? []).filter(isCustomPrimitive);
  if (customRules.length > 0) {
    sections.push(
      <div key="custom-rules">
        <div className="flex items-center gap-2 mb-2">
          <div className="w-4 h-4 rounded-md bg-[#BEF264] flex items-center justify-center">
            <Sparkles className="w-2.5 h-2.5 text-[#0F1F17]" />
          </div>
          <span className="text-[12px] font-bold text-foreground">Custom rules</span>
          <span className="ml-auto text-[12px] font-bold text-muted-foreground">Settle manually</span>
        </div>
        <div className="space-y-1.5">
          {customRules.map(rule => {
            const label = rule.label ?? rule.id.replace('custom_', '').replace(/_/g, ' ');
            const desc = rule.description ?? '';
            const val = rule.value;
            return (
              <div key={rule.id} className="rounded-[14px] bg-[#BEF264]/10 border border-[#BEF264]/40 px-3 py-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex-1 min-w-0">
                    <span className="text-[12px] font-bold text-foreground block">{label}</span>
                    {desc && <span className="text-[11px] text-muted-foreground leading-snug">{desc}</span>}
                  </div>
                  {val != null && (
                    <span className="text-[12px] font-extrabold text-foreground flex-shrink-0">${val}</span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  if (hasPropBets && propBetsSummary) {
    sections.push(<PropBetsSection key="props" propBets={propBets} propBetsSummary={propBetsSummary} players={players} />);
  }

  return (
    <>
      <GameCard className="overflow-hidden p-0">
        <button onClick={() => setIsExpanded(!isExpanded)} className="w-full px-4 py-3 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <LiveDot />
            <span className="text-[17px] font-bold tracking-[-0.01em] text-[#0F1F17]">Games</span>
            <span className="text-[11px] text-[#5A6B61] font-medium">{sections.length} active</span>
          </div>
          {isExpanded ? <ChevronUp className="w-4 h-4 text-[#5A6B61]" /> : <ChevronDown className="w-4 h-4 text-[#5A6B61]" />}
        </button>

        <AnimatePresence>
          {isExpanded && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.22, ease: [0.4, 0, 0.2, 1] }}
              className="overflow-hidden"
            >
              <div className="px-4 pb-4 space-y-0">
                {sections.map((section, i) => (
                  <div key={i}>
                    {i > 0 && <Divider />}
                    <div className={i > 0 ? 'pt-4' : 'pt-1'}>{section}</div>
                  </div>
                ))}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </GameCard>

      <AlertDialog open={!!pressConfirmPlayer} onOpenChange={() => setPressConfirmPlayer(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Confirm press</AlertDialogTitle>
            <AlertDialogDescription>
              {pressConfirmPlayer?.name} wants to press for ${nassauGame?.stakes} starting from hole {press?.startHole}?
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleConfirmPress}>Press</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
