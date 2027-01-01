import { motion, AnimatePresence } from 'framer-motion';
import { ChevronUp, ChevronDown, Trophy } from 'lucide-react';
import type { Standing, TournamentFormat } from '@/lib/tournament/types';
import type { LiveState } from '@/hooks/useTournament';
import { formatToPar } from '@/lib/tournament/share';
import { formatPrize, ordinal } from '@/lib/tournament/live';
import { cn } from '@/lib/utils';

/** Score as the board shows it: to par (red under, like a TV leaderboard) or Stableford points. */
export function ScoreValue({ s, format, className }: { s: Standing; format: TournamentFormat; className?: string }) {
  if (s.holesPlayed === 0) return <span className={cn('text-muted-foreground', className)}>–</span>;
  if (format === 'stableford') return <span className={className}>{s.points}</span>;
  return (
    <span className={cn(s.toPar < 0 ? 'text-loss' : 'text-foreground', className)}>
      {formatToPar(s.toPar)}
    </span>
  );
}

/** "Live" with a pulsing dot when the socket is up; "Updating" when we're re-reading on a timer. */
export function LiveBadge({ live, final, onDark }: { live: LiveState; final: boolean; onDark?: boolean }) {
  if (final) {
    return (
      <span className={cn('inline-flex items-center gap-1.5 rounded-full px-2.5 h-7 text-[12px] font-bold',
        onDark ? 'bg-gold text-primary' : 'bg-primary text-primary-foreground')}>
        Final
      </span>
    );
  }
  const on = live === 'live';
  return (
    <span
      role="status"
      aria-label={on ? 'Live: updates as each group scores' : 'Updating every 20 seconds'}
      className={cn('inline-flex items-center gap-1.5 rounded-full px-2.5 h-7 text-[12px] font-bold',
        onDark ? 'bg-white/10 text-primary-foreground' : 'bg-card border border-border text-foreground')}
    >
      <span className="relative flex h-2 w-2">
        {on && <span className="absolute inline-flex h-full w-full rounded-full bg-gold opacity-75 motion-safe:animate-ping" />}
        <span className={cn('relative inline-flex h-2 w-2 rounded-full', on ? 'bg-gold' : 'bg-muted-foreground')} />
      </span>
      {on ? 'Live' : 'Updating'}
    </span>
  );
}

/** ▲2 / ▼1 beside a player who moved on the last update. */
export function MoveArrow({ delta }: { delta?: number }) {
  return (
    <AnimatePresence>
      {delta ? (
        <motion.span
          key={delta}
          initial={{ opacity: 0, y: delta > 0 ? 4 : -4 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0 }}
          aria-label={delta > 0 ? `Up ${delta}` : `Down ${-delta}`}
          className={cn('inline-flex items-center text-[11px] font-bold', delta > 0 ? 'text-primary' : 'text-loss')}
        >
          {delta > 0 ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          {Math.abs(delta)}
        </motion.span>
      ) : null}
    </AnimatePresence>
  );
}

/** One leaderboard row. Slides to its new place when the board changes. */
export function StandingRow({ s, format, delta, isMe, onOpen }: {
  s: Standing; format: TournamentFormat; delta?: number; isMe: boolean; onOpen: () => void;
}) {
  const thru = s.holesPlayed === 0 ? 'Not started' : s.holesPlayed >= 18 ? 'F' : `Thru ${s.holesPlayed}`;
  // One short line, even on an iPhone SE: the total the format ranks on.
  const detail = s.holesPlayed === 0 ? '' : format === 'gross' ? `${s.gross} gross` : `${s.net} net`;
  return (
    <motion.li layout="position" transition={{ type: 'spring', stiffness: 500, damping: 40 }}>
      <button
        onClick={onOpen}
        aria-label={`${s.name}, ${s.position ? `position ${s.position}` : 'not started'}${s.holesPlayed ? `, ${thru}, ${format === 'stableford' ? `${s.points} points` : formatToPar(s.toPar)}` : ''}. Open card`}
        className={cn('w-full flex items-center gap-3 px-4 min-h-[60px] text-left touch-manipulation',
          isMe && 'bg-gold/25')}
      >
        <span className="w-10 shrink-0 flex flex-col items-start">
          <span className="text-[16px] font-extrabold text-foreground tabular-nums leading-none">{s.position || '–'}</span>
          <MoveArrow delta={delta} />
        </span>
        <span className="flex-1 min-w-0">
          <span className="block text-[16px] font-semibold text-foreground truncate">
            {s.name}{isMe && <span className="ml-1.5 text-[12px] font-bold text-primary">You</span>}
          </span>
          <span className="block text-[13px] text-muted-foreground tabular-nums truncate">
            {thru}{detail ? ` · ${detail}` : ''}
          </span>
        </span>
        {s.payout > 0 && (
          <span className="shrink-0 rounded-full bg-primary/10 px-2 h-6 inline-flex items-center text-[12px] font-bold text-primary tabular-nums">
            {formatPrize(s.payout)}
          </span>
        )}
        <ScoreValue s={s} format={format} className="w-12 shrink-0 text-right text-[22px] font-extrabold tabular-nums" />
      </button>
    </motion.li>
  );
}

/** "1st $120 · 2nd $80 · 3rd $40" as cards. */
export function PrizeLadder({ prizes }: { prizes: { place: number; amount: number }[] }) {
  if (!prizes.length) return null;
  return (
    <div className="flex gap-2 overflow-x-auto -mx-5 px-5 pb-1" aria-label="Prizes">
      {prizes.map(p => (
        <div key={p.place} className={cn('shrink-0 rounded-[16px] px-3.5 py-2.5 min-w-[84px]',
          p.place === 1 ? 'bg-gold text-primary' : 'bg-card border border-border text-foreground')}>
          <p className="text-[12px] font-semibold">{ordinal(p.place)}</p>
          <p className="text-[20px] font-extrabold tabular-nums">{formatPrize(p.amount)}</p>
        </div>
      ))}
    </div>
  );
}

/** The winner (or co-winners) once every group has finished. */
export function WinnerCard({ winners, format }: { winners: Standing[]; format: TournamentFormat }) {
  if (!winners.length) return null;
  const w = winners[0];
  return (
    <div className="rounded-[20px] bg-gold text-primary p-5">
      <div className="flex items-center gap-2 text-[13px] font-bold"><Trophy className="w-4 h-4" />{winners.length > 1 ? 'Tied for the win' : 'Champion'}</div>
      <p className="mt-1 text-[26px] font-extrabold leading-tight">{winners.map(x => x.name).join(' & ')}</p>
      <p className="text-[15px] font-semibold">
        {format === 'stableford' ? `${w.points} points` : `${formatToPar(w.toPar)} · ${format === 'net' ? `${w.net} net` : `${w.gross} gross`}`}
        {w.payout > 0 ? ` · wins ${formatPrize(w.payout)}${winners.length > 1 ? ' each' : ''}` : ''}
      </p>
    </div>
  );
}
