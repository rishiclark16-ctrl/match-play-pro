import { useEffect, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { cn } from '@/lib/utils';

interface Props {
  selected: string | null;
  onSelect: (roundId: string) => void;
}

interface MyRound { id: string; course_name: string; created_at: string | null }

/** Live rounds you set up, to put into a tournament as your group. */
export function MyRoundPicker({ selected, onSelect }: Props) {
  const { user } = useAuth();
  const [rounds, setRounds] = useState<MyRound[] | null>(null);

  useEffect(() => {
    if (!user) return;
    let live = true;
    supabase
      .from('rounds')
      .select('id, course_name, created_at')
      .eq('created_by', user.id)
      .neq('status', 'complete')
      .order('created_at', { ascending: false })
      .limit(10)
      .then(({ data }) => { if (live) setRounds(data ?? []); });
    return () => { live = false; };
  }, [user]);

  if (rounds === null) return <p className="text-[14px] text-muted-foreground">Loading your rounds…</p>;
  if (rounds.length === 0) {
    return <p className="text-[14px] text-muted-foreground">Set up your group's round first, then add it here.</p>;
  }
  return (
    <div className="space-y-2" role="radiogroup" aria-label="Your round">
      {rounds.map(r => (
        <button
          key={r.id}
          role="radio"
          aria-checked={selected === r.id}
          onClick={() => onSelect(r.id)}
          className={cn(
            'w-full min-h-[56px] rounded-[16px] border px-4 py-3 text-left',
            selected === r.id ? 'border-primary bg-primary/5' : 'border-border bg-card',
          )}
        >
          <p className="text-[16px] font-semibold text-foreground">{r.course_name}</p>
          {r.created_at && (
            <p className="text-[13px] text-muted-foreground">
              {new Date(r.created_at).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })}
            </p>
          )}
        </button>
      ))}
    </div>
  );
}
