import { motion } from 'framer-motion';
import { Crown, Dog } from 'lucide-react';
import { Round, PlayerWithScores } from '@/types/golf';
import { WolfResult, wolfForHole } from '@/lib/games/wolf';
import { cn } from '@/lib/utils';
import { LiveDot, NetBadge, SPRING } from './shared';
import { formatMoney } from '@/lib/formatMoney';

export function WolfSection({
  wolfGame,
  wolfResult,
  players,
  currentHole,
  totalHoles = 18,
  pickNeeded = [],
}: {
  wolfGame: NonNullable<Round['games']>[number];
  wolfResult: WolfResult;
  players: PlayerWithScores[];
  currentHole: number;
  totalHoles?: number;
  /** Scored holes with no recorded pick: not counted in the money yet. */
  pickNeeded?: number[];
}) {
  const pick = wolfGame.wolfPicks?.find(p => p.holeNumber === currentHole);
  const currentWolf = (pick && players.find(p => p.id === pick.wolfId))
    || wolfForHole(players, currentHole, wolfResult.results, totalHoles);
  const lastHoleResult = wolfResult.results[wolfResult.results.length - 1];

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between mb-0">
        <div className="flex items-center gap-2">
          <LiveDot />
          <span className="text-[15px] font-semibold text-[#0F1F17]">
            Wolf ${wolfGame.stakes}/pt
          </span>
          {wolfGame.useNet && <NetBadge />}
        </div>
        <span className="text-[12px] text-[#5A6B61]">Thru {wolfResult.holesPlayed}</span>
      </div>

      {/* Current wolf */}
      {currentWolf && (
        <div className="flex items-center gap-2 px-3 py-2 rounded-[14px] bg-[#0F1F17] text-white">
          <Crown className="w-4 h-4 text-[#BEF264] shrink-0" aria-hidden />
          <div className="flex-1">
            <p className="text-[12px] font-semibold text-white/50">
              Wolf · hole {currentHole}
            </p>
            <p className="text-sm font-bold">{currentWolf.name}</p>
          </div>
          {wolfResult.carryover > 0 && (
            <span className="text-[12px] font-bold px-2 py-0.5 bg-[#BEF264] text-[#0F1F17] rounded-full">
              {wolfResult.carryover} carry
            </span>
          )}
        </div>
      )}

      {pickNeeded.length > 0 && (
        <p
          data-testid="wolf-pick-needed"
          className="px-3 py-2 rounded-[14px] bg-[#FDECEA] text-[13px] font-semibold text-[#B42318]"
        >
          {pickNeeded.length === 1 ? 'Hole' : 'Holes'} {pickNeeded.join(', ')} {pickNeeded.length === 1 ? 'needs' : 'need'} the wolf's pick. Not counted until it's in.
        </p>
      )}

      {/* Last hole context */}
      {lastHoleResult && (
        <div className="flex items-center gap-2 px-3 py-2 rounded-[14px] bg-[#FAFAF7] text-xs text-[#5A6B61]">
          <Dog className="w-3.5 h-3.5 text-[#5A6B61] shrink-0" />
          <span>
            H{lastHoleResult.holeNumber}:
            {lastHoleResult.isBlindWolf
              ? ' Blind Wolf'
              : lastHoleResult.partnerId === null
              ? ' Lone Wolf'
              : ' Wolf + Partner'}
            {' '}· {lastHoleResult.winningTeam === 'wolf' ? 'Wolf wins' : lastHoleResult.winningTeam === 'hunters' ? 'Hunters win' : 'Push'}
            {' '}· {lastHoleResult.points} pt{lastHoleResult.points !== 1 ? 's' : ''}
          </span>
        </div>
      )}

      {/* Standings */}
      <div className="space-y-1.5">
        {wolfResult.standings
          .slice()
          .sort((a, b) => b.earnings - a.earnings)
          .map((standing, index) => {
            const isFirst = index === 0;
            return (
              <motion.div
                key={standing.playerId}
                layout
                transition={SPRING}
                className="flex items-center gap-3 px-3 py-2 rounded-[14px] bg-[#FAFAF7]"
              >
                <span className="text-[11px] font-bold w-4 text-center text-[#5A6B61]">
                  {index + 1}
                </span>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-semibold text-[#0F1F17] truncate">
                    {standing.playerName?.split(' ')[0] ?? standing.playerName}
                    {standing.loneWolfWins > 0 && (
                      <span className="ml-1 text-[11px] font-bold text-[#14532D]">
                        🐺{standing.loneWolfWins}
                      </span>
                    )}
                  </p>
                  <p className="text-[12px] text-[#5A6B61]">
                    {standing.totalPoints} pts · Wolf {standing.timesAsWolf}×
                  </p>
                </div>
                <span
                  className={cn(
                    'text-sm font-bold tabular-nums',
                    standing.earnings > 0 && 'text-[#14532D]',
                    standing.earnings < 0 && 'text-[#B42318]',
                    standing.earnings === 0 && 'text-[#5A6B61]',
                  )}
                >
                  {formatMoney(standing.earnings)}
                </span>
              </motion.div>
            );
          })}
      </div>
    </div>
  );
}
