import { useState } from 'react';
import { toast } from 'sonner';
import { Trash2 } from 'lucide-react';
import type { TournamentView } from '@/lib/tournament/board';
import type { Standing, TournamentCard, TournamentFormat } from '@/lib/tournament/types';
import type { TournamentConfig } from '@/lib/tournament/config';
import { formatPrize } from '@/lib/tournament/live';
import { addPost, deletePost, type TournamentPost } from '@/lib/tournament/api';
import { ModerationMenu } from '@/components/social/ModerationMenu';
import { useBlockedUsers } from '@/hooks/useModeration';
import { StandingRow } from './TournamentParts';
import { cn } from '@/lib/utils';

export type TabId = 'board' | 'teams' | 'ryder' | 'side' | 'feed';

/** Segmented tabs; only the tabs this tournament uses are shown. */
export function TournamentTabs({ tabs, value, onChange }: { tabs: { id: TabId; label: string }[]; value: TabId; onChange: (t: TabId) => void }) {
  if (tabs.length < 2) return null;
  return (
    <div role="tablist" aria-label="Tournament sections" className="flex gap-1 rounded-full bg-muted p-1 overflow-x-auto">
      {tabs.map(t => (
        <button key={t.id} role="tab" aria-selected={value === t.id} onClick={() => onChange(t.id)}
          className={cn('flex-1 min-h-[44px] px-3 rounded-full text-[14px] font-semibold whitespace-nowrap',
            value === t.id ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground')}>
          {t.label}
        </button>
      ))}
    </div>
  );
}

export function FlightChips({ flights, value, onChange }: { flights: { name: string }[]; value: number; onChange: (i: number) => void }) {
  if (flights.length < 2) return null;
  const all = [{ name: 'Overall' }, ...flights];
  return (
    <div className="flex gap-2 overflow-x-auto -mx-5 px-5" role="tablist" aria-label="Flights">
      {all.map((f, i) => (
        <button key={f.name} role="tab" aria-selected={value === i - 1} onClick={() => onChange(i - 1)}
          className={cn('min-h-[44px] px-4 rounded-full border text-[14px] font-semibold whitespace-nowrap',
            value === i - 1 ? 'bg-primary text-primary-foreground border-primary' : 'bg-card border-border text-foreground')}>
          {f.name}
        </button>
      ))}
    </div>
  );
}

/** A leaderboard list (players, flights or teams). */
export function BoardList({ standings, format, myKey, moves, onOpen, label }: {
  standings: Standing[]; format: TournamentFormat; myKey: string; moves?: Map<string, number>;
  onOpen?: (key: string) => void; label: string;
}) {
  return (
    <section aria-label={label}>
      <div className="flex items-center justify-between px-1 pb-2 text-[12px] font-semibold text-muted-foreground">
        <span>Pos · {label === 'Teams' ? 'Team' : 'Player'}</span>
        <span>{format === 'stableford' ? 'Points' : 'To par'}</span>
      </div>
      <ol className="rounded-[20px] border border-border bg-card divide-y divide-border overflow-hidden" aria-label={label}>
        {standings.map(s => (
          <StandingRow key={s.entrantKey} s={s} format={format} delta={moves?.get(s.entrantKey)}
            isMe={s.entrantKey === myKey} onOpen={() => onOpen?.(s.entrantKey)} />
        ))}
      </ol>
    </section>
  );
}

/** Ryder Cup: the score in big numbers, then every match. */
export function RyderPanel({ view, config }: { view: TournamentView; config: TournamentConfig }) {
  if (!view.ryder) return null;
  const { points: p, matches } = view.ryder;
  return (
    <div className="space-y-3">
      <section aria-label="Ryder Cup score" className="rounded-[20px] bg-primary text-primary-foreground p-4">
        <div className="grid grid-cols-[1fr_auto_1fr] items-end gap-3 text-center">
          <div><p className="text-[13px] text-on-forest-muted truncate">{config.ryder.nameA}</p><p className="text-[44px] font-extrabold tabular-nums leading-none">{fmtPts(p.projectedA)}</p></div>
          <p className="pb-2 text-[13px] text-on-forest-muted">v</p>
          <div><p className="text-[13px] text-on-forest-muted truncate">{config.ryder.nameB}</p><p className="text-[44px] font-extrabold tabular-nums leading-none text-gold">{fmtPts(p.projectedB)}</p></div>
        </div>
        <p className="mt-3 text-center text-[13px] text-on-forest-muted">
          {matches.length ? `${fmtPts(p.toWin)} to win · decided ${fmtPts(p.a)}–${fmtPts(p.b)}, the rest as they stand` : 'Pick sides in Manage to start the matches'}
        </p>
      </section>
      {matches.length > 0 && (
        <ul className="rounded-[20px] border border-border bg-card divide-y divide-border" aria-label="Matches">
          {matches.map(m => (
            <li key={`${m.roundId}${m.a.join()}`} className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 px-4 min-h-[60px] py-2">
              <span className={cn('text-[14px] font-semibold truncate', m.up > 0 && 'text-primary')}>{m.aNames.join(' & ')}</span>
              <span className={cn('min-w-[64px] text-center rounded-full px-2 py-1 text-[13px] font-bold',
                m.up > 0 ? 'bg-primary text-primary-foreground' : m.up < 0 ? 'bg-gold text-primary' : 'bg-muted text-foreground')}>
                {m.status}{m.result ? '' : m.thru ? ` · ${m.thru}` : ''}
              </span>
              <span className={cn('text-[14px] font-semibold truncate text-right', m.up < 0 && 'text-primary')}>{m.bNames.join(' & ')}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
const fmtPts = (n: number) => (Number.isInteger(n) ? `${n}` : `${Math.floor(n)}½`.replace(/^0½/, '½'));

/** Field skins and contests. The organizer picks contest winners here. */
export function SideGamesPanel({ view, cards, isOrganizer, onPickWinner }: {
  view: TournamentView; cards: TournamentCard[]; isOrganizer: boolean;
  onPickWinner: (contestId: string, hole: number, key: string | null) => void;
}) {
  const entrants = [...new Map(cards.map(c => [c.entrantKey, c.name])).entries()].sort((a, b) => a[1].localeCompare(b[1]));
  return (
    <div className="space-y-4">
      {view.contests.length > 0 && (
        <section aria-label="Contests" className="space-y-2">
          <h2 className="text-[16px] font-bold">Contests</h2>
          <ul className="rounded-[20px] border border-border bg-card divide-y divide-border">
            {view.contests.map(r => (
              <li key={`${r.contest.id}-${r.hole}`} className="flex items-center justify-between gap-3 px-4 min-h-[60px] py-2">
                <div className="min-w-0">
                  <p className="text-[15px] font-semibold">{r.contest.type === 'ctp' ? 'Closest to the pin' : 'Long drive'} · #{r.hole}</p>
                  <p className="text-[13px] text-muted-foreground">{r.prize ? formatPrize(r.prize) : 'Bragging rights'}</p>
                </div>
                {isOrganizer ? (
                  <select aria-label={`Winner, hole ${r.hole}`} value={r.winnerKey ?? ''}
                    onChange={e => onPickWinner(r.contest.id, r.hole, e.target.value || null)}
                    className="min-h-[44px] max-w-[48%] rounded-[12px] border border-border bg-background px-3 text-[15px]">
                    <option value="">No winner yet</option>
                    {entrants.map(([k, n]) => <option key={k} value={k}>{n}</option>)}
                  </select>
                ) : (
                  <span className={cn('text-[15px] font-semibold', !r.winnerName && 'text-muted-foreground')}>{r.winnerName ?? 'Open'}</span>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
      {view.skins && (
        <section aria-label="Skins" className="space-y-2">
          <div className="flex items-baseline justify-between">
            <h2 className="text-[16px] font-bold">Skins</h2>
            <span className="text-[13px] text-muted-foreground">{view.skins.pot ? `${formatPrize(view.skins.pot)} pot${view.skins.perSkin ? ` · ${formatPrize(view.skins.perSkin)} a skin` : ''}` : 'For bragging rights'}</span>
          </div>
          {view.skins.wins.length === 0 ? (
            <p className="rounded-[20px] border border-dashed border-border p-4 text-[14px] text-muted-foreground">No skins yet. A skin needs the lowest score in the whole field on a hole, once every group has played it.</p>
          ) : (
            <ul className="rounded-[20px] border border-border bg-card divide-y divide-border">
              {view.skins.wins.map(w => (
                <li key={`${w.day}${w.hole}`} className="flex items-center justify-between px-4 min-h-[52px]">
                  <span className="text-[15px]"><span className="font-semibold">#{w.hole}</span> · {w.name}</span>
                  <span className="text-[15px] font-bold tabular-nums">{w.score}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}

/** Members' posts, newest first. Report/block on other people's posts; authors and the organizer can delete. */
export function FeedPanel({ tournamentId, posts, myId, myName, organizerId, onChanged }: {
  tournamentId: string; posts: TournamentPost[]; myId: string; myName: string; organizerId: string; onChanged: () => void;
}) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const { isBlocked } = useBlockedUsers();
  const send = async () => {
    setBusy(true);
    const r = await addPost(tournamentId, text, myName);
    setBusy(false);
    if (!r.ok) { toast.error(r.error); return; }
    setText('');
    onChanged();
  };
  const visible = posts.filter(p => !isBlocked(p.authorId));
  return (
    <div className="space-y-3">
      <div className="rounded-[20px] border border-border bg-card p-3">
        <label htmlFor="t-post" className="sr-only">Post to the tournament</label>
        <textarea id="t-post" value={text} onChange={e => setText(e.target.value.slice(0, 500))} rows={2}
          placeholder="Chip-in on 7? Tell the field…" className="w-full resize-none bg-transparent text-[16px] outline-none min-h-[48px]" />
        <div className="flex items-center justify-between">
          <span className="text-[12px] text-muted-foreground">{text.length}/500</span>
          <button onClick={send} disabled={busy || !text.trim()} className="min-h-[44px] px-5 rounded-full bg-primary text-primary-foreground font-semibold disabled:opacity-50">Post</button>
        </div>
      </div>
      {visible.length === 0 ? (
        <p className="text-center text-[14px] text-muted-foreground py-6">No posts yet. Be the first.</p>
      ) : (
        <ul className="space-y-2" aria-label="Posts">
          {visible.map(p => (
            <li key={p.id} className="rounded-[18px] border border-border bg-card p-3">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-[14px] font-semibold">{p.authorName || 'Player'} <span className="font-normal text-muted-foreground">· {timeAgo(p.createdAt)}</span></p>
                  <p className="mt-1 text-[15px] whitespace-pre-wrap break-words">{p.body}</p>
                </div>
                {p.authorId === myId || organizerId === myId ? (
                  <button aria-label="Delete post" onClick={async () => { const r = await deletePost(p.id); if (r.ok) onChanged(); else toast.error(r.error); }}
                    className="w-11 h-11 shrink-0 flex items-center justify-center text-muted-foreground"><Trash2 className="w-4 h-4" /></button>
                ) : (
                  <ModerationMenu target={{ targetType: 'tournament_post', targetId: p.id, targetUserId: p.authorId }} targetName={p.authorName} noun="post" />
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function timeAgo(iso: string): string {
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return 'now';
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86400) return `${Math.floor(s / 3600)}h`;
  return `${Math.floor(s / 86400)}d`;
}
