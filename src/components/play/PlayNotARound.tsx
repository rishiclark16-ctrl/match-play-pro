import { History, MessageCircleQuestion, Pencil } from 'lucide-react';
import { fdPrimaryCta } from '@/components/golf/setupStyles';
import { CtaFooter } from '@/components/golf/setupUi';
import type { RoundDraft } from '@/lib/roundPlan/buildDraft';
import type { DraftFix } from '@/lib/roundPlan/types';
import { NotSetUp } from './PlayReview';

const TRY = [
  'Pebble Beach with Jack and Sam, $5 Nassau',
  'Me and Jack vs Jim and Tim, $20 best ball match',
  'Front nine at the muni, $1 skins',
];

/** "The usual", "same as last time" and friends: the golfer wants last round again. */
export const ASKS_FOR_LAST_ROUND = /\b(the usual|our usual|usual game|same (game|as (last|always|usual|before))|our (normal|regular) game|what we always play)\b/i;

interface Props {
  draft: RoundDraft;
  lastRoundText: string | null;
  onEdit: () => void;
  onSubmitText: (text: string) => void;
  onByHand: () => void;
}

/**
 * Nothing said describes a round (a question, another sport, "the usual" with no
 * history). Ask again with examples, instead of a review screen full of red.
 */
export function PlayNotARound({ draft, lastRoundText, onEdit, onSubmitText, onByHand }: Props) {
  const wantsLast = ASKS_FOR_LAST_ROUND.test(draft.text);
  // Unclear or conflicting asks are issues on a real draft; here they are just explanations.
  const notes = [
    ...draft.notes,
    ...draft.issues
      .filter(i => i.code === 'unclear' || i.code === 'conflict')
      .filter(() => !wantsLast)
      .map(i => ({ said: i.key ?? i.message, why: i.code as 'unclear', message: i.message, fixes: [] as DraftFix[] })),
  ];
  const onFix = (f: DraftFix) => (f.open === 'edit' ? onEdit() : undefined);

  return (
    <>
      <div className="flex-1 overflow-y-auto px-5 pb-48 space-y-[18px]" data-testid="not-a-round">
        <div className="pt-2">
          <span className="h-12 w-12 rounded-[16px] bg-gold flex items-center justify-center">
            <MessageCircleQuestion className="h-6 w-6 text-gold-foreground" />
          </span>
          <h1 className="mt-4 text-[28px] font-extrabold leading-[1.1] tracking-[-0.03em] text-foreground">
            {wantsLast ? (lastRoundText ? 'Same as last time?' : 'No last round yet') : 'What’s the round?'}
          </h1>
          <p className="mt-2 text-[16px] leading-snug text-muted-foreground">
            {wantsLast
              ? lastRoundText
                ? 'Here’s your last round. Tee it up again, or change anything first.'
                : 'Say the course, who’s playing and the games once, and next time “same as last time” brings it back.'
              : 'Say the course, who’s playing and the games. Anything left out gets a sensible default you can check.'}
          </p>
        </div>

        <button onClick={onEdit} className="w-full text-left rounded-[18px] bg-muted px-4 py-3 flex items-start gap-3">
          <span className="flex-1 text-[15px] leading-snug text-foreground">“{draft.text}”</span>
          <Pencil className="mt-0.5 h-4 w-4 flex-shrink-0 text-muted-foreground" aria-label="Edit what you said" />
        </button>

        {wantsLast && lastRoundText && (
          <button
            onClick={() => onSubmitText(lastRoundText)}
            className="w-full min-h-[56px] rounded-[18px] border-2 border-primary bg-primary/[0.06] px-4 py-3 text-left flex items-start gap-3"
          >
            <History className="mt-0.5 h-4 w-4 flex-shrink-0 text-primary" />
            <span className="text-[15px] font-semibold leading-snug text-foreground">{lastRoundText}</span>
          </button>
        )}

        <NotSetUp notes={notes} onFix={onFix} />

        {!(wantsLast && lastRoundText) && (
          <section>
            <p className="text-[12px] font-semibold text-muted-foreground mb-2">Try saying</p>
            <div className="space-y-2">
              {TRY.map(t => (
                <button key={t} onClick={() => onSubmitText(t)} className="w-full min-h-[48px] rounded-[16px] border border-border bg-card px-4 py-3 text-left text-[15px] text-foreground">
                  “{t}”
                </button>
              ))}
            </div>
          </section>
        )}
      </div>
      <CtaFooter>
        <div className="space-y-2">
          <button onClick={onEdit} className={fdPrimaryCta}>Say it again</button>
          <button onClick={onByHand} className="w-full h-11 text-[15px] font-semibold text-foreground">Set up by hand</button>
        </div>
      </CtaFooter>
    </>
  );
}
