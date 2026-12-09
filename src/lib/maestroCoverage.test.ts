/**
 * Every route the app has must be in .maestro/coverage.json (flows that reach it, or a
 * written reason), and every flow named there must exist. A new screen without a native
 * test, or a renamed flow, fails here.
 */
import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'fs';
import { join } from 'path';

const root = join(__dirname, '..', '..');
const routes = [...readFileSync(join(root, 'src/App.tsx'), 'utf8').matchAll(/path="([^"]+)"/g)].map(m => m[1]);
const coverage = JSON.parse(readFileSync(join(root, '.maestro/coverage.json'), 'utf8')).routes as Record<string, string | string[]>;

describe('native flow coverage', () => {
  it('lists every route in App.tsx', () => {
    expect([...new Set(routes)].filter(r => !(r in coverage))).toEqual([]);
  });
  it('lists no route the app no longer has', () => {
    expect(Object.keys(coverage).filter(r => !routes.includes(r))).toEqual([]);
  });
  it('names only flows that exist', () => {
    const flows = Object.values(coverage).filter(Array.isArray).flat();
    expect(flows.filter(f => !existsSync(join(root, '.maestro', f)))).toEqual([]);
  });
});
