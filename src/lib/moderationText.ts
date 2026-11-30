/** Words shared by the report / block UI (kept out of components for fast refresh). */
import type { ReportReason } from '@/hooks/useModeration';

export const REPORT_REASONS: { value: ReportReason; label: string }[] = [
  { value: 'harassment', label: 'Harassment or bullying' },
  { value: 'hate', label: 'Hate speech' },
  { value: 'sexual', label: 'Sexual content' },
  { value: 'spam', label: 'Spam' },
  { value: 'violence', label: 'Violence or threats' },
  { value: 'other', label: 'Something else' },
];

export const REPORT_THANKS = "Thanks. We'll review it within 24 hours.";

export function firstName(name: string | null | undefined): string {
  const first = (name ?? '').trim().split(/\s+/)[0];
  return first || 'this golfer';
}

export const BLOCK_WARNING =
  "You won't see their messages, comments or rounds, and they can't send you friend requests or notifications.";
