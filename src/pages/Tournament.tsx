import { useMemo, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { Copy, Monitor, Settings2, Share2 } from 'lucide-react';
import { PageHeader } from '@/components/layout/PageHeader';
import { useGoBack } from '@/hooks/useGoBack';
import { useAuth } from '@/hooks/useAuth';
import { useTournament, useTournamentPosts } from '@/hooks/useTournament';
import { useQueryClient } from '@tanstack/react-query';
import { finishTournament, saveTournamentConfig } from '@/lib/tournament/api';
import { recapText } from '@/lib/tournament/recap';
import { describeConfig, type TournamentConfig } from '@/lib/tournament/config';
import { BoardList, FeedPanel, FlightChips, RyderPanel, SideGamesPanel, TournamentTabs, type TabId } from '@/components/tournament/TournamentPanels';
import { ManageSheet } from '@/components/tournament/ManageSheet';
import { tournamentInviteText } from '@/lib/tournament/share';
import { cardsFor, formatPrize, gapToLead, prizeLadder } from '@/lib/tournament/live';
import { shareInvite } from '@/lib/inviteFriends';
import { capture as trackEvent } from '@/lib/posthog';
import { LiveBadge, PrizeLadder, ScoreValue, WinnerCard } from '@/components/tournament/TournamentParts';
import { PlayerCardSheet } from '@/components/tournament/PlayerCardSheet';

const FORMAT_LABEL = { net: 'Net stroke play', gross: 'Gross stroke play', stableford: 'Stableford' } as const;

/** One live leaderboard across every group in the tournament. */
export default function Tournament() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const goBack = useGoBack();
  const { user } = useAuth();
  const { board, cards, standings, view, final, moves, live, isLoading, error, refetch } = useTournament(id);
  const { posts, refetch: refetchPosts } = useTournamentPosts(id);
  const qc = useQueryClient();
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [tab, setTab] = useState<TabId>('board');
  const [flight, setFlight] = useState(-1);
  const [manage, setManage] = useState(false);
  const myKey = user ? `u:${user.id}` : '';

  const pot = view?.pot ?? 0;
  const prizes = useMemo(() => (board && view && view.flights.length === 1 ? prizeLadder(view.flights[0].pot, board.tournament.payouts) : []), [board, view]);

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
  if (error || !board || !view) {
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
  const me = standings.find(s => s.entrantKey === myKey);
  const winners = final ? standings.filter(s => s.place === 1) : [];
  const groupsLive = board.rounds.filter(r => r.status !== 'complete').length;
  const open = standings.find(s => s.entrantKey === openKey) ?? null;

  const share = async () => {
    const outcome = await shareInvite(tournamentInviteText(t.name, t.joinCode));
    trackEvent('tournament_invite_shared', { outcome });
    if (outcome === 'copied') toast.success('Copied. Paste it to the other groups.');
  };
  const isOrganizer = !!user && user.id === t.createdBy;
  const save = async (config: TournamentConfig) => {
    const r = await saveTournamentConfig(t.id, config);
    if (!r.ok) { toast.error(r.error); return false; }
    await refetch();
    return true;
  };
  const finish = async () => {
    const results = view.overall.map(s => ({ key: s.entrantKey, name: s.name, place: s.place, payout: view.winnings.get(s.entrantKey) ?? 0 }));
    const r = await finishTournament(t.id, t.config, results);
    if (!r.ok) { toast.error(r.error); return; }
    setManage(false);
    trackEvent('tournament_finished', { players: results.length });
    await refetch();
    qc.invalidateQueries({ queryKey: ['my-tournaments'] });
  };
  const shareRecap = async () => {
    const outcome = await shareInvite(recapText(t.name, t.format, view, final));
    trackEvent('tournament_recap_shared', { outcome, final });
    if (outcome === 'copied') toast.success('Recap copied');
  };
  const pickWinner = (contestId: string, hole: number, key: string | null) => {
    const contests = t.config.contests.map(c => {
      if (c.id !== contestId) return c;
      const winners = { ...c.winners };
      if (key) winners[String(hole)] = key; else delete winners[String(hole)];
      return { ...c, winners };
    });
    void save({ ...t.config, contests });
  };
  const tabs: { id: TabId; label: string }[] = [
    { id: 'board', label: 'Leaderboard' },
    ...(view.teams ? [{ id: 'teams' as TabId, label: 'Teams' }] : []),
    ...(view.ryder ? [{ id: 'ryder' as TabId, label: 'Ryder Cup' }] : []),
    ...(view.skins || view.contests.length ? [{ id: 'side' as TabId, label: 'Side games' }] : []),
    { id: 'feed', label: 'Feed' },
  ];
  const shown = flight >= 0 ? view.flights[flight]?.standings ?? [] : standings;
  const myPay = me ? view.winnings.get(me.entrantKey) ?? 0 : 0;
  const settingsLine = describeConfig(t.config);
  const copyCode = async () => {
    try { await navigator.clipboard.writeText(t.joinCode); toast.success('Code copied'); } catch { /* share instead */ share(); }
  };

  return (
    <div className="h-screen bg-background flex flex-col">
      <PageHeader
        title={t.name}
        eyebrow={`${FORMAT_LABEL[t.format]} · ${board.rounds.length} ${board.rounds.length === 1 ? 'group' : 'groups'}`}
        onBack={goBack}
        trailing={
          <div className="flex gap-2">
            <button onClick={() => navigate(`/tournament/${t.id}/tv`)} aria-label="TV leaderboard" className="w-11 h-11 rounded-full bg-card border border-border flex items-center justify-center">
              <Monitor className="w-5 h-5" />
            </button>
            {isOrganizer ? (
              <button onClick={() => setManage(true)} aria-label="Manage tournament" className="w-11 h-11 rounded-full bg-card border border-border flex items-center justify-center">
                <Settings2 className="w-5 h-5" />
              </button>
            ) : (
              <button onClick={share} aria-label="Invite groups" className="w-11 h-11 rounded-full bg-card border border-border flex items-center justify-center">
                <Share2 className="w-5 h-5" />
              </button>
            )}
          </div>
        }
      />
      <main className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-5 pb-32 space-y-4">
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
                  {me.holesPlayed ? `Thru ${me.holesPlayed}` : 'Not started'}{myPay > 0 ? ` · ${final ? 'won' : 'in line for'} ${formatPrize(myPay)}` : ''}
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

        {settingsLine.length > 0 && <p className="text-[13px] text-muted-foreground">{settingsLine.join(' · ')}</p>}
        <TournamentTabs tabs={tabs} value={tab} onChange={setTab} />

        {tab === 'board' && (
          standings.length === 0 ? (
            <div className="rounded-[20px] border border-dashed border-border p-5 text-center">
              <p className="text-[16px] font-semibold text-foreground">No groups yet</p>
              <p className="mt-1 text-[14px] text-muted-foreground">Share the code. Each group's host adds their round, and everyone shows up here.</p>
              <button onClick={share} className="mt-3 min-h-[48px] px-5 rounded-[16px] bg-primary text-primary-foreground font-semibold">Invite groups</button>
            </div>
          ) : (
            <>
              <PrizeLadder prizes={prizes} />
              <FlightChips flights={view.flights} value={flight} onChange={setFlight} />
              <BoardList standings={shown} format={t.format} myKey={myKey} moves={moves} onOpen={setOpenKey} label="Leaderboard" />
            </>
          )
        )}
        {tab === 'teams' && view.teams && <BoardList standings={view.teams} format={t.format} myKey="" label="Teams" />}
        {tab === 'ryder' && <RyderPanel view={view} config={t.config} />}
        {tab === 'side' && <SideGamesPanel view={view} cards={cards} isOrganizer={isOrganizer} onPickWinner={pickWinner} />}
        {tab === 'feed' && user && (
          <FeedPanel tournamentId={t.id} posts={posts} myId={user.id} organizerId={t.createdBy}
            myName={(user.user_metadata?.full_name as string | undefined) ?? me?.name ?? ''} onChanged={refetchPosts} />
        )}

        {standings.length > 0 && tab !== 'feed' && (
          <button onClick={shareRecap} className="w-full min-h-[48px] rounded-[16px] border border-border bg-card font-semibold">
            {final ? 'Share the results' : 'Share the standings'}
          </button>
        )}
        <p className="text-[13px] text-muted-foreground">
          Tap a player for their card. Each group keeps its own games and settle-up.
          {pot > 0 ? ' Payouts show where the pot goes if it ended now; collect entry fees off the app.' : ''}
        </p>
      </main>
      {isOrganizer && (
        <ManageSheet open={manage} onClose={() => setManage(false)} name={t.name} config={t.config} cards={cards}
          final={final} isComplete={t.status === 'complete'} onSave={save} onFinish={finish} />
      )}
      <PlayerCardSheet standing={open} cards={open ? cardsFor(cards, open.entrantKey) : []} format={t.format} onClose={() => setOpenKey(null)} />
    </div>
  );
}
