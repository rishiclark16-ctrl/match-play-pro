// Runs the golden money rounds through the native app's engine import (same
// aliases as Metro, via tsconfig paths). Exit 1 on any mismatch.
import { runGoldenRounds } from '../src/engine/goldenRounds';
const results = runGoldenRounds();
for (const r of results) console.log(`${r.ok ? 'ok  ' : 'FAIL'} ${r.name}${r.ok ? '' : `  got ${JSON.stringify(r.got)} expected ${JSON.stringify(r.expected)}`}`);
const bad = results.filter(r => !r.ok).length;
console.log(`${results.length - bad}/${results.length} golden rounds match`);
process.exit(bad ? 1 : 0);
