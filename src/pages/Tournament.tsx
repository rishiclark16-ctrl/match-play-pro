import { useParams, useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { Share2 } from 'lucide-react';
import { PageHeader } from '@/components/layout/PageHeader';
import { useGoBack } from '@/hooks/useGoBack';
import { useTournament } from '@/hooks/useTournament';
import { formatToPar, tournamentInviteText } from '@/lib/tournament/share';
import { shareInvite } from '@/lib/inviteFriends';
import { capture as trackEvent } from '@/lib/posthog';
import { cn } from '@/lib/utils';

const FORMAT_LABEL = { net: 'Net stroke play', gross: 'Gross stroke play', stableford: 'Stableford' } as const;

/** One leaderboard across every group in the tournament. */
export default function Tournament() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const goBack = useGoBack();
  const { board, standings, isLoading, error, refetch } = useTournament(id);

  if (isLoading) return <div className="min-h-screen bg-background"><PageHeader title="Tournament" onBack={goBack} /><p className="px-5 text-muted-foreground">Loading…</p></div>;
  if (error || !board) {
    return (
      <div className="min-h-screen bg-background">
        <PageHeader title="Tournament" onBack={goBack} />
        <div className="px-5 space-y-3">
          <p className="text-[16px] text-foreground">
            {error ? "Couldn't load this tournament." : 'Only players in the tournament can see it. Add your group with its code.'}
          </p>
          <button onClick={() => (error ? refetch() : navigate('/tournament/new'))} className="min-h-[48px] px-5 rounded-[16px] bg-primary text-primary-foreground font-semibold">
            {error ? 'Try again' : 'Enter a code'}
          </button>
        </div>
      </div>
    );
  }

  const t = board.tournament;
  const pot = t.entryFee * standings.length;
  const share = async () => {
    const outcome = await shareInvite(tournamentInviteText(t.name, t.joinCode));
    trackEvent('tournament_invite_shared', { outcome });
    if (outcome === 'copied') toast.success('Copied. Paste it to the other groups.');
  };

  return (
    <div className="h-screen bg-background flex flex-col">
      <PageHeader
        title={t.name}
        eyebrow={`${FORMAT_LABEL[t.format]} · ${board.rounds.length} ${board.rounds.length === 1 ? 'group' : 'groups'}`}
        onBack={goBack}
        trailing={
          <button onClick={share} aria-label="Invite groups" className="w-11 h-11 rounded-full bg-card border border-border flex items-center justify-center">
            <Share2 className="w-5 h-5" />
          </button>
        }
      />
      <main className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-5 pb-32 space-y-4">
        <div className="rounded-[20px] bg-primary text-primary-foreground p-4 flex items-center justify-between">
          <div>
            <p className="text-[13px] text-on-forest-muted">Code for other groups</p>
            <p className="text-[26px] font-extrabold tracking-[0.15em]">{t.joinCode}</p>
          </div>
          {pot > 0 && (
            <div className="text-right">
              <p className="text-[13px] text-on-forest-muted">Pot</p>
              <p className="text-[26px] font-extrabold">${pot.toLocaleString()}</p>
            </div>
          )}
        </div>

        {standings.length === 0 ? (
          <p className="text-[15px] text-muted-foreground">No groups yet. Share the code; each group's host adds their round.</p>
        ) : (
          <ol className="rounded-[20px] border border-border bg-card divide-y divide-border" aria-label="Leaderboard">
            {standings.map(s => (
              <li key={s.entrantKey} className="flex items-center gap-3 px-4 min-h-[56px]">
                <span className="w-9 text-[15px] font-bold text-muted-foreground">{s.position || '–'}</span>
                <span className="flex-1 min-w-0">
                  <span className="block text-[16px] font-semibold text-foreground truncate">{s.name}</span>
                  <span className="block text-[13px] text-muted-foreground">
                    {s.holesPlayed === 0 ? 'Not started' : `Thru ${s.holesPlayed} · ${s.gross} gross${t.format !== 'gross' ? ` · ${s.net} net` : ''}`}
                  </span>
                </span>
                {s.payout > 0 && <span className="text-[14px] font-semibold text-primary">${s.payout.toFixed(2).replace(/\.00$/, '')}</span>}
                <span className={cn('w-12 text-right text-[20px] font-extrabold', t.format !== 'stableford' && s.toPar < 0 ? 'text-primary' : 'text-foreground')}>
                  {s.holesPlayed === 0 ? '' : t.format === 'stableford' ? s.points : formatToPar(s.toPar)}
                </span>
              </li>
            ))}
          </ol>
        )}
        <p className="text-[13px] text-muted-foreground">
          Each group keeps its own games and settle-up. Payouts shown are where the pot would go if it ended now; collect entry fees off the app.
        </p>
      </main>
    </div>
  );
}
