/** data/moderation (watch party) against the shared rules: duplicates count as sent. */
import { describe, expect, it, mock } from 'bun:test';
import * as logger from '../shims/logger';

mock.module('../../../src/lib/logger', () => logger);
mock.module('@/lib/logger', () => logger);

const data = await import('./moderation');
// A computed path: tsc must not follow this file's type import into the web hooks.
const webPath: string = '../../../src/lib/moderationText';
const web = await import(webPath);

function db(errors: Record<string, { code: string } | 'throw'> = {}) {
  const rows: Record<string, unknown>[] = [];
  const run = async (t: string) => { if (errors[t] === 'throw') throw new Error('offline'); return { error: errors[t] ?? null }; };
  return {
    rows,
    db: { from: (t: string) => ({ insert: (r: Record<string, unknown>) => { rows.push(r); return run(t); }, delete: () => ({ or: () => run(t) }) }) },
  };
}
const input = { targetType: 'round_comment' as const, targetId: 'c1', reason: 'hate' as const };

describe('report', () => {
  it('cuts details to 500 and stores blank as null', async () => {
    const f = db();
    await data.fileReport(f.db, 'me', { ...input, details: 'x'.repeat(600) });
    await data.fileReport(f.db, 'me', { ...input, details: '   ' });
    expect((f.rows[0].details as string).length).toBe(500);
    expect(f.rows[1]).toEqual({ reporter_id: 'me', target_type: 'round_comment', target_id: 'c1', target_user_id: null, reason: 'hate', details: null });
  });
  it('any other error or no signal fails with words', async () => {
    for (const e of [{ code: '42501' }, 'throw' as const]) {
      const res = await data.fileReport(db({ content_reports: e }).db, 'me', input);
      expect(res).toMatchObject({ success: false });
      expect((res as { error: string }).error).toContain("Couldn't send your report");
    }
  });
});

describe('block', () => {
  it('already blocked is a success, and a failed friendship delete does not undo it', async () => {
    expect(await data.blockUser(db({ user_blocks: { code: '23505' } }).db, 'me', 'u2')).toEqual({ success: true });
    expect(await data.blockUser(db({ friendships: 'throw' }).db, 'me', 'u2')).toEqual({ success: true });
    expect((await data.blockUser(db({ user_blocks: 'throw' }).db, 'me', 'u2')).success).toBe(false);
  });
});

describe('wording', () => {
  it('is the web wording', () => {
    for (const k of ['REPORT_REASONS', 'REPORT_THANKS', 'BLOCK_WARNING'] as const) {
      expect(data[k]).toEqual(web[k]);
    }
  });
});
