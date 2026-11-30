import { useState } from 'react';
import { Ban, Flag, Loader2, MoreHorizontal } from 'lucide-react';
import { toast } from 'sonner';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet';
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { useAuth } from '@/hooks/useAuth';
import { useModeration } from '@/hooks/useModeration';
import { ReportSheet, type ReportTarget } from './ReportSheet';
import { cn } from '@/lib/utils';
import { BLOCK_WARNING, firstName } from '@/lib/moderationText';

interface ModerationMenuProps {
  target: ReportTarget;
  /** The person behind the content. Block/Unblock act on target.targetUserId. */
  targetName: string | null | undefined;
  /** What is being reported, in words: "message", "comment", "round", "profile". */
  noun: string;
  /** `onDark` draws the trigger for a Forest background. */
  tone?: 'default' | 'onDark';
  className?: string;
}

type Mode = null | 'menu' | 'report' | 'block';

/**
 * The "⋯" button on someone else's content: Report, and Block / Unblock the person.
 * Renders nothing on the user's own content.
 */
export function ModerationMenu({ target, targetName, noun, tone = 'default', className }: ModerationMenuProps) {
  const { user } = useAuth();
  const { block, unblock, isBlocked } = useModeration();
  const [mode, setMode] = useState<Mode>(null);
  const [working, setWorking] = useState(false);

  const personId = target.targetUserId ?? null;
  const ownContent = !!user && (personId === user.id || (target.targetType === 'profile' && target.targetId === user.id));
  if (!user || ownContent) return null;

  const name = firstName(targetName);
  const blocked = isBlocked(personId);

  const doBlock = async () => {
    if (!personId || working) return;
    setWorking(true);
    const result = await block(personId);
    setWorking(false);
    if (result.success) {
      toast.success(`You blocked ${name}.`);
      setMode(null);
    } else {
      toast.error(result.error ?? "Couldn't block. Try again.");
    }
  };

  const doUnblock = async () => {
    if (!personId || working) return;
    setWorking(true);
    const result = await unblock(personId);
    setWorking(false);
    if (result.success) {
      toast.success(`You unblocked ${name}.`);
      setMode(null);
    } else {
      toast.error(result.error ?? "Couldn't unblock. Try again.");
    }
  };

  const rowClass = 'flex min-h-[56px] w-full items-center gap-3 px-4 text-left text-[16px] font-semibold disabled:opacity-50';

  return (
    <>
      <button
        type="button"
        onClick={(e) => { e.stopPropagation(); setMode('menu'); }}
        aria-label={`More options for ${name}'s ${noun}`}
        aria-haspopup="dialog"
        data-testid="moderation-menu"
        className={cn(
          'flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-full transition-colors',
          tone === 'onDark' ? 'text-white/80 active:bg-white/10' : 'text-muted-foreground active:bg-muted',
          className,
        )}
      >
        <MoreHorizontal className="h-5 w-5" />
      </button>

      <Sheet open={mode === 'menu'} onOpenChange={(open) => { if (!open) setMode(null); }}>
        <SheetContent
          side="bottom"
          className="px-5 pt-6"
          style={{ paddingBottom: 'calc(env(safe-area-inset-bottom) + 20px)' }}
          onClick={(e) => e.stopPropagation()}
        >
          <SheetTitle className="pr-12">{name}</SheetTitle>
          <SheetDescription className="sr-only">Report this {noun} or block {name}</SheetDescription>
          <div className="mt-2 overflow-hidden rounded-[20px] border border-border bg-card">
            <button type="button" className={cn(rowClass, 'text-foreground')} onClick={() => setMode('report')}>
              <Flag className="h-5 w-5 text-muted-foreground" />
              Report {noun}
            </button>
            {personId && (
              blocked ? (
                <button type="button" disabled={working} className={cn(rowClass, 'border-t border-border text-foreground')} onClick={doUnblock}>
                  {working ? <Loader2 className="h-5 w-5 animate-spin" /> : <Ban className="h-5 w-5 text-muted-foreground" />}
                  Unblock {name}
                </button>
              ) : (
                <button type="button" className={cn(rowClass, 'border-t border-border text-loss')} onClick={() => setMode('block')}>
                  <Ban className="h-5 w-5" />
                  Block {name}
                </button>
              )
            )}
          </div>
        </SheetContent>
      </Sheet>

      <ReportSheet
        open={mode === 'report'}
        onOpenChange={(open) => { if (!open) setMode(null); }}
        target={target}
        noun={noun}
      />

      <BlockConfirmDialog
        open={mode === 'block'}
        name={name}
        working={working}
        onCancel={() => setMode(null)}
        onConfirm={doBlock}
      />
    </>
  );
}

interface BlockConfirmDialogProps {
  open: boolean;
  name: string;
  working: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

/** "Block Jack?" confirmation. Also used by the public profile. */
export function BlockConfirmDialog({ open, name, working, onCancel, onConfirm }: BlockConfirmDialogProps) {
  return (
    <AlertDialog open={open} onOpenChange={(o) => { if (!o) onCancel(); }}>
      <AlertDialogContent onClick={(e) => e.stopPropagation()}>
        <AlertDialogHeader className="text-left">
          <AlertDialogTitle>Block {name}?</AlertDialogTitle>
          <AlertDialogDescription className="text-[15px] leading-relaxed">
            {BLOCK_WARNING}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter className="flex-row gap-2 sm:space-x-0">
          <AlertDialogCancel className="mt-0 h-[52px] flex-1 rounded-[14px] text-[15px] font-semibold" disabled={working}>
            Cancel
          </AlertDialogCancel>
          <button
            type="button"
            onClick={onConfirm}
            disabled={working}
            className="flex h-[52px] flex-1 items-center justify-center rounded-[14px] bg-loss text-[15px] font-bold text-white disabled:opacity-50"
          >
            {working ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Block'}
          </button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
