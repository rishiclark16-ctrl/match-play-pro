import { useEffect, useState } from 'react';
import { Check, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet';
import { useModeration, REPORT_DETAILS_MAX, type ReportReason, type ReportTargetType } from '@/hooks/useModeration';
import { cn } from '@/lib/utils';

export const REPORT_REASONS: { value: ReportReason; label: string }[] = [
  { value: 'harassment', label: 'Harassment or bullying' },
  { value: 'hate', label: 'Hate speech' },
  { value: 'sexual', label: 'Sexual content' },
  { value: 'spam', label: 'Spam' },
  { value: 'violence', label: 'Violence or threats' },
  { value: 'other', label: 'Something else' },
];

export const REPORT_THANKS = "Thanks. We'll review it within 24 hours.";

export interface ReportTarget {
  targetType: ReportTargetType;
  targetId: string;
  targetUserId?: string | null;
}

interface ReportSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  target: ReportTarget;
  /** What is being reported, in words: "message", "comment", "round", "profile". */
  noun?: string;
}

/** "Report" bottom sheet: six reasons, optional details, Submit. */
export function ReportSheet({ open, onOpenChange, target, noun = 'post' }: ReportSheetProps) {
  const { report } = useModeration();
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [details, setDetails] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Start fresh each time the sheet opens.
  useEffect(() => {
    if (open) {
      setReason(null);
      setDetails('');
      setSubmitting(false);
    }
  }, [open]);

  const handleSubmit = async () => {
    if (!reason || submitting) return;
    setSubmitting(true);
    const result = await report({ ...target, reason, details });
    setSubmitting(false);
    if (result.success) {
      toast.success(REPORT_THANKS);
      onOpenChange(false);
    } else {
      toast.error(result.error ?? "Couldn't send your report. Try again.");
    }
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="bottom"
        className="max-h-[92vh] overflow-y-auto px-5 pt-6"
        style={{ paddingBottom: 'calc(env(safe-area-inset-bottom) + 20px)' }}
        data-testid="report-sheet"
      >
        <SheetTitle className="pr-12">Report</SheetTitle>
        <SheetDescription className="mt-1 text-[14px]">
          Why are you reporting this {noun}? The person won't know it was you.
        </SheetDescription>

        <div role="radiogroup" aria-label="Reason" className="mt-4 overflow-hidden rounded-[20px] border border-border bg-card">
          {REPORT_REASONS.map((r, i) => {
            const selected = reason === r.value;
            return (
              <button
                key={r.value}
                type="button"
                role="radio"
                aria-checked={selected}
                onClick={() => setReason(r.value)}
                className={cn(
                  'flex min-h-[56px] w-full items-center justify-between gap-3 px-4 text-left text-[16px] font-medium text-foreground transition-colors',
                  i > 0 && 'border-t border-border',
                  selected && 'bg-primary/[0.06] font-semibold text-primary',
                )}
              >
                {r.label}
                <span
                  aria-hidden="true"
                  className={cn(
                    'flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-full border-2',
                    selected ? 'border-primary bg-primary text-primary-foreground' : 'border-border-strong',
                  )}
                >
                  {selected && <Check className="h-3.5 w-3.5" strokeWidth={3} />}
                </span>
              </button>
            );
          })}
        </div>

        <label htmlFor="report-details" className="mt-4 block text-[13px] font-semibold text-muted-foreground">
          Anything else we should know? (optional)
        </label>
        <textarea
          id="report-details"
          value={details}
          onChange={(e) => setDetails(e.target.value.slice(0, REPORT_DETAILS_MAX))}
          maxLength={REPORT_DETAILS_MAX}
          rows={3}
          placeholder="Add details"
          className="mt-1.5 w-full resize-none rounded-[14px] border border-border bg-card px-3.5 py-3 text-[15px] text-foreground outline-none placeholder:text-muted-foreground focus:border-primary"
        />

        <button
          type="button"
          onClick={handleSubmit}
          disabled={!reason || submitting}
          className="mt-4 flex h-[56px] w-full items-center justify-center rounded-[18px] bg-primary text-[16px] font-bold text-primary-foreground disabled:opacity-40"
        >
          {submitting ? <Loader2 className="h-5 w-5 animate-spin" aria-label="Sending" /> : 'Submit'}
        </button>
      </SheetContent>
    </Sheet>
  );
}
