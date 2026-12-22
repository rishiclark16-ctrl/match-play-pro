import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { Mic, Sparkles, Square } from 'lucide-react';
import { useVoiceRecognition } from '@/hooks/useVoiceRecognition';
import { planTournament } from '@/lib/tournament/planClient';
import type { TournamentDraft } from '@/lib/tournament/parse';
import { describeConfig } from '@/lib/tournament/config';
import { capture as trackEvent } from '@/lib/posthog';
import { cn } from '@/lib/utils';

const EXAMPLES = [
  'Saturday Cup, 16 guys, net best ball, $20 in, two flights, skins and closest to the pin on the par 3s',
  'Myrtle trip Ryder Cup, 8 of us, net, $50 a head',
  'Four-man scramble, $25 in, long drive on 9 and closest on 7',
];

/** "Say the tournament": voice or typing, then an AI draft fills in the form below. */
export function SayTournament({ onDraft }: { onDraft: (d: TournamentDraft, ai: boolean) => void }) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [summary, setSummary] = useState<{ lines: string[]; notes: string[]; ai: boolean } | null>(null);
  const [listening, setListening] = useState(false);
  const { startListening, stopListening, isSupported, transcript, interimTranscript, error, reset } = useVoiceRecognition();
  const last = useRef<string | null>(null);

  useEffect(() => {
    if (!transcript || transcript === last.current) return;
    last.current = transcript;
    setText(t => `${t} ${transcript}`.trim().slice(0, 600));
  }, [transcript]);
  useEffect(() => {
    if (!error) return;
    setListening(false);
    toast.error('Voice not available. Type it instead.');
    reset();
  }, [error, reset]);

  const mic = () => {
    if (listening) { stopListening(); setListening(false); } else { setListening(true); startListening(); }
  };
  const go = async () => {
    if (listening) { stopListening(); setListening(false); }
    if (text.trim().length < 6) { toast.error('Say a little more about the tournament.'); return; }
    setBusy(true);
    const { draft, ai } = await planTournament(text);
    setBusy(false);
    onDraft(draft, ai);
    const lines = [draft.format === 'stableford' ? 'Stableford' : draft.format === 'gross' ? 'Gross' : 'Net',
      ...(draft.entryFee ? [`$${draft.entryFee} a player`] : []), ...describeConfig(draft.config)];
    setSummary({ lines, notes: draft.notes, ai });
    trackEvent('tournament_drafted', { ai, notes: draft.notes.length });
  };

  return (
    <section aria-label="Say the tournament" className="rounded-[20px] bg-primary text-primary-foreground p-4 space-y-3">
      <p className="text-[15px] font-semibold flex items-center gap-2"><Sparkles className="w-4 h-4 text-gold" /> Say the tournament</p>
      <label htmlFor="say-t" className="sr-only">Describe the tournament</label>
      <textarea id="say-t" rows={3} value={listening && interimTranscript ? `${text} ${interimTranscript}` : text}
        onChange={e => setText(e.target.value.slice(0, 600))}
        placeholder="Name, how many, format, the money, teams, flights, side games…"
        className="w-full resize-none rounded-[14px] bg-white/10 p-3 text-[16px] placeholder:text-on-forest-muted outline-none" />
      <div className="flex gap-2">
        {isSupported && (
          <button onClick={mic} aria-label={listening ? 'Stop listening' : 'Speak'}
            className={cn('w-12 h-12 shrink-0 rounded-full flex items-center justify-center', listening ? 'bg-gold text-primary' : 'bg-white/15')}>
            {listening ? <Square className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
          </button>
        )}
        <button onClick={go} disabled={busy} className="flex-1 min-h-[48px] rounded-full bg-gold text-primary font-bold disabled:opacity-60">
          {busy ? 'Setting it up…' : 'Set it up'}
        </button>
      </div>
      {!text && !summary && (
        <div className="space-y-1">
          {EXAMPLES.map(e => (
            <button key={e} onClick={() => setText(e)} className="block w-full text-left min-h-[44px] py-2 text-[14px] text-on-forest-muted">“{e}”</button>
          ))}
        </div>
      )}
      {summary && (
        <div className="rounded-[14px] bg-white/10 p-3" role="status">
          <p className="text-[13px] text-on-forest-muted">{summary.ai ? 'Set up below. Check it, change anything, then create.' : 'Set up without AI (no signal). Check it below.'}</p>
          <p className="mt-1 text-[15px] font-semibold">{summary.lines.join(' · ')}</p>
          {summary.notes.length > 0 && <p className="mt-1 text-[13px] text-gold">Not set up: {summary.notes.join('; ')}</p>}
        </div>
      )}
    </section>
  );
}
