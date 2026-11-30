import { describe, it, expect } from 'vitest';
import { whenIdle } from './whenIdle';

describe('whenIdle', () => {
  it('runs the callback exactly once, after the current task', async () => {
    let runs = 0;
    whenIdle(() => runs++, { fallbackMs: 5, idleTimeoutMs: 20, maxMs: 60 });
    expect(runs).toBe(0);

    await new Promise((r) => setTimeout(r, 120));
    expect(runs).toBe(1);
  });
});
