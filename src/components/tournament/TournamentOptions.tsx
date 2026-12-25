import type { TournamentConfig, TeamMode, TeamScoring } from '@/lib/tournament/config';
import { cn } from '@/lib/utils';

const chip = (on: boolean) => cn('min-h-[44px] min-w-[44px] px-4 rounded-full border text-[15px] font-semibold',
  on ? 'bg-primary text-primary-foreground border-primary' : 'bg-card text-foreground border-border');

function Row({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <section className="space-y-2">
      <p className="text-[14px] font-semibold text-foreground">{label}</p>
      <div className="flex flex-wrap gap-2">{children}</div>
      {hint && <p className="text-[13px] text-muted-foreground">{hint}</p>}
    </section>
  );
}

const TEAM_OPTIONS: { id: string; label: string; mode: TeamMode; scoring: TeamScoring; counts: number }[] = [
  { id: 'none', label: 'Individual', mode: 'none', scoring: 'best_ball', counts: 1 },
  { id: 'bb', label: 'Best ball pairs', mode: 'pairs', scoring: 'best_ball', counts: 1 },
  { id: 'bb2', label: '2 best balls of 4', mode: 'group', scoring: 'best_ball', counts: 2 },
  { id: 'scr2', label: '2-man scramble', mode: 'pairs', scoring: 'scramble', counts: 1 },
  { id: 'scr4', label: '4-man scramble', mode: 'group', scoring: 'scramble', counts: 1 },
  { id: 'agg', label: 'Team total', mode: 'group', scoring: 'aggregate', counts: 1 },
];

/** Everything beyond format and fee, as tap targets. */
export function TournamentOptions({ config, onChange }: { config: TournamentConfig; onChange: (c: TournamentConfig) => void }) {
  const set = (patch: Partial<TournamentConfig>) => onChange({ ...config, ...patch });
  const teamId = TEAM_OPTIONS.find(o => o.mode === config.teams.mode && (o.mode === 'none' || (o.scoring === config.teams.scoring && o.counts === config.teams.counts)))?.id ?? 'none';
  const ctp = config.contests.find(c => c.type === 'ctp');
  const ld = config.contests.find(c => c.type === 'long_drive');
  const toggleContest = (type: 'ctp' | 'long_drive') => {
    const has = config.contests.some(c => c.type === type);
    set({ contests: has ? config.contests.filter(c => c.type !== type)
      : [...config.contests, { id: type, type, holes: type === 'ctp' ? 'par3s' : [18], prize: 0, winners: {} }] });
  };
  return (
    <div className="space-y-5">
      <Row label="Teams" hint={config.teams.mode === 'pairs' ? 'Seats 1–2 and 3–4 in each group are partners.' : config.teams.mode === 'group' ? 'Each group is one team.' : undefined}>
        {TEAM_OPTIONS.map(o => (
          <button key={o.id} className={chip(teamId === o.id)} aria-pressed={teamId === o.id}
            onClick={() => set({ teams: { mode: o.mode, scoring: o.scoring, counts: o.counts, alsoIndividual: config.teams.alsoIndividual } })}>{o.label}</button>
        ))}
      </Row>
      {config.teams.mode !== 'none' && (
        <Row label="Individual prizes too?" hint={config.teams.alsoIndividual ? 'The pot splits half to teams, half to players.' : 'The whole pot goes to the teams.'}>
          <button className={chip(config.teams.alsoIndividual)} aria-pressed={config.teams.alsoIndividual} onClick={() => set({ teams: { ...config.teams, alsoIndividual: true } })}>Yes</button>
          <button className={chip(!config.teams.alsoIndividual)} aria-pressed={!config.teams.alsoIndividual} onClick={() => set({ teams: { ...config.teams, alsoIndividual: false } })}>Teams only</button>
        </Row>
      )}
      <Row label="Ryder Cup" hint={config.ryder.on ? 'Pick sides on the tournament screen. Every group plays a match: 1 point a win, ½ a half.' : undefined}>
        <button className={chip(!config.ryder.on)} aria-pressed={!config.ryder.on} onClick={() => set({ ryder: { ...config.ryder, on: false } })}>Off</button>
        <button className={chip(config.ryder.on)} aria-pressed={config.ryder.on} onClick={() => set({ ryder: { ...config.ryder, on: true } })}>Two sides</button>
      </Row>
      <Row label="Flights" hint={config.flights > 1 ? 'Split by handicap, each flight with its own leaderboard and prizes.' : undefined}>
        {[1, 2, 3, 4].map(n => <button key={n} className={chip(config.flights === n)} aria-pressed={config.flights === n} onClick={() => set({ flights: n })}>{n === 1 ? 'One field' : n}</button>)}
      </Row>
      <Row label="Handicap allowance">
        {[1, 0.9, 0.85, 0.8].map(p => <button key={p} className={chip(config.handicapPct === p)} aria-pressed={config.handicapPct === p} onClick={() => set({ handicapPct: p })}>{Math.round(p * 100)}%</button>)}
        {[null, 18, 24, 36].map(c => <button key={String(c)} className={chip(config.handicapCap === c)} aria-pressed={config.handicapCap === c} onClick={() => set({ handicapCap: c })}>{c == null ? 'No cap' : `Cap ${c}`}</button>)}
      </Row>
      <Row label="Field skins" hint={config.skins ? 'Lowest score in the whole field on a hole wins a skin. Ties wash.' : undefined}>
        <button className={chip(!config.skins)} aria-pressed={!config.skins} onClick={() => set({ skins: null })}>Off</button>
        {[0, 5, 10, 20].map(f => (
          <button key={f} className={chip(config.skins?.fee === f)} aria-pressed={config.skins?.fee === f} onClick={() => set({ skins: { fee: f, net: config.skins?.net ?? true } })}>{f ? `$${f} in` : 'For fun'}</button>
        ))}
        {config.skins && <button className={chip(!config.skins.net)} aria-pressed={!config.skins.net} onClick={() => set({ skins: { ...config.skins!, net: !config.skins!.net } })}>Gross skins</button>}
      </Row>
      <Row label="Contests" hint="Prizes per hole come off the top of the pot. You pick the winners as you go.">
        <button className={chip(!!ctp)} aria-pressed={!!ctp} onClick={() => toggleContest('ctp')}>Closest to the pin · par 3s</button>
        <button className={chip(!!ld)} aria-pressed={!!ld} onClick={() => toggleContest('long_drive')}>Long drive · 18</button>
      </Row>
      {(ctp || ld) && (
        <Row label="Contest prize per hole">
          {[0, 5, 10, 20].map(p => {
            const on = config.contests.every(c => c.prize === p);
            return <button key={p} className={chip(on)} aria-pressed={on} onClick={() => set({ contests: config.contests.map(c => ({ ...c, prize: p })) })}>{p ? `$${p}` : 'None'}</button>;
          })}
        </Row>
      )}
      <Row label="Ties for a prize">
        <button className={chip(config.tiebreak === 'countback')} aria-pressed={config.tiebreak === 'countback'} onClick={() => set({ tiebreak: 'countback' })}>Match cards</button>
        <button className={chip(config.tiebreak === 'share')} aria-pressed={config.tiebreak === 'share'} onClick={() => set({ tiebreak: 'share' })}>Split</button>
      </Row>
      <label className="block space-y-2">
        <span className="text-[14px] font-semibold text-foreground">League or season (optional)</span>
        <input value={config.series ?? ''} onChange={e => set({ series: e.target.value.slice(0, 60) || null })}
          placeholder="Tuesday league, 2027 order of merit…" className="w-full min-h-[48px] rounded-[14px] border border-border bg-card px-4 text-[16px]" />
      </label>
    </div>
  );
}
