/**
 * Rounds you follow but don't play: friends' live rounds and the ones you're watching.
 * Pure shaping, as in src/hooks/useFriendActivity.ts and useSpectatorRounds.ts (keep in step).
 */
export interface FriendshipRow { user_id: string; friend_id: string }
export interface LiveRoundRow { id: string; course_name: string; created_by: string | null }
export interface LivePlayerRow {
  round_id: string | null; name: string | null; profile_id: string | null;
  profiles?: { full_name?: string | null; avatar_url?: string | null } | null;
}
export interface LiveScoreRow { round_id: string | null; hole_number: number }

export interface FollowedRound {
  roundId: string; courseName: string; creatorName: string; creatorAvatar: string | null;
  playerNames: string[]; thru: number;
}

export function friendIdsOf(rows: FriendshipRow[], userId: string): string[] {
  return [...new Set(rows.map(f => (f.user_id === userId ? f.friend_id : f.user_id)))];
}

/** `exclude` = rounds already on Home (the ones you made or play in). */
export function buildFollowed(
  rounds: LiveRoundRow[], players: LivePlayerRow[], scores: LiveScoreRow[], exclude: ReadonlySet<string> = new Set(),
): FollowedRound[] {
  return rounds.filter(r => !exclude.has(r.id)).map(r => {
    const inRound = players.filter(p => p.round_id === r.id);
    const creator = inRound.find(p => p.profile_id === r.created_by);
    return {
      roundId: r.id,
      courseName: r.course_name,
      creatorName: creator?.profiles?.full_name ?? creator?.name ?? 'Unknown',
      creatorAvatar: creator?.profiles?.avatar_url ?? null,
      playerNames: inRound.map(p => p.profiles?.full_name?.split(' ')[0] || p.name?.split(' ')[0] || 'Player'),
      thru: scores.reduce((max, s) => (s.round_id === r.id ? Math.max(max, s.hole_number) : max), 0),
    };
  });
}

export function followedMeta(r: FollowedRound): string {
  const more = r.playerNames.length > 3 ? ` +${r.playerNames.length - 3}` : '';
  return `${r.playerNames.slice(0, 3).join(', ')}${more}${r.thru > 0 ? ` · thru ${r.thru}` : ''}`;
}
