import { useNavigate } from 'react-router-dom';
import { ChevronRight, Trophy } from 'lucide-react';
import { useMyTournaments } from '@/hooks/useTournament';

const FORMAT = { net: 'Net', gross: 'Gross', stableford: 'Stableford' } as const;

/** Tournaments the user started or played in, so past events have a home. */
export function MyTournamentsList() {
  const navigate = useNavigate();
  const { tournaments } = useMyTournaments();
  if (!tournaments.length) return null;
  return (
    <section className="space-y-2" aria-label="Your tournaments">
      <p className="text-[14px] font-semibold text-foreground">Your tournaments</p>
      <ul className="rounded-[20px] border border-border bg-card divide-y divide-border overflow-hidden">
        {tournaments.slice(0, 8).map(t => (
          <li key={t.id}>
            <button onClick={() => navigate(`/tournament/${t.id}`)} className="w-full min-h-[56px] px-4 flex items-center gap-3 text-left touch-manipulation">
              <Trophy className="w-4 h-4 text-primary shrink-0" />
              <span className="flex-1 min-w-0">
                <span className="block text-[15px] font-semibold text-foreground truncate">{t.name}</span>
                <span className="block text-[12px] text-muted-foreground">
                  {FORMAT[t.format]}{t.createdAt ? ` · ${new Date(t.createdAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}` : ''}
                </span>
              </span>
              <ChevronRight className="w-4 h-4 text-muted-foreground" />
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
