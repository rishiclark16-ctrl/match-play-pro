import { PlayerWithScores } from '@/types/golf';
import { PropBet, getPropBetIcon, getPropBetLabel } from '@/types/betting';
import { cn } from '@/lib/utils';
import { LiveDot } from './shared';
import { formatMoney } from '@/lib/formatMoney';

export function PropBetsSection({
  propBets,
  propBetsSummary,
  players,
}: {
  propBets: PropBet[];
  propBetsSummary: { totalBets: number; playerStats: Map<string, { count: number; earnings: number; types: string[] }> };
  players: PlayerWithScores[];
}) {
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between mb-0">
        <div className="flex items-center gap-2">
          <LiveDot />
          <span className="text-[15px] font-semibold text-[#0F1F17]">
            Side bets
          </span>
        </div>
        <span className="text-[12px] text-[#5A6B61]">{propBetsSummary.totalBets} won</span>
      </div>
      <div className="space-y-1.5">
        {players.map(player => {
          const stats = propBetsSummary.playerStats.get(player.id);
          if (!stats) return null;
          return (
            <div
              key={player.id}
              className="flex items-center justify-between px-3 py-2 rounded-[14px] bg-[#FAFAF7]"
            >
              <div className="flex items-center gap-2">
                <span className="text-sm font-medium text-[#0F1F17]">
                  {player.name?.split(' ')[0] ?? player.name}
                </span>
                <div className="flex gap-0.5">
                  {stats.types.slice(0, 4).map((type) => (
                    <span key={type} className="text-xs" title={getPropBetLabel(type as PropBet['type'])}>
                      {getPropBetIcon(type as PropBet['type'])}
                    </span>
                  ))}
                  {stats.types.length > 4 && (
                    <span className="text-[12px] text-[#5A6B61]">+{stats.types.length - 4}</span>
                  )}
                </div>
              </div>
              <span className={cn('text-sm font-bold', stats.earnings < 0 ? 'text-loss' : 'text-[#14532D]')}>
                {formatMoney(stats.earnings)}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
