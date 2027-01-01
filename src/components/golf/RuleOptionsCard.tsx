import { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { cn } from '@/lib/utils';
import { ruleChoicesFor, ruleOptionsSummary, type RuleOptions } from '@/lib/games/ruleOptions';
import type { GameConfig } from '@/types/golf';

/** How the round's games are scored: closed by default, because the defaults suit most groups. */
export function RuleOptionsCard({ types, value, onChange }: {
  types: GameConfig['type'][];
  value: RuleOptions;
  onChange: (next: RuleOptions) => void;
}) {
  const [open, setOpen] = useState(false);
  const choices = ruleChoicesFor(types);
  if (!choices.length) return null;
  const changed = ruleOptionsSummary(value, types);
  return (
    <section className="rounded-[20px] border border-border bg-card overflow-hidden" data-testid="rule-options">
      <button type="button" aria-expanded={open} onClick={() => setOpen(o => !o)} className="w-full min-h-[56px] px-4 py-3 flex items-center gap-3 text-left">
        <span className="flex-1 min-w-0">
          <span className="block text-[16px] font-semibold text-foreground">Strokes and scoring</span>
          <span className="block text-[13px] text-muted-foreground truncate">{changed || 'The usual way'}</span>
        </span>
        <ChevronDown className={cn('h-5 w-5 text-muted-foreground transition-transform', open && 'rotate-180')} />
      </button>
      {open && (
        <div className="px-4 pb-4 space-y-4">
          {choices.map(c => (
            <div key={c.key} role="group" aria-label={c.label}>
              <p className="text-[13px] font-semibold text-muted-foreground mb-1.5">{c.label}</p>
              <div className="flex gap-2">
                {c.choices.map(x => (
                  <button
                    key={String(x.value)} type="button" aria-pressed={value[c.key] === x.value}
                    onClick={() => onChange({ ...value, [c.key]: x.value })}
                    className={cn('flex-1 min-h-[44px] rounded-[14px] px-2 text-[14px] font-semibold leading-tight',
                      value[c.key] === x.value ? 'bg-primary text-primary-foreground' : 'bg-muted text-foreground')}
                  >
                    {x.label}
                  </button>
                ))}
              </div>
              {c.hint && <p className="mt-1.5 text-[13px] leading-snug text-muted-foreground">{c.hint}</p>}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
