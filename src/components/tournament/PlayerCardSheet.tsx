import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import type { Standing, TournamentCard, TournamentFormat } from '@/lib/tournament/types';
import { ScoreValue } from './TournamentParts';
import { cn } from '@/lib/utils';

/** One player's hole-by-hole card(s) in the tournament, opened from the leaderboard. */
export function PlayerCardSheet({ standing, cards, format, onClose }: {
  standing: Standing | null; cards: TournamentCard[]; format: TournamentFormat; onClose: () => void;
}) {
  return (
    <Sheet open={!!standing} onOpenChange={open => { if (!open) onClose(); }}>
      <SheetContent side="bottom" className="rounded-t-[24px] max-h-[85vh] overflow-y-auto pb-[max(calc(env(safe-area-inset-bottom)+16px),24px)]">
        {standing && (
          <>
            <SheetHeader className="text-left">
              <SheetTitle className="text-[22px] font-extrabold">{standing.name}</SheetTitle>
              <SheetDescription>
                {standing.position ? `Position ${standing.position}` : 'Not started'}
                {standing.holesPlayed ? ` · thru ${standing.holesPlayed}` : ''}
              </SheetDescription>
            </SheetHeader>
            <div className="mt-3 flex items-baseline gap-3">
              <ScoreValue s={standing} format={format} className="text-[40px] font-extrabold tabular-nums" />
              <span className="text-[15px] text-muted-foreground">
                {format === 'stableford' ? 'points' : format === 'net' ? `${standing.net} net · ${standing.gross} gross` : `${standing.gross} gross`}
              </span>
            </div>
            {cards.map((card, i) => (
              <CardGrid key={card.roundId} card={card} label={cards.length > 1 ? `Round ${i + 1}` : undefined} />
            ))}
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}

function CardGrid({ card, label }: { card: TournamentCard; label?: string }) {
  const nines = [card.pars.slice(0, 9), card.pars.slice(9, 18)].filter(n => n.length);
  return (
    <div className="mt-4 space-y-2">
      {label && <p className="text-[13px] font-semibold text-muted-foreground">{label}</p>}
      {nines.map((pars, n) => (
        <div key={n} className="rounded-[16px] border border-border overflow-hidden" role="table" aria-label={n ? 'Back nine' : 'Front nine'}>
          <div className="grid grid-cols-9 bg-muted/50 text-[11px] font-semibold text-muted-foreground" role="row">
            {pars.map((_, h) => <span key={h} role="columnheader" className="text-center py-1">{n * 9 + h + 1}</span>)}
          </div>
          <div className="grid grid-cols-9 text-[11px] text-muted-foreground" role="row">
            {pars.map((p, h) => <span key={h} role="cell" className="text-center">{p}</span>)}
          </div>
          <div className="grid grid-cols-9 text-[16px] font-bold tabular-nums" role="row">
            {pars.map((par, h) => {
              const g = card.gross[n * 9 + h];
              const d = g == null ? 0 : g - par;
              return (
                <span key={h} role="cell" className="flex items-center justify-center py-1.5">
                  <span className={cn('w-7 h-7 flex items-center justify-center',
                    g == null && 'text-muted-foreground',
                    d < 0 && 'text-loss rounded-full ring-2 ring-loss/60',
                    d > 0 && 'ring-1 ring-foreground/30 rounded-[4px]')}>
                    {g ?? '·'}
                  </span>
                </span>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}
