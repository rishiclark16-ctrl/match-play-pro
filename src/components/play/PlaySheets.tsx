import { useEffect, useState } from 'react';
import { Check, Search, Loader2, MapPin } from 'lucide-react';
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet';
import { fdInput } from '@/components/golf/setupStyles';
import { cn } from '@/lib/utils';
import { courseDisplayName, type CourseCandidate } from '@/lib/roundPlan/courseMatch';
import { searchCoursesApi } from '@/lib/roundPlan/courseApi';
import type { CourseTee } from '@/lib/roundPlan/buildDraft';
import type { FriendLike } from '@/lib/roundPlan/names';

function SheetShell({ open, onOpenChange, title, children }: {
  open: boolean; onOpenChange: (o: boolean) => void; title: string; children: React.ReactNode;
}) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="bottom" aria-describedby={undefined} className="rounded-t-[28px] p-0 bg-background">
        <div className="mx-auto mt-3 h-1.5 w-10 rounded-full bg-border" aria-hidden="true" />
        <SheetTitle className="pl-5 pr-16 pt-4 pb-3 text-[20px]">{title}</SheetTitle>
        <div className="px-5" style={{ paddingBottom: 'max(1.5rem, env(safe-area-inset-bottom))' }}>{children}</div>
      </SheetContent>
    </Sheet>
  );
}

function Row({ selected, onClick, title, sub }: { selected?: boolean; onClick: () => void; title: string; sub?: string }) {
  return (
    <button
      onClick={onClick}
      className={cn(
        'w-full min-h-[56px] rounded-[16px] border px-4 py-3 text-left flex items-center gap-3',
        selected ? 'border-primary bg-primary/[0.06]' : 'border-border bg-card',
      )}
    >
      <span className="flex-1 min-w-0">
        <span className="block text-[16px] font-semibold text-foreground truncate">{title}</span>
        {sub && <span className="block text-[13px] text-muted-foreground truncate">{sub}</span>}
      </span>
      {selected && <Check className="h-5 w-5 text-primary" strokeWidth={3} />}
    </button>
  );
}

export function TeeSheet({ open, onOpenChange, tees, current, onPick }: {
  open: boolean; onOpenChange: (o: boolean) => void; tees: CourseTee[]; current: string | null; onPick: (name: string) => void;
}) {
  return (
    <SheetShell open={open} onOpenChange={onOpenChange} title="Tees">
      <div className="space-y-2">
        {[...tees].sort((a, b) => (b.total_yards ?? 0) - (a.total_yards ?? 0)).map(t => (
          <Row
            key={t.tee_name}
            selected={t.tee_name === current}
            onClick={() => onPick(t.tee_name)}
            title={t.tee_name}
            sub={[t.total_yards ? `${t.total_yards.toLocaleString('en-US')} yds` : null, t.slope_rating ? `slope ${t.slope_rating}` : null, t.course_rating ? `rating ${t.course_rating}` : null].filter(Boolean).join(' · ')}
          />
        ))}
      </div>
    </SheetShell>
  );
}

export function FriendSheet({ open, onOpenChange, spoken, friends, current, onPick }: {
  open: boolean; onOpenChange: (o: boolean) => void; spoken: string; friends: FriendLike[];
  current: string | null; onPick: (profileId: string | null) => void;
}) {
  const [q, setQ] = useState('');
  const list = friends.filter(f => f.name.toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <SheetShell open={open} onOpenChange={onOpenChange} title={`Who is “${spoken}”?`}>
      <input value={q} onChange={e => setQ(e.target.value)} placeholder="Search friends" className={cn(fdInput, 'mb-3')} aria-label="Search friends" />
      <div className="space-y-2">
        <Row selected={current === null} onClick={() => onPick(null)} title={`Guest: ${spoken}`} sub="Not on MATCH, or not a friend yet" />
        {list.map(f => (
          <Row key={f.profileId} selected={current === f.profileId} onClick={() => onPick(f.profileId)} title={f.name} sub={f.handicap != null ? `Handicap ${f.handicap}` : undefined} />
        ))}
      </div>
    </SheetShell>
  );
}

export function CourseSheet({ open, onOpenChange, initialQuery, choices, onPick }: {
  open: boolean; onOpenChange: (o: boolean) => void; initialQuery: string; choices: CourseCandidate[];
  onPick: (c: CourseCandidate) => void;
}) {
  const [q, setQ] = useState(initialQuery);
  const [results, setResults] = useState<CourseCandidate[]>(choices);
  const [loading, setLoading] = useState(false);

  useEffect(() => { setResults(choices); }, [choices]);
  useEffect(() => {
    // Opened with nothing to choose from: look the name up instead of saying "No courses found"
    if (!open || q.trim().length < 3 || (q === initialQuery && choices.length > 0)) return;
    let live = true;
    const t = setTimeout(async () => {
      setLoading(true);
      try {
        const r = await searchCoursesApi(q.trim());
        if (live) setResults(r);
      } catch {
        if (live) setResults([]);
      } finally {
        if (live) setLoading(false);
      }
    }, 350);
    return () => { live = false; clearTimeout(t); };
  }, [open, q, initialQuery, choices.length]);

  return (
    <SheetShell open={open} onOpenChange={onOpenChange} title="Which course?">
      <div className="relative mb-3">
        <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
        <input value={q} onChange={e => setQ(e.target.value)} placeholder="Course name" className={cn(fdInput, 'pl-10')} aria-label="Search courses" />
        {loading && <Loader2 className="absolute right-3.5 top-1/2 -translate-y-1/2 h-4 w-4 animate-spin text-muted-foreground" />}
      </div>
      <div className="space-y-2">
        {results.map(c => (
          <button key={c.id} onClick={() => onPick(c)} className="w-full min-h-[56px] rounded-[16px] border border-border bg-card px-4 py-3 text-left flex items-center gap-3">
            <MapPin className="h-4 w-4 flex-shrink-0 text-primary" />
            <span className="min-w-0">
              <span className="block text-[16px] font-semibold text-foreground truncate">{courseDisplayName(c)}</span>
              <span className="block text-[13px] text-muted-foreground truncate">{[c.location?.city, c.location?.state].filter(Boolean).join(', ')}</span>
            </span>
          </button>
        ))}
        {!loading && !results.length && <p className="py-6 text-center text-[14px] text-muted-foreground">No courses found. Try a shorter name</p>}
      </div>
    </SheetShell>
  );
}

const QUICK_AMOUNTS = [1, 2, 5, 10, 20];

/** The amount for one game: quick picks, a typed amount, or no money. */
export function StakeSheet({ open, onOpenChange, title, unit, current, onPick }: {
  open: boolean; onOpenChange: (o: boolean) => void; title: string; unit: string; current: number | null;
  onPick: (amount: number) => void;
}) {
  const [typed, setTyped] = useState('');
  useEffect(() => { if (open) setTyped(current != null && current > 0 ? String(current) : ''); }, [open, current]);
  const value = Number(typed.replace(/[$,\s]/g, ''));
  const valid = typed.trim() !== '' && Number.isFinite(value) && value > 0 && value <= 500;
  return (
    <SheetShell open={open} onOpenChange={onOpenChange} title={title}>
      <div className="flex flex-wrap gap-2 mb-4" role="group" aria-label="Amounts">
        {QUICK_AMOUNTS.map(a => (
          <button
            key={a}
            onClick={() => onPick(a)}
            className={cn('h-11 min-w-[64px] rounded-full border-2 px-4 text-[16px] font-bold tabular-nums',
              current === a ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-card text-foreground')}
          >
            ${a}
          </button>
        ))}
      </div>
      <label className="block text-[13px] font-semibold text-muted-foreground mb-1.5" htmlFor="stake-amount">Or type it ({unit})</label>
      <div className="flex gap-2">
        <input
          id="stake-amount" inputMode="decimal" value={typed} onChange={e => setTyped(e.target.value)} placeholder="$"
          className={cn(fdInput, 'flex-1 tabular-nums')}
        />
        <button
          disabled={!valid} onClick={() => onPick(Math.round(value * 100) / 100)}
          className="h-12 rounded-[14px] bg-primary px-5 text-[16px] font-bold text-primary-foreground disabled:opacity-40"
        >
          Use it
        </button>
      </div>
      {typed.trim() !== '' && !valid && <p className="mt-2 text-[13px] font-semibold text-loss">Between $0.01 and $500</p>}
      <button onClick={() => onPick(0)} className="mt-4 w-full h-11 text-[15px] font-semibold text-foreground">No money, just for fun</button>
    </SheetShell>
  );
}

/** A player's handicap. A plus handicap is typed with the plus: "+2". */
export function HandicapSheet({ open, onOpenChange, name, current, onPick }: {
  open: boolean; onOpenChange: (o: boolean) => void; name: string; current: number | null;
  onPick: (handicap: number | null) => void;
}) {
  const [typed, setTyped] = useState('');
  useEffect(() => { if (open) setTyped(current == null ? '' : current < 0 ? `+${-current}` : String(current)); }, [open, current]);
  const text = typed.trim().replace(',', '.');
  const value = text.startsWith('+') ? -Number(text.slice(1)) : Number(text);
  const valid = text !== '' && text !== '+' && Number.isFinite(value) && value >= -10 && value <= 54;
  return (
    <SheetShell open={open} onOpenChange={onOpenChange} title={`${name} handicap`}>
      <label className="block text-[13px] font-semibold text-muted-foreground mb-1.5" htmlFor="player-handicap">Handicap index</label>
      <div className="flex gap-2">
        <input
          id="player-handicap" inputMode="text" value={typed} onChange={e => setTyped(e.target.value)} placeholder="12.4"
          className={cn(fdInput, 'flex-1 tabular-nums')}
        />
        <button
          disabled={!valid} onClick={() => onPick(Math.round(value * 10) / 10)}
          className="h-12 rounded-[14px] bg-primary px-5 text-[16px] font-bold text-primary-foreground disabled:opacity-40"
        >
          Use it
        </button>
      </div>
      {text !== '' && !valid && <p className="mt-2 text-[13px] font-semibold text-loss">Between +10 and 54</p>}
      <button onClick={() => onPick(null)} className="mt-4 w-full h-11 text-[15px] font-semibold text-foreground">No handicap, no strokes</button>
    </SheetShell>
  );
}

/** Two teams of two: tap a partner for the first player. */
export function TeamSheet({ open, onOpenChange, title, players, onPick }: {
  open: boolean; onOpenChange: (o: boolean) => void; title: string;
  players: { key: string; name: string }[]; onPick: (teams: [string[], string[]]) => void;
}) {
  if (players.length !== 4) return null;
  const [first, ...rest] = players;
  const firstName = (n: string) => n.split(' ')[0];
  return (
    <SheetShell open={open} onOpenChange={onOpenChange} title={title}>
      <p className="mb-3 text-[14px] text-muted-foreground">Who is {firstName(first.name)}’s partner?</p>
      <div className="space-y-2">
        {rest.map(p => {
          const others = rest.filter(o => o.key !== p.key);
          return (
            <Row
              key={p.key}
              onClick={() => onPick([[first.key, p.key], others.map(o => o.key)])}
              title={`${firstName(first.name)} & ${firstName(p.name)}`}
              sub={`vs ${others.map(o => firstName(o.name)).join(' & ')}`}
            />
          );
        })}
      </div>
    </SheetShell>
  );
}
