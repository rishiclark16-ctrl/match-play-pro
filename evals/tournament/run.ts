// Live tournament eval: bun evals/tournament/run.ts [--local] [--grep=x] [--repeat=n] [--model=...] [--effort=...]
// Calls plan-tournament-eval (the production prompt and conversion, run on
// the evals key). Needs EVAL_ENDPOINT (…/functions/v1/plan-tournament-eval), EVAL_TOKEN, EVAL_APIKEY.
import { CASES } from './cases';
import { scoreCase } from './score';
import { parseTournament, type TournamentDraft } from '../../src/lib/tournament/parse';
import { readConfig } from '../../src/lib/tournament/config';

const arg = (k: string) => process.argv.find(a => a.startsWith(`--${k}=`))?.split('=')[1];
const local = process.argv.includes('--local');
const repeat = Number(arg('repeat') ?? 1);
const model = arg('model') ?? 'claude-opus-5-5';
const effort = arg('effort') ?? 'low';
const cases = CASES.filter(c => !arg('grep') || c.id.includes(arg('grep')!));

async function live(text: string): Promise<{ draft: TournamentDraft | null; ms: number; error?: string }> {
  const res = await fetch(process.env.EVAL_ENDPOINT!, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-eval-token': process.env.EVAL_TOKEN!, apikey: process.env.EVAL_APIKEY!, Authorization: `Bearer ${process.env.EVAL_APIKEY}` },
    body: JSON.stringify({ model, effort, text }),
  });
  const body = await res.json() as { draft?: TournamentDraft; ms?: number; error?: string; message?: string; finalError?: string };
  if (!res.ok || !body.draft) return { draft: null, ms: body.ms ?? 0, error: body.message ?? body.finalError ?? body.error ?? String(res.status) };
  // The app clamps the draft the same way when it applies it.
  return { draft: { ...body.draft, config: readConfig(body.draft.config) }, ms: body.ms ?? 0 };
}

let pass = 0; let total = 0; const times: number[] = [];
for (const c of cases) for (let i = 0; i < repeat; i++) {
  total++;
  const r = local ? { draft: parseTournament(c.text), ms: 0 } : await live(c.text);
  if (!r.draft) { console.log(`✗ ${c.id}: ${r.error}`); continue; }
  times.push(r.ms);
  const miss = scoreCase(c, r.draft);
  if (miss.length) console.log(`✗ ${c.id}: ${miss.join('; ')}`); else pass++;
}
times.sort((a, b) => a - b);
console.log(`\n${local ? 'offline parser' : `${model} effort ${effort}`}: ${pass}/${total}${times.length && !local ? ` · p50 ${times[Math.floor(times.length / 2)]} ms · p90 ${times[Math.floor(times.length * 0.9)]} ms` : ''}`);
