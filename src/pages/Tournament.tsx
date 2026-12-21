import { useMemo, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { Copy, Share2 } from 'lucide-react';
import { PageHeader } from '@/components/layout/PageHeader';
import { useGoBack } from '@/hooks/useGoBack';
import { useAuth } from '@/hooks/useAuth';
import { useTournament } from '@/hooks/useTournament';
import { tournamentInviteText } from '@/lib/tournament/share';
import { cardsFor, formatPrize, gapToLead, isFinal, prizeLadder } from '@/lib/tournament/live';
import { shareInvite } from '@/lib/inviteFriends';
import { capture as trackEvent } from '@/lib/posthog';
import { LiveBadge, PrizeLadder, ScoreValue, StandingRow, WinnerCard } from '@/components/tournament/TournamentParts';
import { PlayerCardSheet } from '@/components/tournament/PlayerCardSheet';

const FORMAT_LABEL = { net: 'Net stroke play', gross: 'Gross stroke play', stableford: 'Stableford' } as const;

/** One live leaderboard across every group in the tournament. */
export default function Tournament() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const goBack = useGoBack();
  const { user } = useAuth();
  const { board, cards, standings, moves, live, isLoading, error, refetch } = useTournament(id);
  const [openKey, setOpenKey] = useState<string | null>(null);
  const myKey = user ? `u:${user.id}` : '';

  const pot = board ? board.tournament.entryFee * standings.length : 0;
  const prizes = useMemo(() => (board ? prizeLadder(pot, board.tournament.payouts) : []), [board, pot]);

  if (isLoading) {
    return (
      <div className="min-h-screen bg-background">
        <PageHeader title="Tournament" onBack={goBack} />
        <div className="px-5 space-y-3" aria-busy="true" aria-label="Loading">
          <div className="h-[132px] rounded-[20px] bg-muted animate-pulse" />
          {[0, 1, 2, 3].map(i => <div key={i} className="h-[60px] rounded-[16px] bg-muted animate-pulse" />)}
        </div>
      </div>
    );
  }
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
  const final = isFinal(t.status, board.rounds.map(r => r.status));
  const me = standings.find(s => s.entrantKey === myKey);
  const winners = final ? standings.filter(s => s.place === 1) : [];
  const groupsLive = board.rounds.filter(r => r.status !== 'complete').length;
  const open = standings.find(s => s.entrantKey === openKey) ?? null;

  const share = async () => {
    const outcome = await shareInvite(tournamentInviteText(t.name, t.joinCode));
    trackEvent('tournament_invite_shared', { outcome });
    if (outcome === 'copied') toast.success('Copied. Paste it to the other groups.');
  };
  const copyCode = async () => {
    try { await navigator.clipboard.writeText(t.joinCode); toast.success('Code copied'); } catch { /* share instead */ share(); }
  };

  return (
    <div className="min-h-screen bg-background">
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
      <main className="px-5 pb-32 space-y-4">
        {final && <WinnerCard winners={winners} format={t.format} />}

        <section className="rounded-[20px] bg-primary text-primary-foreground p-4" aria-label="Tournament">
          <div className="flex items-center justify-between">
            <LiveBadge live={live} final={final} onDark />
            <span className="text-[13px] text-on-forest-muted">
              {final ? 'Every group has finished' : `${groupsLive} ${groupsLive === 1 ? 'group' : 'groups'} on the course`}
            </span>
          </div>
          {me ? (
            <div className="mt-3 flex items-end justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[13px] text-on-forest-muted">You</p>
                <p className="text-[34px] font-extrabold leading-none tabular-nums">{me.position || '–'}</p>
                <p className="mt-1 text-[14px] font-semibold">{gapToLead(me, standings, t.format === 'stableford')}</p>
              </div>
              <div className="text-right">
                <ScoreValue s={me} format={t.format} className="text-[34px] font-extrabold leading-none tabular-nums text-gold" />
                <p className="mt-1 text-[13px] text-on-forest-muted">
                  {me.holesPlayed ? `Thru ${me.holesPlayed}` : 'Not started'}{me.payout > 0 ? ` · in line for ${formatPrize(me.payout)}` : ''}
                </p>
              </div>
            </div>
          ) : null}
          <div className="mt-4 flex items-center justify-between gap-3 border-t border-white/15 pt-3">
            <button onClick={copyCode} aria-label={`Copy code ${t.joinCode}`} className="min-h-[44px] flex items-center gap-2 text-left">
              <span>
                <span className="block text-[12px] text-on-forest-muted">Code for other groups</span>
                <span className="block text-[22px] font-extrabold tracking-[0.15em]">{t.joinCode}</span>
              </span>
              <Copy className="w-4 h-4 text-on-forest-muted" />
            </button>
            {pot > 0 && (
              <div className="text-right">
                <p className="text-[12px] text-on-forest-muted">Pot</p>
                <p className="text-[22px] font-extrabold tabular-nums">{formatPrize(pot)}</p>
              </div>
            )}
          </div>
        </section>

        <PrizeLadder prizes={prizes} />

        {standings.length === 0 ? (
          <div className="rounded-[20px] border border-dashed border-border p-5 text-center">
            <p className="text-[16px] font-semibold text-foreground">No groups yet</p>
            <p className="mt-1 text-[14px] text-muted-foreground">Share the code. Each group's host adds their round, and everyone shows up here.</p>
            <button onClick={share} className="mt-3 min-h-[48px] px-5 rounded-[16px] bg-primary text-primary-foreground font-semibold">Invite groups</button>
          </div>
        ) : (
          <section aria-label="Leaderboard">
            <div className="flex items-center justify-between px-1 pb-2 text-[12px] font-semibold text-muted-foreground">
              <span>Pos · Player</span>
              <span>{t.format === 'stableford' ? 'Points' : 'To par'}</span>
            </div>
            <ol className="rounded-[20px] border border-border bg-card divide-y divide-border overflow-hidden" aria-label="Leaderboard">
              {standings.map(s => (
                <StandingRow key={s.entrantKey} s={s} format={t.format} delta={moves.get(s.entrantKey)}
                  isMe={s.entrantKey === myKey} onOpen={() => setOpenKey(s.entrantKey)} />
              ))}
            </ol>
          </section>
        )}
        <p className="text-[13px] text-muted-foreground">
          Tap a player for their card. Each group keeps its own games and settle-up.
          {pot > 0 ? ' Payouts show where the pot goes if it ended now; collect entry fees off the app.' : ''}
        </p>
      </main>
      <PlayerCardSheet standing={open} cards={open ? cardsFor(cards, open.entrantKey) : []} format={t.format} onClose={() => setOpenKey(null)} />
    </div>
  );
}
