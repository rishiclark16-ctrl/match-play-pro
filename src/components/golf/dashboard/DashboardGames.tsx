import { Round, Player, Score, Press, PlayerWithScores } from '@/types/golf';
import { GameResults } from '@/hooks/useGameResults';
import { PairBetsSection } from '../games/PairBetsSection';
import { nassauLines } from '@/lib/games/nassauLines';
import { MatchPlayResult } from '@/lib/games/matchPlay';
import { DashboardSkinsCard } from './DashboardSkinsCard';
import { DashboardNassauCard } from './DashboardNassauCard';
import { DashboardMatchPlayCard } from './DashboardMatchPlayCard';
import { DashboardWolfCard } from './DashboardWolfCard';
import { DashboardHouseGameCard } from './DashboardHouseGameCard';

interface DashboardGamesProps {
  round: Round;
  players: Player[];
  gameResults: GameResults | null;
  matchPlayResult: MatchPlayResult | null;
}

export function DashboardGames({ round, players, gameResults, matchPlayResult }: DashboardGamesProps) {
  const hasAnyGame = gameResults || matchPlayResult;

  if (!hasAnyGame) {
    return (
      <div className="px-4 py-12 text-center">
        <p className="text-muted-foreground text-sm">No games were active this round.</p>
      </div>
    );
  }

  return (
    <div className="px-4 pb-6 space-y-4">
      <h3 className="text-[12px] font-bold tracking-[0.1em] text-muted-foreground mb-3">
        Game Results
      </h3>

      {gameResults?.skinsResult && (
        <DashboardSkinsCard result={gameResults.skinsResult} />
      )}

      {gameResults?.matchPairs && (
        <div className="bg-white rounded-2xl border border-border/40 p-4">
          <PairBetsSection title="Match play" net={false} players={players}
            pairs={gameResults.matchPairs.map(p => ({ players: p.players, lines: [{ label: 'Match', text: p.result.holesPlayed ? p.result.statusText : 'Not played' }] }))} />
        </div>
      )}
      {gameResults?.nassauPairs && (
        <div className="bg-white rounded-2xl border border-border/40 p-4">
          <PairBetsSection title="Nassau" net={false} players={players}
            pairs={gameResults.nassauPairs.map(p => ({ players: p.players, lines: nassauLines(p, players) }))} />
        </div>
      )}
      {gameResults?.nassauResult && !gameResults.nassauPairs && (
        <DashboardNassauCard result={gameResults.nassauResult} players={players} />
      )}

      {matchPlayResult && (
        <DashboardMatchPlayCard result={matchPlayResult} players={players} round={round} />
      )}

      {gameResults?.wolfStandings && gameResults.wolfStandings.length > 0 && (
        <DashboardWolfCard standings={gameResults.wolfStandings} />
      )}

      {gameResults?.houseGameResult && (
        <DashboardHouseGameCard result={gameResults.houseGameResult} />
      )}
    </div>
  );
}
