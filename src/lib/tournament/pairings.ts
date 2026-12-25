import type { FieldEntry, Pairing } from './config';

/** "8:00" + 10 min steps → "8:10", "8:20"… (24-hour input, 12-hour output without am/pm). */
export function teeTimes(start: string, count: number, interval: number): string[] {
  const m = /^(\d{1,2}):(\d{2})$/.exec(start.trim());
  let mins = m ? Number(m[1]) * 60 + Number(m[2]) : 8 * 60;
  const out: string[] = [];
  for (let i = 0; i < count; i++, mins += interval) {
    const h = Math.floor(mins / 60) % 24, mm = mins % 60;
    out.push(`${((h + 11) % 12) + 1}:${String(mm).padStart(2, '0')}`);
  }
  return out;
}

/**
 * Balanced groups: players sorted by handicap are dealt out in a snake (1-2-3-3-2-1…),
 * so every group gets a low, a middle and a high handicap and group totals stay close.
 * Shotgun puts every group on its own starting hole instead of a tee time.
 */
export function makePairings(field: FieldEntry[], opts: { size?: number; start?: string; interval?: number; shotgun?: boolean } = {}): Pairing[] {
  const size = Math.max(2, Math.min(5, opts.size ?? 4));
  const players = field.filter(f => f.name.trim());
  if (!players.length) return [];
  const groups = Math.ceil(players.length / size);
  const sorted = [...players].sort((a, b) => (a.handicap ?? 99) - (b.handicap ?? 99));
  const buckets: FieldEntry[][] = Array.from({ length: groups }, () => []);
  let g = 0, dir = 1;
  for (const p of sorted) {
    // Skip full groups (the last group can be short).
    let guard = 0;
    while (buckets[g].length >= size && guard++ < groups) { g += dir; if (g >= groups || g < 0) { dir = -dir; g += dir; } }
    buckets[g].push(p);
    g += dir;
    if (g >= groups || g < 0) { dir = -dir; g += dir; }
  }
  const times = opts.shotgun ? buckets.map((_, i) => `Hole ${i + 1}`) : teeTimes(opts.start ?? '8:00', groups, opts.interval ?? 10);
  return buckets.map((b, i) => ({ time: times[i], names: b.map(p => p.name) }));
}

/** "Sam Park 4, Jack Tran 12.3, Eli" (one per line or comma) → field. */
export function parseField(text: string): FieldEntry[] {
  return text.split(/[\n,;]+/).map(s => s.trim()).filter(Boolean).slice(0, 200).map(s => {
    const m = /^(.*?)[\s(:-]+(\+?-?\d{1,2}(?:\.\d)?)\)?$/.exec(s);
    if (!m) return { name: s.slice(0, 60), handicap: null };
    const raw = m[2].startsWith('+') ? -Number(m[2].slice(1)) : Number(m[2]);
    return { name: m[1].trim().slice(0, 60), handicap: raw };
  });
}

export function pairingsText(name: string, pairings: Pairing[]): string {
  return [`${name}: groups`, ...pairings.map(p => `${p.time}  ${p.names.join(', ')}`)].join('\n');
}
