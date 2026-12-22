// @ts-nocheck: run by bun; native has no @types/node.
/**
 * Every screen in src/app must be in .maestro/coverage.json (flows that reach it, or a
 * written reason), and every flow named there must exist or be expected. A new screen
 * without a native test, or a renamed flow, fails here.
 */
import { describe, expect, it } from 'bun:test';
import { readdirSync, readFileSync } from 'fs';
import { join, relative } from 'path';
import { configFor, listFlows } from '../scripts/maestro-order';

const native = join(__dirname, '..');
const app = join(native, 'src/app');

/** src/app/(tabs)/index.tsx → "/", src/app/round/[id]/index.tsx → "/round/[id]". */
function routeOf(file: string): string {
  const parts = relative(app, file).replace(/\.tsx?$/, '').split('/')
    .filter(p => !/^\(.*\)$/.test(p) && p !== 'index');
  return `/${parts.join('/')}`;
}

function routeFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap(e => {
    if (e.isDirectory()) return routeFiles(join(dir, e.name));
    return /\.tsx?$/.test(e.name) && !/^[_+]|\.test\.|\.d\.ts$/.test(e.name) ? [join(dir, e.name)] : [];
  });
}

const routes = routeFiles(app).map(routeOf);
const coverage = JSON.parse(readFileSync(join(native, '.maestro/coverage.json'), 'utf8')) as {
  expected: Record<string, string>;
  routes: Record<string, string | string[]>;
};
const flows = listFlows();

describe('native flow coverage', () => {
  it('lists every route under src/app', () => {
    expect(routes.filter(r => !(r in coverage.routes))).toEqual([]);
  });
  it('lists no route the app no longer has', () => {
    expect(Object.keys(coverage.routes).filter(r => !routes.includes(r))).toEqual([]);
  });
  it('gives each route a flow or a reason', () => {
    expect(Object.keys(coverage.routes).filter(r => coverage.routes[r].length === 0)).toEqual([]);
  });
  it('names only flows that exist or are expected', () => {
    const files = flows.map(f => f.file);
    const named = Object.values(coverage.routes).flatMap(v => (Array.isArray(v) ? v : []));
    expect(named.filter(f => !files.includes(f) && !(String(parseInt(f, 10)) in coverage.expected))).toEqual([]);
  });
  // Maestro's flowsOrder keys flows by name: a repeated one would drop a flow from the run order.
  it('has numbered flows with unique names, run in numeric order', () => {
    expect(flows.filter(f => !/^\d\d-/.test(f.file)).map(f => f.file)).toEqual([]);
    expect(new Set(flows.map(f => f.name)).size).toBe(flows.length);
    const order = configFor(flows).split('\n').filter(l => l.startsWith('    - ')).map(l => JSON.parse(l.slice(6)));
    expect(order).toEqual(flows.map(f => f.name));
  });
});
