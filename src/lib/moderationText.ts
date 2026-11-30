/** Words shared by the report / block UI (kept out of components for fast refresh). */

export function firstName(name: string | null | undefined): string {
  const first = (name ?? '').trim().split(/\s+/)[0];
  return first || 'this golfer';
}

export const BLOCK_WARNING =
  "You won't see their messages, comments or rounds, and they can't send you friend requests or notifications.";
