/**
 * Classification report: how well a planner sorts what it can't set up into the
 * eleven reasons (and leaves ordinary rounds alone), from saved eval reports.
 *
 *   bun evals/round-plan/classify.ts <report.json> [...]          # one block per report
 *   bun evals/round-plan/classify.ts --matrix <report.json>       # plus the confusion matrix
 *
 * Counted per labelled item (an `expect.why` entry in the case):
 *  - correct: the item that names it carries an accepted reason;
 *  - wrong:   it was named with another reason (confusion matrix cell);
 *  - missed:  nothing in `unsupported` names it (set up silently, or dropped).
 * False alarms: anything flagged in a case marked `nothingUnsupported`.
 * Precision for a reason = correct / everything given that reason (including false
 * alarms); recall = correct / items labelled with it. Blocking = conflict or unclear,
 * the two reasons that stop tee-off: its recall is what keeps a wrong round from
 * starting, its precision what keeps golfers from being stopped for nothing.
 */
import { readFileSync } from 'node:fs';
import { basename } from 'node:path';
import { CASES, type EvalCase } from './cases';
import { CLASSIFY_CASES } from './classifyCases';
import { isNotARound } from '../../src/lib/roundPlan/notes';
import { UNSUPPORTED_REASONS, type RoundPlan, type UnsupportedReason } from '../../src/lib/roundPlan/types';

const BLOCKING = new Set<string>(['conflict', 'unclear']);
const ALL = new Map<string, EvalCase>([...CASES, ...CLASSIFY_CASES].map(c => [c.id, c]));

interface Report { model: string; effort?: string; set?: string; p50?: number; cost?: number; results: { id: string; plan: RoundPlan | null }[] }

export interface ClassifyStats {
  items: number;
  correct: number;
  missed: number;
  falseAlarms: number;
  cleanCases: number;
  cleanFlagged: number;
  notARound: { right: number; total: number };
  roundsCalledNotARound: number;
  perReason: Record<string, { tp: number; fp: number; fn: number }>;
  blocking: { tp: number; fp: number; fn: number };
  /** expected → got (or 'missed') → count */
  matrix: Record<string, Record<string, number>>;
  errors: string[];
}

export function classify(report: Report): ClassifyStats {
  const s: ClassifyStats = {
    items: 0, correct: 0, missed: 0, falseAlarms: 0, cleanCases: 0, cleanFlagged: 0,
    notARound: { right: 0, total: 0 }, roundsCalledNotARound: 0,
    perReason: Object.fromEntries(UNSUPPORTED_REASONS.map(r => [r, { tp: 0, fp: 0, fn: 0 }])),
    blocking: { tp: 0, fp: 0, fn: 0 }, matrix: {}, errors: [],
  };
  const cell = (want: string, got: string) => {
    s.matrix[want] ??= {};
    s.matrix[want][got] = (s.matrix[want][got] ?? 0) + 1;
  };
  for (const r of report.results) {
    const c = ALL.get(r.id);
    if (!c || !r.plan) continue;
    const items = r.plan.unsupported.map(u => (typeof u === 'string' ? { said: u, why: null as UnsupportedReason | null } : u));
    const e = c.expect;

    for (const w of e.why ?? []) {
      const ok = (Array.isArray(w.why) ? w.why : [w.why]) as string[];
      const label = ok[0];
      s.items++;
      const hit = items.filter(u => new RegExp(w.said, 'i').test(u.said));
      const right = hit.find(u => u.why && ok.includes(u.why));
      const isBlocking = ok.every(x => BLOCKING.has(x));
      const mayBlock = ok.some(x => BLOCKING.has(x));
      if (right) {
        s.correct++;
        s.perReason[right.why!].tp++;
        cell(right.why!, right.why!);
        if (BLOCKING.has(right.why!)) s.blocking.tp++;
        continue;
      }
      const got = hit[0]?.why ?? 'missed';
      cell(label, got);
      if (got === 'missed') s.missed++;
      else s.perReason[got].fp++;
      s.perReason[label].fn++;
      if (isBlocking) s.blocking.fn++;
      else if (got !== 'missed' && BLOCKING.has(got) && !mayBlock) s.blocking.fp++;
      s.errors.push(`${r.id}: "${w.said}" expected ${ok.join('|')}, got ${got}${hit[0] ? ` ("${hit[0].said}")` : items.length ? ` (flagged: ${items.map(u => `${u.said}=${u.why}`).join('; ')})` : ''}`);
    }

    if (e.nothingUnsupported) {
      s.cleanCases++;
      if (items.length) {
        s.cleanFlagged++;
        for (const u of items) {
          s.falseAlarms++;
          if (u.why) s.perReason[u.why].fp++;
          if (u.why && BLOCKING.has(u.why)) s.blocking.fp++;
          cell('(nothing)', u.why ?? 'none');
        }
        s.errors.push(`${r.id}: should flag nothing, flagged ${items.map(u => `${u.said}=${u.why}`).join('; ')}`);
      }
    }

    if (e.notARound != null) {
      s.notARound.total++;
      if (isNotARound(r.plan) === e.notARound) s.notARound.right++;
      else s.errors.push(`${r.id}: ${e.notARound ? 'should not describe a round' : 'should describe a round'}`);
    }
    if (e.games?.length && isNotARound(r.plan)) s.roundsCalledNotARound++;
  }
  return s;
}

const pct = (n: number, d: number) => (d ? `${Math.round((100 * n) / d)}%` : '—');
const f1 = (tp: number, fp: number, fn: number) => (tp ? (2 * tp) / (2 * tp + fp + fn) : 0);

export function formatStats(name: string, s: ClassifyStats, matrix = false): string {
  const lines: string[] = [];
  const reasons = UNSUPPORTED_REASONS.filter(r => s.perReason[r].tp + s.perReason[r].fp + s.perReason[r].fn);
  const macro = reasons.reduce((a, r) => a + f1(s.perReason[r].tp, s.perReason[r].fp, s.perReason[r].fn), 0) / (reasons.length || 1);
  const b = s.blocking;
  lines.push(`${name}`);
  lines.push(`  reasons: ${s.correct}/${s.items} right (${pct(s.correct, s.items)}), ${s.missed} missed, macro-F1 ${macro.toFixed(2)}`);
  lines.push(`  ordinary rounds flagged: ${s.cleanFlagged}/${s.cleanCases} (${s.falseAlarms} false alarms)`);
  lines.push(`  blocking (conflict/unclear): recall ${pct(b.tp, b.tp + b.fn)}, precision ${pct(b.tp, b.tp + b.fp)}`);
  lines.push(`  not-a-round: ${s.notARound.right}/${s.notARound.total}; rounds wrongly called not-a-round: ${s.roundsCalledNotARound}`);
  lines.push('  reason          precision  recall  (tp/fp/fn)');
  for (const r of reasons) {
    const x = s.perReason[r];
    lines.push(`  ${r.padEnd(15)} ${pct(x.tp, x.tp + x.fp).padStart(9)} ${pct(x.tp, x.tp + x.fn).padStart(7)}  (${x.tp}/${x.fp}/${x.fn})`);
  }
  if (matrix) {
    const cols = [...UNSUPPORTED_REASONS, 'missed'].filter(c => Object.values(s.matrix).some(row => row[c]));
    const rows = [...UNSUPPORTED_REASONS, '(nothing)'].filter(r => s.matrix[r]);
    const w = 8;
    lines.push('  expected \\ got  ' + cols.map(c => c.slice(0, w - 1).padStart(w)).join(''));
    for (const r of rows) lines.push(`  ${r.padEnd(15)} ` + cols.map(c => String(s.matrix[r][c] ?? '·').padStart(w)).join(''));
  }
  if (s.errors.length) lines.push('  misses:', ...s.errors.map(e => `    ${e}`));
  return lines.join('\n');
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  const matrix = args.includes('--matrix');
  for (const file of args.filter(a => !a.startsWith('--'))) {
    const report = JSON.parse(readFileSync(file, 'utf8')) as Report;
    const head = `${report.model}${report.effort && report.model !== 'local' ? ` (${report.effort})` : ''} · ${basename(file)}` +
      (report.p50 ? ` · p50 ${(report.p50 / 1000).toFixed(1)}s` : '') + (report.cost ? ` · $${report.cost.toFixed(3)}` : '');
    console.log(formatStats(head, classify(report), matrix) + '\n');
  }
}
