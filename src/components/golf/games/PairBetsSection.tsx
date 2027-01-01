import type { Player } from '@/types/golf';
import { LiveDot, NetBadge } from './shared';

/** A Nassau or singles match with three or more: every pair's own bets. */
export function PairBetsSection({ title, net, players, pairs }: {
  title: string;
  net: boolean;
  players: Pick<Player, 'id' | 'name'>[];
  pairs: { players: [string, string]; lines: { label: string; text: string }[] }[];
}) {
  const first = (id: string) => (players.find(p => p.id === id)?.name ?? '').split(' ')[0];
  return (
    <div className="space-y-2.5" data-testid="pair-bets">
      <div className="flex items-center gap-2">
        <LiveDot />
        <span className="text-[15px] font-semibold text-[#0F1F17]">{title}</span>
        {net && <NetBadge />}
      </div>
      {pairs.length > 1 && <p className="text-[13px] leading-snug text-[#5A6B61]">Everyone plays everyone. Each pair has its own bets.</p>}
      {pairs.map(pair => (
        <div key={pair.players.join()} className="rounded-[14px] bg-[#FAFAF7] px-3 py-2.5">
          <p className="text-[14px] font-semibold text-[#0F1F17]">{first(pair.players[0])} v {first(pair.players[1])}</p>
          <dl className="mt-1 space-y-0.5">
            {pair.lines.map(line => (
              <div key={line.label} className="flex items-baseline justify-between gap-3">
                <dt className="text-[13px] text-[#5A6B61]">{line.label}</dt>
                <dd className="text-[13px] font-semibold text-[#0F1F17] text-right">{line.text}</dd>
              </div>
            ))}
          </dl>
        </div>
      ))}
    </div>
  );
}
