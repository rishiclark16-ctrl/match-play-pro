import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render as rtlRender, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { toast } from 'sonner';
// spyOn (not vi.mock) for shared modules, so nothing leaks into other test files.
import * as authModule from '@/hooks/useAuth';
import * as posthogModule from '@/lib/posthog';
import * as socialFeedModule from '@/hooks/useSocialFeed';
import * as leaderboardModule from './SeasonLeaderboard';
import * as detailSheetModule from './RoundDetailSheet';
import { __resetBlockStoreForTests, __setModerationClientForTests } from '@/hooks/useModeration';
import { ReportSheet } from './ReportSheet';
import { REPORT_REASONS, REPORT_THANKS } from '@/lib/moderationText';
import { ModerationMenu } from './ModerationMenu';
import { FeedItem } from './FeedItem';
import { SocialFeedTab } from './SocialFeedTab';
import { WatchPartyChat } from '@/components/golf/WatchPartyChat';
import type { WatchPartyMessage } from '@/hooks/useWatchPartyChat';
import type { FeedRoundItem } from '@/hooks/useSocialFeed';

// The hook reads Supabase through a test seam: other test files replace the client
// module with their own stand-ins (bun shares module mocks), so spying on it is unreliable.
type FromImpl = (table: string) => unknown;
function setFrom(impl: FromImpl) {
  __setModerationClientForTests({ from: impl } as unknown as Parameters<typeof __setModerationClientForTests>[0]);
}

// Unmount only what this file rendered. RTL's global cleanup() would also unmount hooks
// other test files left mounted, whose teardown then runs against their own mocks.
const mounted: { unmount: () => void }[] = [];
function render(ui: Parameters<typeof rtlRender>[0]) {
  const result = rtlRender(ui);
  mounted.push(result);
  return result;
}

const ME = 'me-1';
const JACK = 'jack-2';
const SAM = 'sam-3';

type Result = { data?: unknown; error: unknown };
let inserts: Record<string, unknown[]>;

function mockBackend({ blocked = [] as string[], reportError = null as unknown } = {}) {
  inserts = {};
  setFrom(((table: string) => {
    let result: Result = { data: [], error: null };
    if (table === 'user_blocks') result = { data: blocked.map((id) => ({ blocked_id: id })), error: null };
    const builder: Record<string, unknown> = {};
    const self = () => builder;
    Object.assign(builder, {
      select: self, eq: self, or: self, delete: self, in: self, order: self,
      insert: (row: unknown) => {
        (inserts[table] ??= []).push(row);
        if (table === 'content_reports') result = { error: reportError };
        return builder;
      },
      then: (resolve: (r: Result) => unknown, reject?: (e: unknown) => unknown) => Promise.resolve(result).then(resolve, reject),
    });
    return builder;
  }));
}

beforeEach(() => {
  __resetBlockStoreForTests();
  if (!Element.prototype.scrollIntoView) Element.prototype.scrollIntoView = () => {};
  vi.spyOn(authModule, 'useAuth').mockReturnValue({ user: { id: ME } } as unknown as ReturnType<typeof authModule.useAuth>);
  vi.spyOn(posthogModule, 'capture').mockImplementation((() => {}) as typeof posthogModule.capture);
  vi.spyOn(toast, 'success').mockImplementation((() => '') as unknown as typeof toast.success);
  vi.spyOn(toast, 'error').mockImplementation((() => '') as unknown as typeof toast.error);
  // Another test file replaces the whole 'sonner' module with vi.fn()s, and bun shares
  // that across files. Spying on an existing mock returns that mock, calls and all, so
  // a toast from the previous test would still count here. Start each test at zero.
  for (const fn of [toast.success, toast.error, posthogModule.capture]) {
    (fn as unknown as ReturnType<typeof vi.fn>).mockClear();
  }
});

afterEach(() => {
  while (mounted.length) mounted.pop()!.unmount();
  vi.restoreAllMocks();
  __setModerationClientForTests(null);
  __resetBlockStoreForTests();
});

function msg(id: string, authorId: string, authorName: string, body: string): WatchPartyMessage {
  return { id, authorId, authorName, authorAvatar: null, body, isPostReveal: false, isPlayer: false, createdAt: '2026-11-30T12:00:00Z' };
}

function feedItem(roundId: string, creatorId: string, creatorName: string, courseName: string): FeedRoundItem {
  return {
    roundId, courseName, creatorId, creatorName, creatorAvatar: null,
    completedAt: '2026-11-29T12:00:00Z', participantIds: [creatorId], participantNames: [creatorName],
    commentCount: 0, games: [], playerScores: [], reactions: [], totalReactions: 0, holes: 18, watchPartyMessageCount: 0,
  };
}

describe('ReportSheet', () => {
  it('lists the six reasons, needs one, files the report and thanks the user', async () => {
    mockBackend();
    const onOpenChange = vi.fn();
    render(
      <ReportSheet open onOpenChange={onOpenChange} target={{ targetType: 'round_comment', targetId: 'c-1', targetUserId: JACK }} noun="comment" />,
    );

    expect(screen.getByText('Report')).toBeTruthy();
    expect(screen.getAllByRole('radio')).toHaveLength(6);
    for (const r of REPORT_REASONS) expect(screen.getByText(r.label)).toBeTruthy();

    const submit = screen.getByRole('button', { name: 'Submit' }) as HTMLButtonElement;
    expect(submit.disabled).toBe(true);

    fireEvent.click(screen.getByRole('radio', { name: /spam/i }));
    fireEvent.change(screen.getByLabelText(/anything else/i), { target: { value: 'Selling clubs' } });
    expect(submit.disabled).toBe(false);
    fireEvent.click(submit);

    await waitFor(() => expect(toast.success).toHaveBeenCalledWith(REPORT_THANKS));
    expect(inserts.content_reports[0]).toMatchObject({
      reporter_id: ME, target_type: 'round_comment', target_id: 'c-1', target_user_id: JACK, reason: 'spam', details: 'Selling clubs',
    });
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it('shows an error toast and stays open when the report fails', async () => {
    mockBackend({ reportError: { code: '500', message: 'down' } });
    const onOpenChange = vi.fn();
    render(<ReportSheet open onOpenChange={onOpenChange} target={{ targetType: 'profile', targetId: JACK }} />);

    fireEvent.click(screen.getByRole('radio', { name: /harassment/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Submit' }));

    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    expect(toast.success).not.toHaveBeenCalled();
    expect(onOpenChange).not.toHaveBeenCalledWith(false);
  });
});

describe('ModerationMenu', () => {
  it('renders nothing on your own content', () => {
    mockBackend();
    const { container } = render(
      <ModerationMenu target={{ targetType: 'round_message', targetId: 'm1', targetUserId: ME }} targetName="Me" noun="message" />,
    );
    expect(container.innerHTML).toBe('');
  });

  it('renders nothing on your own profile', () => {
    mockBackend();
    const { container } = render(
      <ModerationMenu target={{ targetType: 'profile', targetId: ME, targetUserId: ME }} targetName="Me" noun="profile" />,
    );
    expect(container.innerHTML).toBe('');
  });

  it('offers Report and Block, and blocks after the confirm', async () => {
    mockBackend();
    render(
      <ModerationMenu target={{ targetType: 'round_message', targetId: 'm1', targetUserId: JACK }} targetName="Jack Thompson" noun="message" />,
    );

    fireEvent.click(screen.getByRole('button', { name: /more options for jack's message/i }));
    expect(screen.getByRole('button', { name: /report message/i })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /block jack/i }));

    expect(screen.getByText('Block Jack?')).toBeTruthy();
    expect(screen.getByText(/they can't send you friend requests or notifications/i)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Block' }));

    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('You blocked Jack.'));
    expect(inserts.user_blocks[0]).toEqual({ blocker_id: ME, blocked_id: JACK });
  });
});

describe('WatchPartyChat', () => {
  it("hides blocked authors' messages and shows the menu only on others' messages", async () => {
    mockBackend({ blocked: [JACK] });
    render(
      <WatchPartyChat
        messages={[msg('1', JACK, 'Jack Thompson', 'blocked words'), msg('2', SAM, 'Sam Lee', 'nice birdie'), msg('3', ME, 'Me Myself', 'thanks')]}
        currentUserId={ME}
        isRoundComplete={false}
        submitting={false}
        onSend={async () => true}
      />,
    );

    await waitFor(() => expect(screen.queryByText('blocked words')).toBeNull());
    expect(screen.getByText('nice birdie')).toBeTruthy();
    expect(screen.getByText('thanks')).toBeTruthy();
    const menus = screen.getAllByTestId('moderation-menu');
    expect(menus).toHaveLength(1);
    expect(menus[0].getAttribute('aria-label')).toMatch(/sam/i);
  });
});

describe('Social feed', () => {
  it('shows no Report/Block on your own round, and a menu on a friend\'s', () => {
    mockBackend();
    const mine = render(<MemoryRouter><FeedItem item={feedItem('r1', ME, 'Me Myself', 'Pebble')} onPress={() => {}} currentUserId={ME} /></MemoryRouter>);
    expect(mine.queryByTestId('moderation-menu')).toBeNull();
    mounted.splice(mounted.indexOf(mine), 1);
    mine.unmount();

    render(<MemoryRouter><FeedItem item={feedItem('r2', SAM, 'Sam Lee', 'Sonoma')} onPress={() => {}} currentUserId={ME} /></MemoryRouter>);
    expect(screen.getByTestId('moderation-menu').getAttribute('aria-label')).toMatch(/sam's round/i);
  });

  it("hides rounds posted by someone you blocked", async () => {
    mockBackend({ blocked: [JACK] });
    vi.spyOn(leaderboardModule, 'SeasonLeaderboard').mockImplementation((() => null) as unknown as typeof leaderboardModule.SeasonLeaderboard);
    vi.spyOn(detailSheetModule, 'RoundDetailSheet').mockImplementation((() => null) as unknown as typeof detailSheetModule.RoundDetailSheet);
    vi.spyOn(socialFeedModule, 'useSocialFeed').mockReturnValue({
      items: [feedItem('r1', JACK, 'Jack Thompson', 'Jack Course'), feedItem('r2', SAM, 'Sam Lee', 'Sam Course')],
      loading: false,
      error: null,
      refetch: vi.fn(),
    } as unknown as ReturnType<typeof socialFeedModule.useSocialFeed>);

    render(<MemoryRouter><SocialFeedTab /></MemoryRouter>);

    await waitFor(() => expect(screen.queryByText('Jack Course')).toBeNull());
    expect(screen.getByText('Sam Course')).toBeTruthy();
  });
});
