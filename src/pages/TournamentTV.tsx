import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { X } from 'lucide-react';
import { KeepAwake } from '@capacitor-community/keep-awake';
import { useTournament } from '@/hooks/useTournament';
import { formatToPar } from '@/lib/tournament/share';
import { formatPrize } from '@/lib/tournament/live';
import type { Standing } from '@/lib/tournament/types';
import { cn } from '@/lib/utils';

const ROWS = 10;

/**
 * Clubhouse TV / iPad leaderboard: big type, live, pages through the field every
 * 10 seconds, keeps the screen awake. Open it on a tablet and AirPlay it to a TV.
 */
export default function TournamentTV() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { board, standings, view, final, live } = useTournament(id);
  const [page, setPage] = useState(0);
  const [panel, setPanel] = useState(0);

  useEffect(() => {
    KeepAwake.keepAwake().catch(() => undefined);
    return () => { KeepAwake.allowSleep().catch(() => undefined); };
  }, []);
  const pages = Math.max(1, Math.ceil(standings.length / ROWS));
  useEffect(() => {
    const t = setInterval(() => { setPage(p => (p + 1) % pages); setPanel(p => p + 1); }, 10_000);
    return () => clearInterval(t);
  }, [pages]);

  if (!board || !view) {
    return <div className="fixed inset-0 bg-primary text-primary-foreground flex items-center justify-center text-[24px] font-bold">Loading leaderboard…</div>;
  }
  const t = board.tournament;
  const rows = standings.slice((page % pages) * ROWS, (page % pages) * ROWS + ROWS);
  const panels = [
    view.ryder && 'ryder', view.skins && view.skins.wins.length && 'skins', view.contests.some(c => c.winnerName) && 'contests', view.teams && 'teams',
  ].filter(Boolean) as string[];
  const side = panels.length ? panels[panel % panels.length] : null;

  return (
    <div className="fixed inset-0 bg-primary text-primary-foreground overflow-hidden flex flex-col p-[max(env(safe-area-inset-top),24px)_max(env(safe-area-inset-right),28px)_max(env(safe-area-inset-bottom),24px)_max(env(safe-area-inset-left),28px)]">
      <header className="flex items-center justify-between gap-4">
        <div className="min-w-0">
          <p className="text-[clamp(14px,1.6vw,22px)] text-on-forest-muted font-semibold">{final ? 'Final results' : live === 'live' ? '● Live leaderboard' : 'Leaderboard'}</p>
          <h1 className="text-[clamp(28px,4vw,64px)] font-extrabold leading-tight truncate">{t.name}</h1>
        </div>
        <div className="flex items-center gap-4">
          {view.pot > 0 && <p className="text-right"><span className="block text-[clamp(12px,1.3vw,18px)] text-on-forest-muted">Pot</span><span className="text-[clamp(22px,3vw,44px)] font-extrabold tabular-nums">{formatPrize(view.pot)}</span></p>}
          <button onClick={() => navigate(-1)} aria-label="Close TV leaderboard" className="w-12 h-12 rounded-full bg-white/10 flex items-center justify-center"><X className="w-6 h-6" /></button>
        </div>
      </header>
      <main className={cn('mt-4 flex-1 grid gap-6 min-h-0', side ? 'md:grid-cols-[1.6fr_1fr]' : '')}>
        <ol aria-label="Leaderboard" className="space-y-2 min-h-0">
          {rows.map(s => <TvRow key={s.entrantKey} s={s} stableford={t.format === 'stableford'} pay={view.winnings.get(s.entrantKey) ?? 0} />)}
          {pages > 1 && <li className="text-center text-on-forest-muted text-[clamp(12px,1.2vw,18px)]">Page {(page % pages) + 1} of {pages}</li>}
        </ol>
        {side && (
          <aside className="hidden md:block rounded-[24px] bg-white/10 p-5 min-h-0 overflow-hidden" aria-label="Side games">
            {side === 'ryder' && view.ryder && (
              <div className="text-center">
                <p className="text-[clamp(16px,1.6vw,24px)] font-bold">Ryder Cup</p>
                <p className="mt-3 text-[clamp(44px,6vw,96px)] font-extrabold tabular-nums">{view.ryder.points.projectedA} – <span className="text-gold">{view.ryder.points.projectedB}</span></p>
                <p className="text-on-forest-muted">{t.config.ryder.nameA} v {t.config.ryder.nameB}</p>
              </div>
            )}
            {side === 'skins' && view.skins && (
              <><p className="text-[clamp(16px,1.6vw,24px)] font-bold mb-3">Skins</p>
                {view.skins.wins.slice(0, 9).map(w => <p key={`${w.day}${w.hole}`} className="text-[clamp(15px,1.5vw,22px)] py-1">#{w.hole} · {w.name}</p>)}</>
            )}
            {side === 'contests' && (
              <><p className="text-[clamp(16px,1.6vw,24px)] font-bold mb-3">Contests</p>
                {view.contests.filter(c => c.winnerName).map(c => <p key={`${c.contest.id}${c.hole}`} className="text-[clamp(15px,1.5vw,22px)] py-1">{c.contest.type === 'ctp' ? 'Closest' : 'Long drive'} #{c.hole} · {c.winnerName}</p>)}</>
            )}
            {side === 'teams' && view.teams && (
              <><p className="text-[clamp(16px,1.6vw,24px)] font-bold mb-3">Teams</p>
                {view.teams.slice(0, 8).map(s => <p key={s.entrantKey} className="flex justify-between text-[clamp(15px,1.5vw,22px)] py-1"><span className="truncate">{s.position} {s.name}</span><span className="tabular-nums font-bold">{t.format === 'stableford' ? s.points : formatToPar(s.toPar)}</span></p>)}</>
            )}
          </aside>
        )}
      </main>
    </div>
  );
}

function TvRow({ s, stableford, pay }: { s: Standing; stableford: boolean; pay: number }) {
  return (
    <li className="grid grid-cols-[4ch_1fr_auto_auto] items-center gap-4 rounded-[18px] bg-white/[0.07] px-5 py-[clamp(8px,1vh,14px)]">
      <span className="text-[clamp(20px,2.4vw,36px)] font-extrabold tabular-nums text-gold">{s.position || '–'}</span>
      <span className="text-[clamp(20px,2.4vw,36px)] font-bold truncate">{s.name}</span>
      <span className="text-[clamp(14px,1.4vw,22px)] text-on-forest-muted tabular-nums">{s.holesPlayed === 0 ? '' : s.holesPlayed >= 18 ? 'F' : `Thru ${s.holesPlayed}`}{pay ? ` · ${formatPrize(pay)}` : ''}</span>
      <span className={cn('min-w-[3ch] text-right text-[clamp(22px,2.8vw,42px)] font-extrabold tabular-nums', !stableford && s.toPar < 0 && 'text-gold')}>
        {s.holesPlayed === 0 ? '–' : stableford ? s.points : formatToPar(s.toPar)}
      </span>
    </li>
  );
}
