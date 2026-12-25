import { useState } from 'react';
import { toast } from 'sonner';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import type { TournamentConfig } from '@/lib/tournament/config';
import { describeConfig } from '@/lib/tournament/config';
import type { TournamentCard } from '@/lib/tournament/types';
import { makePairings, pairingsText, parseField } from '@/lib/tournament/pairings';
import { shareInvite } from '@/lib/inviteFriends';
import { cn } from '@/lib/utils';

/** Organizer tools: Ryder Cup sides, pairings and tee times, finishing the tournament. */
export function ManageSheet({ open, onClose, name, config, cards, final, isComplete, onSave, onFinish }: {
  open: boolean; onClose: () => void; name: string; config: TournamentConfig; cards: TournamentCard[];
  final: boolean; isComplete: boolean;
  onSave: (c: TournamentConfig) => Promise<boolean>; onFinish: () => Promise<void>;
}) {
  const [fieldText, setFieldText] = useState(() => config.field.map(f => (f.handicap == null ? f.name : `${f.name} ${f.handicap < 0 ? `+${-f.handicap}` : f.handicap}`)).join('\n'));
  const [size, setSize] = useState(4);
  const [start, setStart] = useState('8:00');
  const [interval, setInterval] = useState(10);
  const [shotgun, setShotgun] = useState(false);
  const entrants = [...new Map(cards.map(c => [c.entrantKey, c.name])).entries()].sort((a, b) => a[1].localeCompare(b[1]));

  const setSide = (key: string, side: 'A' | 'B' | null) => {
    const sides = { ...config.ryder.sides };
    if (side) sides[key] = side; else delete sides[key];
    void onSave({ ...config, ryder: { ...config.ryder, sides } });
  };
  const build = async () => {
    const field = parseField(fieldText);
    if (field.length < 2) { toast.error('Add at least two players, one per line, with handicaps if you have them.'); return; }
    const pairings = makePairings(field, { size, start, interval, shotgun });
    if (await onSave({ ...config, field, pairings })) toast.success(`${pairings.length} groups made`);
  };

  return (
    <Sheet open={open} onOpenChange={o => { if (!o) onClose(); }}>
      <SheetContent side="bottom" onOpenAutoFocus={e => e.preventDefault()} className="rounded-t-[24px] max-h-[90vh] overflow-y-auto pb-[max(calc(env(safe-area-inset-bottom)+16px),24px)]">
        <SheetHeader className="text-left">
          <SheetTitle className="text-[22px] font-extrabold">Manage</SheetTitle>
          <SheetDescription>{describeConfig(config).join(' · ') || 'Standard stroke play'}</SheetDescription>
        </SheetHeader>

        <section className="mt-5 space-y-3" aria-label="Pairings">
          <h3 className="text-[17px] font-bold">Pairings and tee times</h3>
          <p className="text-[14px] text-muted-foreground">One player a line, handicap after the name. Groups are dealt by handicap so every group has a mix and the totals stay close.</p>
          <label htmlFor="field" className="sr-only">Players and handicaps</label>
          <textarea id="field" rows={5} value={fieldText} onChange={e => setFieldText(e.target.value)}
            placeholder={'Sam Park 4\nJack Tran 12.3\nEli Moss +1'} className="w-full rounded-[14px] border border-border bg-card p-3 text-[16px]" />
          <div className="flex flex-wrap gap-2">
            {[2, 3, 4].map(n => (
              <button key={n} onClick={() => setSize(n)} aria-pressed={size === n} className={chip(size === n)}>{n}-balls</button>
            ))}
            <button onClick={() => setShotgun(s => !s)} aria-pressed={shotgun} className={chip(shotgun)}>Shotgun</button>
          </div>
          {!shotgun && (
            <div className="flex gap-3">
              <label className="flex-1 space-y-1"><span className="text-[13px] font-semibold">First tee time</span>
                <input value={start} onChange={e => setStart(e.target.value)} inputMode="numeric" className="w-full min-h-[48px] rounded-[14px] border border-border bg-card px-3 text-[16px]" /></label>
              <label className="flex-1 space-y-1"><span className="text-[13px] font-semibold">Minutes apart</span>
                <input value={interval} onChange={e => setInterval(Math.max(5, Math.min(20, Number(e.target.value) || 10)))} inputMode="numeric" className="w-full min-h-[48px] rounded-[14px] border border-border bg-card px-3 text-[16px]" /></label>
            </div>
          )}
          <button onClick={build} className="w-full min-h-[52px] rounded-[16px] bg-primary text-primary-foreground font-bold">Make the groups</button>
          {config.pairings.length > 0 && (
            <>
              <ol className="rounded-[18px] border border-border bg-card divide-y divide-border" aria-label="Groups">
                {config.pairings.map((p, i) => (
                  <li key={i} className="flex gap-3 px-4 py-3">
                    <span className="w-16 shrink-0 text-[15px] font-bold tabular-nums">{p.time}</span>
                    <span className="text-[15px]">{p.names.join(', ')}</span>
                  </li>
                ))}
              </ol>
              <button onClick={() => shareInvite(pairingsText(name, config.pairings))} className="w-full min-h-[48px] rounded-[16px] border border-border bg-card font-semibold">Share the groups</button>
            </>
          )}
        </section>

        {config.ryder.on && (
          <section className="mt-6 space-y-2" aria-label="Sides">
            <h3 className="text-[17px] font-bold">Sides</h3>
            {entrants.length === 0 ? <p className="text-[14px] text-muted-foreground">Players show up here once their group joins.</p> : (
              <ul className="rounded-[18px] border border-border bg-card divide-y divide-border">
                {entrants.map(([k, n]) => {
                  const side = config.ryder.sides[k] ?? null;
                  return (
                    <li key={k} className="flex items-center justify-between gap-2 px-4 min-h-[56px]">
                      <span className="text-[15px] font-semibold truncate">{n}</span>
                      <span className="flex gap-1">
                        <button onClick={() => setSide(k, side === 'A' ? null : 'A')} aria-pressed={side === 'A'} className={chip(side === 'A')}>{config.ryder.nameA}</button>
                        <button onClick={() => setSide(k, side === 'B' ? null : 'B')} aria-pressed={side === 'B'} className={chip(side === 'B')}>{config.ryder.nameB}</button>
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        )}

        {!isComplete && (
          <section className="mt-6 space-y-2" aria-label="Finish">
            <h3 className="text-[17px] font-bold">Finish the tournament</h3>
            <p className="text-[14px] text-muted-foreground">{final ? 'Every group is done.' : 'Some groups are still playing.'} Finishing breaks ties on the card, locks the results and adds them to the season.</p>
            <button onClick={onFinish} className="w-full min-h-[52px] rounded-[16px] bg-gold text-primary font-bold">Finish and post results</button>
          </section>
        )}
      </SheetContent>
    </Sheet>
  );
}
const chip = (on: boolean) => cn('min-h-[44px] px-3 rounded-full border text-[14px] font-semibold', on ? 'bg-primary text-primary-foreground border-primary' : 'bg-card border-border text-foreground');
