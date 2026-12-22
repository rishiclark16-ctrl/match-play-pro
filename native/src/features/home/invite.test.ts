import { describe, expect, it } from 'bun:test';
import { shareAppInvite } from './invite';

describe('shareAppInvite', () => {
  it('shares the App Store link and friend code', async () => {
    let message = '';
    const out = await shareAppInvite('Sam Lee', 'abc123', async c => { message = c.message; return { action: 'sharedAction' }; });
    expect(out).toBe('shared');
    expect(message).toContain('Sam wants you on MATCH');
    expect(message).toContain('id6758272932');
    expect(message).toContain('ABC123');
  });
  it('tells a dismissed sheet and a failure apart', async () => {
    expect(await shareAppInvite(null, null, async () => ({ action: 'dismissedAction' }))).toBe('cancelled');
    expect(await shareAppInvite(null, null, async () => { throw new Error('no sheet'); })).toBe('failed');
  });
});
