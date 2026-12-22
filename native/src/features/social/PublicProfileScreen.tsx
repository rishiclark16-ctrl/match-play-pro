/** Another golfer's profile: handicap, a stats summary, friendship, and report / block. */
import { useState } from 'react';
import { Alert, ScrollView, View } from 'react-native';
import { useRouter } from 'expo-router';
import { computeUserStats } from '@/lib/computeUserStats';
import { useAuth } from '../../data';
import { supabase } from '../../supabase';
import { Button, Card, EmptyState, HeroCard, HeroTile, LoadingState, ScreenHeader, Text } from '../../ui';
import { color, font, space } from '../../theme/tokens';
import { usePaywall, useSubscription } from '../subscription';
import { acceptRequest, fetchRelationRows, relationWith, removeFriendship, sendRequest, type Result } from './friends';
import { useLoad } from './hooks';
import { BLOCK_WARNING, firstName, loadBlockedUsers, unblockUser, useBlockedIds } from '../../data/moderation';
import { ModerationSheet, type Subject } from './ModerationSheet';
import { Avatar, MoreButton, Notice, SectionLabel } from './parts';

const TEES: Record<string, string> = { back: 'Black', blue: 'Blue', white: 'White', gold: 'Gold', red: 'Red' };

const toPar = (n: number) => (n > 0 ? `+${n}` : n === 0 ? 'E' : `${n}`);

interface Profile {
  id: string; full_name: string | null; handicap: number | null; home_course_name: string | null;
  tee_preference: string | null; created_at: string | null;
}

async function load(me: string, id: string) {
  const [p, rows, stats] = await Promise.all([
    supabase.from('profiles').select('id, full_name, handicap, home_course_name, tee_preference, created_at').eq('id', id).maybeSingle(),
    fetchRelationRows(supabase, me),
    computeUserStats(id, supabase as never).catch(() => null),
    loadBlockedUsers(supabase, me),
  ]);
  if (p.error) throw p.error;
  return {
    profile: p.data as Profile | null,
    relation: relationWith(rows, me, id),
    friendCount: rows.filter((r) => r.status === 'accepted').length,
    stats,
  };
}

export function PublicProfileScreen({ id }: { id: string }) {
  const router = useRouter();
  const { userId } = useAuth();
  const paywall = usePaywall();
  const { limits, loading: subLoading } = useSubscription();
  const blockedIds = useBlockedIds(userId);
  const { data, failed, reload } = useLoad(userId && `${userId}:${id}`, () => load(userId!, id));
  const [subject, setSubject] = useState<Subject | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const profile = data?.profile ?? null;
  const self = id === userId;
  const blocked = blockedIds.has(id);
  const act = async (action: () => Promise<Result | { success: boolean; error?: string }>) => {
    setBusy(true); setError(null);
    const r = await action().catch((): Result => ({ success: false, error: 'Something went wrong. Try again.' }));
    await reload();
    setBusy(false);
    if (!r.success) setError(r.error ?? 'Something went wrong. Try again.');
  };
  const gate = () => {
    const at = (data?.friendCount ?? 0) >= limits.maxFriends;
    if (at) paywall.open('Unlimited friends');
    return at;
  };

  const header = (
    <ScreenHeader title="Golfer" back right={profile && !self && (
      <MoreButton testID="profile-more" label={`More options for ${profile.full_name ?? 'this golfer'}`}
        onPress={() => setSubject({ target: { targetType: 'profile', targetId: id, targetUserId: id }, name: profile.full_name, noun: 'profile' })} />
    )} />
  );

  let body;
  if (!data) {
    body = failed ? <EmptyState title="Couldn't load this profile" body="Check your signal." actionLabel="Try again" onAction={reload} /> : <LoadingState />;
  } else if (!profile) {
    body = <EmptyState title="Profile not found" body="This player doesn't have a MATCH account." />;
  } else if (blocked) {
    // A blocked golfer's profile shows nothing but the way back.
    body = (
      <View testID="blocked-profile" style={{ padding: space.gutter, gap: 10 }}>
        <Card style={{ gap: 8 }}>
          <Text style={{ fontFamily: font.bold, fontSize: 18 }}>You blocked {profile.full_name ?? 'this golfer'}</Text>
          <Text muted>{BLOCK_WARNING}</Text>
          {error && <Text tone={color.loss}>{error}</Text>}
          <Button testID="profile-unblock" label={`Unblock ${firstName(profile.full_name)}`} variant="forest" loading={busy}
            onPress={() => act(() => unblockUser(supabase, userId, id))} />
        </Card>
      </View>
    );
  } else {
    const { status, friendshipId } = data.relation;
    const stats = data.stats;
    const h = profile.handicap;
    const avg = stats?.avgScore;
    body = (
      <ScrollView contentContainerStyle={{ padding: space.gutter, gap: 14, paddingBottom: 40 }}>
        <HeroCard>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
            <Avatar name={profile.full_name} size={64} />
            <View style={{ flex: 1 }}>
              <Text variant="title" accessibilityRole="header" tone={color.onForest} numberOfLines={1}>{profile.full_name ?? 'Unknown'}</Text>
              {profile.created_at && <Text variant="caption" tone={color.onForestMuted}>On MATCH since {new Date(profile.created_at).toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}</Text>}
            </View>
          </View>
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 14 }}>
            <HeroTile lime style={{ flex: 1 }}>
              <Text variant="label" tone={color.forest}>Handicap</Text>
              <Text variant="score" tone={color.forest}>{h == null ? '–' : h < 0 ? `+${Math.abs(h)}` : `${h}`}</Text>
            </HeroTile>
            <HeroTile style={{ flex: 2 }}>
              <Text variant="label" tone={color.onForestMuted}>Home course</Text>
              <Text tone={color.onForest} numberOfLines={2}>{profile.home_course_name ?? '–'}</Text>
            </HeroTile>
          </View>
        </HeroCard>

        {!self && (
          <View style={{ gap: 8 }}>
            {status === 'none' && <Button testID="profile-add" label="Add friend" variant="forest" loading={busy} disabled={subLoading}
              onPress={() => { if (!gate()) act(() => sendRequest(supabase, userId!, id)); }} />}
            {status === 'pending_sent' && <Button label="Request sent" variant="muted" disabled />}
            {status === 'pending_received' && <Button testID="profile-accept" label="Accept request" variant="lime" loading={busy} disabled={subLoading}
              onPress={() => { if (!gate()) act(() => acceptRequest(supabase, userId!, { friendshipId: friendshipId!, id })); }} />}
            {status === 'friends' && <Button testID="profile-remove" label="Friends · Remove" variant="muted" loading={busy}
              onPress={() => Alert.alert(`Remove ${firstName(profile.full_name)}?`, 'You will no longer be friends.', [
                { text: 'Cancel', style: 'cancel' },
                { text: 'Remove', style: 'destructive', onPress: () => act(() => removeFriendship(supabase, friendshipId!)) },
              ])} />}
            {error && <Text tone={color.loss} accessibilityLiveRegion="polite">{error}</Text>}
          </View>
        )}

        <SectionLabel>{self ? 'Your golf' : 'Rounds you can see'}</SectionLabel>
        {!stats ? <Notice title="Couldn't load stats" onRetry={reload} />
          : stats.roundsPlayed === 0 ? <Notice title="No shared rounds yet" body="Play a round together to see their numbers." />
            : (
              <Card testID="profile-stats" style={{ gap: 6 }}>
                <Stat label="Rounds" value={`${stats.roundsPlayed}`} />
                <Stat label="Average to par, per hole" value={avg == null ? '–' : `${avg > 0 ? '+' : ''}${avg.toFixed(2)}`} />
                <Stat label="Birdies or better" value={`${stats.scoreDistribution.birdies + stats.scoreDistribution.eagles}`} />
                <Stat label="Best round, to par" value={stats.bestRound ? `${toPar(stats.bestRound.score)} · ${stats.bestRound.courseName}` : '–'} />
              </Card>
            )}
        <Card>
          <Stat label="Plays from" value={profile.tee_preference ? TEES[profile.tee_preference] ?? profile.tee_preference : '–'} />
        </Card>
      </ScrollView>
    );
  }

  return (
    <View testID="profile-screen" style={{ flex: 1, backgroundColor: color.ground }}>
      {header}
      {body}
      <ModerationSheet subject={subject} userId={userId} onClose={() => setSubject(null)} onChanged={reload} />
      {self && data && <Button label="Edit profile" variant="muted" onPress={() => router.replace('/profile' as never)} style={{ margin: space.gutter }} />}
    </View>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View accessible accessibilityLabel={`${label}: ${value}`} style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12, minHeight: 32, alignItems: 'center' }}>
      <Text variant="caption" muted>{label}</Text>
      <Text style={{ flexShrink: 1, textAlign: 'right' }} numberOfLines={1}>{value}</Text>
    </View>
  );
}
