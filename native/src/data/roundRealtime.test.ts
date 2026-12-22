/** useRound subscribes to presses and prop_bets for its round (refetching on change). */
import { describe, expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';

describe('useRound realtime', () => {
  const src = readFileSync(`${import.meta.dir}/useRound.ts`, 'utf8');
  for (const table of ['presses', 'prop_bets']) {
    it(`listens to ${table} filtered by round_id and reloads`, () => {
      expect(src).toMatch(new RegExp(`table: '${table}', filter: \`round_id=eq\\.\\$\\{roundId\\}\` \\}, \\(\\) => \\{ load\\(\\); \\}`));
    });
  }
  it('uses a unique channel name', () => { expect(src).toContain('uniqueChannelName(`round:${roundId}`)'); });
});
