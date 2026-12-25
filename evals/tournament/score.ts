import type { TournamentDraft } from '../../src/lib/tournament/parse';
import type { TournamentCase } from './cases';

/** Every expected field that the draft gets wrong, in plain words. Empty = pass. */
export function scoreCase(c: TournamentCase, d: TournamentDraft): string[] {
  const e = c.expect;
  const miss: string[] = [];
  const eq = (what: string, got: unknown, want: unknown) => { if (JSON.stringify(got) !== JSON.stringify(want)) miss.push(`${what}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`); };
  if ('name' in e) eq('name', d.name?.toLowerCase() ?? null, e.name?.toLowerCase() ?? null);
  if (e.format) eq('format', d.format, e.format);
  if (e.entryFee !== undefined) eq('entryFee', d.entryFee, e.entryFee);
  if ('fieldSize' in e) eq('fieldSize', d.fieldSize, e.fieldSize);
  if (e.handicapPct !== undefined) eq('handicapPct', d.config.handicapPct, e.handicapPct);
  if ('handicapCap' in e) eq('handicapCap', d.config.handicapCap, e.handicapCap);
  if (e.teams) for (const [k, v] of Object.entries(e.teams)) eq(`teams.${k}`, (d.config.teams as Record<string, unknown>)[k], v);
  if (e.flights !== undefined) eq('flights', d.config.flights, e.flights);
  if (e.tiebreak) eq('tiebreak', d.config.tiebreak, e.tiebreak);
  if ('skins' in e) {
    if (e.skins === null) eq('skins', d.config.skins, null);
    else if (!d.config.skins) miss.push('skins: missing');
    else for (const [k, v] of Object.entries(e.skins!)) eq(`skins.${k}`, (d.config.skins as Record<string, unknown>)[k], v);
  }
  if (e.contests) {
    const got = d.config.contests.map(x => ({ type: x.type, holes: x.holes })).sort((a, b) => a.type.localeCompare(b.type));
    eq('contests', got, e.contests.map(x => ({ type: x.type, holes: x.holes })).sort((a, b) => a.type.localeCompare(b.type)));
    for (const x of e.contests) if (x.prize !== undefined) {
      const m = d.config.contests.find(y => y.type === x.type);
      if (m) eq(`${x.type}.prize`, m.prize, x.prize);
    }
  }
  if (e.ryder !== undefined) eq('ryder', d.config.ryder.on, e.ryder);
  if (e.ryderNames) eq('ryderNames', [d.config.ryder.nameA, d.config.ryder.nameB].map(s => s.toLowerCase()), e.ryderNames.map(s => s.toLowerCase()));
  if ('series' in e) {
    if (e.series === null) eq('series', d.config.series, null);
    else if (!d.config.series?.toLowerCase().includes(e.series!.toLowerCase())) miss.push(`series: got ${JSON.stringify(d.config.series)}, want it to include ${JSON.stringify(e.series)}`);
  }
  for (const re of e.notes ?? []) if (!d.notes.some(n => re.test(n))) miss.push(`notes: nothing matches ${re}`);
  if (e.noNotes && d.notes.length) miss.push(`notes: want none, got ${JSON.stringify(d.notes)}`);
  return miss;
}
