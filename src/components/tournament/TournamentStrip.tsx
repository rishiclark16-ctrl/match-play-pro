import { useNavigate } from 'react-router-dom';
import { ChevronRight, Trophy } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { useTournament } from '@/hooks/useTournament';
import { gapToLead, isFinal, ordinal } from '@/lib/tournament/live';
import { formatToPar } from '@/lib/tournament/share';
import { LiveBadge, ScoreValue } from './TournamentParts';
import { cn } from '@/lib/utils';

/**
 * A live tournament at a glance: where you stand and who leads. On Home it is a
 * forest hero card; on the scorecard a slim bar under the header. Tap to open the board.
 */
/** "1" -> "1st", "T3" stays "T3". */
function placeLabel(position: string): string {
  return /^\d+$/.test(position) ? ordinal(Number(position)) : position;
}

export function TournamentStrip({ tournamentId, variant }: { tournamentId: string; variant: 'home' | 'scorecard' }) {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { board, standings, live } = useTournament(tournamentId);
  if (!board) return null;
  const t = board.tournament;
  const final = isFinal(t.status, board.rounds.map(r => r.status));
  const me = standings.find(s => s.entrantKey === `u:${user?.id}`);
  const leader = standings.find(s => s.place === 1);
  const stableford = t.format === 'stableford';
  const open = () => navigate(`/tournament/${t.id}`);

  if (variant === 'scorecard') {
    return (
      <button
        onClick={open}
        aria-label={`${t.name} leaderboard${me?.position ? `, you are ${placeLabel(me.position)}` : ''}`}
        className="mx-4 mb-2 flex items-center gap-2.5 rounded-[16px] bg-primary text-primary-foreground px-3.5 min-h-[48px] text-left touch-manipulation"
      >
        <Trophy className="w-4 h-4 text-gold shrink-0" />
        <span className="flex-1 min-w-0 truncate text-[14px] font-semibold">{t.name}</span>
        {me?.position ? (
          <span className="flex items-center gap-2 text-[14px] font-extrabold tabular-nums">
            <span className="rounded-full bg-gold text-primary px-2 h-6 inline-flex items-center text-[12px]">{placeLabel(me.position)}</span>
            <span>
              <ScoreValue s={me} format={t.format} className="text-primary-foreground" />
              <span className="ml-1 text-[12px] font-semibold text-on-forest-muted">{t.format === 'stableford' ? 'pts' : t.format}</span>
            </span>
          </span>
        ) : (
          <span className="text-[13px] text-on-forest-muted">Leaderboard</span>
        )}
        <ChevronRight className="w-4 h-4 text-on-forest-muted shrink-0" />
      </button>
    );
  }

  return (
    <button
      onClick={open}
      aria-label={`Open ${t.name} leaderboard`}
      className="w-full rounded-[20px] bg-primary text-primary-foreground p-4 text-left touch-manipulation"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-2 min-w-0">
          <Trophy className="w-4 h-4 text-gold shrink-0" />
          <span className="text-[13px] font-semibold text-on-forest-muted truncate">Tournament · {board.rounds.length} {board.rounds.length === 1 ? 'group' : 'groups'}</span>
        </span>
        <LiveBadge live={live} final={final} onDark />
      </div>
      <p className="mt-1.5 text-[22px] font-extrabold leading-tight truncate">{t.name}</p>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <div className="rounded-[14px] bg-white/10 px-3 py-2">
          <p className="text-[12px] text-on-forest-muted">You</p>
          <p className="text-[18px] font-extrabold tabular-nums">
            {me?.position ? <>{placeLabel(me.position)} · <ScoreValue s={me} format={t.format} className="text-primary-foreground" /></> : '–'}
          </p>
          <p className="text-[12px] text-on-forest-muted truncate">{me ? gapToLead(me, standings, stableford) : 'Not on a card'}</p>
        </div>
        <div className={cn('rounded-[14px] px-3 py-2', final ? 'bg-gold text-primary' : 'bg-white/10')}>
          <p className={cn('text-[12px]', final ? 'text-primary' : 'text-on-forest-muted')}>{final ? 'Winner' : 'Leader'}</p>
          <p className="text-[18px] font-extrabold truncate">{leader?.name.split(' ')[0] ?? '–'}</p>
          <p className={cn('text-[12px] tabular-nums', final ? 'text-primary' : 'text-on-forest-muted')}>
            {leader ? (stableford ? `${leader.points} pts` : formatToPar(leader.toPar)) : 'No scores yet'}
          </p>
        </div>
      </div>
    </button>
  );
}
