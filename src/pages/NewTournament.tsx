import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { PageHeader } from '@/components/layout/PageHeader';
import { MyTournamentsList } from '@/components/tournament/MyTournamentsList';
import { MyRoundPicker } from '@/components/tournament/MyRoundPicker';
import { SayTournament } from '@/components/tournament/SayTournament';
import { TournamentOptions } from '@/components/tournament/TournamentOptions';
import { DEFAULT_CONFIG, type TournamentConfig } from '@/lib/tournament/config';
import type { TournamentDraft } from '@/lib/tournament/parse';
import { useGoBack } from '@/hooks/useGoBack';
import { createTournament, defaultPayouts, lookupTournament, setRoundTournament } from '@/lib/tournament/api';
import type { TournamentFormat } from '@/lib/tournament/types';
import { capture as trackEvent } from '@/lib/posthog';
import { cn } from '@/lib/utils';

const FORMATS: { id: TournamentFormat; label: string; hint: string }[] = [
  { id: 'net', label: 'Net', hint: 'Full handicaps, lowest net to par' },
  { id: 'gross', label: 'Gross', hint: 'Lowest score to par' },
  { id: 'stableford', label: 'Stableford', hint: 'Net points, most wins' },
];
const FIELD_SIZES = [4, 8, 12, 16, 24];

const chip = (on: boolean) => cn(
  'min-h-[44px] min-w-[44px] px-4 rounded-full border text-[15px] font-semibold',
  on ? 'bg-primary text-primary-foreground border-primary' : 'bg-card text-foreground border-border',
);

/** Start a tournament, or put your group into one with its code. */
export default function NewTournament() {
  const navigate = useNavigate();
  const goBack = useGoBack();
  const [mode, setMode] = useState<'start' | 'join'>('start');
  const [name, setName] = useState('');
  const [format, setFormat] = useState<TournamentFormat>('net');
  const [fee, setFee] = useState('20');
  const [field, setField] = useState(8);
  const [code, setCode] = useState('');
  const [roundId, setRoundId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [config, setConfig] = useState<TournamentConfig>(DEFAULT_CONFIG);
  const [more, setMore] = useState(false);
  const applyDraft = (d: TournamentDraft) => {
    if (d.name) setName(d.name);
    setFormat(d.format);
    setFee(String(d.entryFee));
    if (d.fieldSize) setField(FIELD_SIZES.find(n => d.fieldSize! <= n) ?? 24);
    setConfig(d.config);
    if (JSON.stringify(d.config) !== JSON.stringify(DEFAULT_CONFIG)) setMore(true);
  };

  const entryFee = Math.max(0, Math.min(10000, Number(fee) || 0));
  const payouts = defaultPayouts(field);

  const start = async () => {
    if (!name.trim()) { toast.error('Give the tournament a name.'); return; }
    setBusy(true);
    const made = await createTournament({ name, format, entryFee, payouts, config });
    if (!made.ok) { setBusy(false); toast.error(made.error); return; }
    if (roundId) {
      const linked = await setRoundTournament(roundId, made.value.joinCode);
      if (!linked.ok) toast.error(linked.error);
    }
    trackEvent('tournament_created', { format, entry_fee: entryFee, places: payouts.length, with_round: !!roundId, teams: config.teams.mode, flights: config.flights, skins: !!config.skins, contests: config.contests.length, ryder: config.ryder.on });
    navigate(`/tournament/${made.value.id}`, { replace: true });
  };

  const join = async () => {
    if (!roundId) { toast.error('Pick your round first.'); return; }
    setBusy(true);
    const found = await lookupTournament(code);
    if (!found.ok) { setBusy(false); toast.error(found.error); return; }
    const linked = await setRoundTournament(roundId, code);
    if (!linked.ok) { setBusy(false); toast.error(linked.error); return; }
    trackEvent('tournament_round_added', {});
    navigate(`/tournament/${found.value.id}`, { replace: true });
  };

  return (
    <div className="h-screen bg-background flex flex-col">
      <PageHeader title="Tournament" eyebrow="Every group, one leaderboard" onBack={goBack} />
      <main className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-5 pb-40 space-y-6">
        <div className="flex gap-2" role="tablist">
          <button role="tab" aria-selected={mode === 'start'} className={chip(mode === 'start')} onClick={() => setMode('start')}>Start one</button>
          <button role="tab" aria-selected={mode === 'join'} className={chip(mode === 'join')} onClick={() => setMode('join')}>I have a code</button>
        </div>

        {mode === 'start' ? (
          <>
            <SayTournament onDraft={applyDraft} />
            <label className="block space-y-2">
              <span className="text-[14px] font-semibold text-foreground">Name</span>
              <input
                value={name}
                onChange={e => setName(e.target.value.slice(0, 80))}
                placeholder="Member-guest, Myrtle trip, Saturday group…"
                className="w-full min-h-[48px] rounded-[14px] border border-border bg-card px-4 text-[16px]"
              />
            </label>
            <section className="space-y-2">
              <p className="text-[14px] font-semibold text-foreground">Scoring</p>
              <div className="flex flex-wrap gap-2">
                {FORMATS.map(f => (
                  <button key={f.id} className={chip(format === f.id)} onClick={() => setFormat(f.id)} aria-pressed={format === f.id}>{f.label}</button>
                ))}
              </div>
              <p className="text-[13px] text-muted-foreground">{FORMATS.find(f => f.id === format)?.hint}</p>
            </section>
            <section className="space-y-2">
              <label className="block space-y-2">
                <span className="text-[14px] font-semibold text-foreground">Entry fee per player</span>
                <div className="flex items-center gap-2">
                  <span className="text-[18px] font-semibold">$</span>
                  <input
                    inputMode="decimal"
                    value={fee}
                    onChange={e => setFee(e.target.value.replace(/[^0-9.]/g, ''))}
                    className="w-28 min-h-[48px] rounded-[14px] border border-border bg-card px-4 text-[16px]"
                    aria-label="Entry fee in dollars"
                  />
                </div>
              </label>
              {entryFee > 0 && (
                <>
                  <p className="text-[14px] font-semibold text-foreground pt-2">About how many players?</p>
                  <div className="flex flex-wrap gap-2">
                    {FIELD_SIZES.map(n => (
                      <button key={n} className={chip(field === n)} onClick={() => setField(n)} aria-pressed={field === n}>{n === 24 ? '17+' : n}</button>
                    ))}
                  </div>
                  <p className="text-[13px] text-muted-foreground">
                    Pays {payouts.map(p => `${Math.round(p * 100)}%`).join(' / ')} of the pot. Ties split the places they cover.
                  </p>
                </>
              )}
            </section>
            <section className="space-y-3">
              <button onClick={() => setMore(m => !m)} aria-expanded={more}
                className="w-full min-h-[48px] rounded-[14px] border border-border bg-card px-4 text-left text-[15px] font-semibold">
                {more ? 'Hide options' : 'Teams, flights, skins, contests, Ryder Cup…'}
              </button>
              {more && <TournamentOptions config={config} onChange={setConfig} />}
            </section>
            <section className="space-y-2">
              <p className="text-[14px] font-semibold text-foreground">Your group's round (optional)</p>
              <MyRoundPicker selected={roundId} onSelect={setRoundId} />
            </section>
          </>
        ) : (
          <>
            <label className="block space-y-2">
              <span className="text-[14px] font-semibold text-foreground">Tournament code</span>
              <input
                value={code}
                onChange={e => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6))}
                placeholder="6 letters"
                autoCapitalize="characters"
                className="w-full min-h-[48px] rounded-[14px] border border-border bg-card px-4 text-[18px] tracking-[0.2em] font-semibold"
              />
            </label>
            <section className="space-y-2">
              <p className="text-[14px] font-semibold text-foreground">Your group's round</p>
              <MyRoundPicker selected={roundId} onSelect={setRoundId} />
            </section>
          </>
        )}
        <MyTournamentsList />
      </main>
      <footer className="fixed bottom-0 inset-x-0 px-5 pt-3 pb-[max(calc(env(safe-area-inset-bottom)+12px),24px)] bg-background border-t border-border">
        <button
          disabled={busy || (mode === 'join' && (code.length !== 6 || !roundId))}
          onClick={mode === 'start' ? start : join}
          className="w-full min-h-[56px] rounded-[18px] bg-primary text-primary-foreground text-[17px] font-bold disabled:opacity-50"
        >
          {mode === 'start' ? 'Create tournament' : 'Add my group'}
        </button>
      </footer>
    </div>
  );
}
