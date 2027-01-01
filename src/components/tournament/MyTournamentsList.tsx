import { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronRight, Trophy } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { useMyTournaments } from '@/hooks/useTournament';
import { seasonStandings } from '@/lib/tournament/season';
import { formatPrize } from '@/lib/tournament/live';
import { cn } from '@/lib/utils';

const FORMAT = { net: 'Net', gross: 'Gross', stableford: 'Stableford' } as const;

/** Tournaments the user started or played in, plus season standings for each league. */
export function MyTournamentsList() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { tournaments } = useMyTournaments();
  const seasons = useMemo(() => {
    const by = new Map<string, typeof tournaments>();
    for (const t of tournaments) if (t.config.series) by.set(t.config.series, [...(by.get(t.config.series) ?? []), t]);
    return [...by].map(([name, list]) => ({
      name,
      events: list.length,
      finished: list.filter(t => t.config.results).length,
      rows: seasonStandings(list.map(t => ({ results: t.config.results }))),
    }));
  }, [tournaments]);
  if (!tournaments.length) return null;
  const me = user ? `u:${user.id}` : '';
  return (
    <>
      {seasons.map(s => (
        <section key={s.name} className="space-y-2" aria-label={`${s.name} standings`}>
          <div className="flex items-baseline justify-between">
            <p className="text-[14px] font-semibold text-foreground">{s.name}</p>
            <p className="text-[12px] text-muted-foreground">{s.finished} of {s.events} events finished</p>
          </div>
          {s.rows.length === 0 ? (
            <p className="rounded-[20px] border border-dashed border-border p-4 text-[14px] text-muted-foreground">Standings start when the first event is finished. Winner 100 points, 2nd 80, 3rd 65…</p>
          ) : (
            <ol className="rounded-[20px] border border-border bg-card divide-y divide-border overflow-hidden">
              {s.rows.slice(0, 10).map(r => (
                <li key={r.key} className={cn('grid grid-cols-[2.5ch_1fr_auto] items-center gap-3 px-4 min-h-[52px]', r.key === me && 'bg-gold/25')}>
                  <span className="text-[15px] font-bold tabular-nums">{r.place}</span>
                  <span className="min-w-0">
                    <span className="block text-[15px] font-semibold truncate">{r.name}</span>
                    <span className="block text-[12px] text-muted-foreground">{r.events} {r.events === 1 ? 'event' : 'events'}{r.wins ? ` · ${r.wins} ${r.wins === 1 ? 'win' : 'wins'}` : ''}{r.money ? ` · ${formatPrize(r.money)}` : ''}</span>
                  </span>
                  <span className="text-[17px] font-extrabold tabular-nums">{r.points}</span>
                </li>
              ))}
            </ol>
          )}
        </section>
      ))}
      <section className="space-y-2" aria-label="Your tournaments">
        <p className="text-[14px] font-semibold text-foreground">Your tournaments</p>
        <ul className="rounded-[20px] border border-border bg-card divide-y divide-border overflow-hidden">
          {tournaments.slice(0, 12).map(t => (
            <li key={t.id}>
              <button onClick={() => navigate(`/tournament/${t.id}`)} className="w-full min-h-[56px] px-4 flex items-center gap-3 text-left touch-manipulation">
                <Trophy className={cn('w-4 h-4 shrink-0', t.status === 'complete' ? 'text-muted-foreground' : 'text-primary')} />
                <span className="flex-1 min-w-0">
                  <span className="block text-[15px] font-semibold text-foreground truncate">{t.name}</span>
                  <span className="block text-[12px] text-muted-foreground">
                    {FORMAT[t.format]}{t.createdAt ? ` · ${new Date(t.createdAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}` : ''}
                    {t.status === 'complete' ? ` · Final${t.config.results?.[0] ? `: ${t.config.results[0].name}` : ''}` : ''}
                  </span>
                </span>
                <ChevronRight className="w-4 h-4 text-muted-foreground" />
              </button>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}
