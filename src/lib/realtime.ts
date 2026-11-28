/**
 * A realtime channel name unique to this subscriber.
 *
 * supabase-js keeps one channel per name per client. When two parts of the app
 * subscribe to the same name (the scorecard and the leaderboard, or a page and a
 * component inside it), the second gets the first's channel, and whichever unmounts
 * first removes it for both, so the other silently stops getting live updates.
 */
export function uniqueChannelName(base: string): string {
  const suffix = typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID().slice(0, 8)
    : Math.random().toString(36).slice(2, 10);
  return `${base}:${suffix}`;
}
