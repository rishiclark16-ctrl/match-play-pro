import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { supabase } from '../../supabase';
import { Button, Card, Text } from '../../ui';
import { color } from '../../theme/tokens';
import { usePaywall, useSubscription } from '../subscription';
import {
  acceptRequest, removeFriendship, searchByName, sendRequest, sendRequestByCode, sendRequestByPhone,
  type FriendsData, type Person, type Result,
} from './friends';
import { Action, Field, MoreButton, Notice, PersonRow, SectionLabel, Segmented } from './parts';
import type { Subject } from './ModerationSheet';
import { FriendQrActions } from '../qr/FriendQrActions';
import { FriendTools } from '../friends/FriendTools';

type Mode = 'name' | 'code' | 'phone';
const hcp = (h: number | null) => (h == null ? undefined : `Handicap ${h < 0 ? '+' + Math.abs(h) : h}`);

export function FriendsTab({ data, failed, reload, userId, blockedIds, openProfile, onMore, addCode }: {
  data: FriendsData | null; failed: boolean; reload: () => Promise<void> | void; userId: string; blockedIds: ReadonlySet<string>;
  openProfile: (id: string) => void; onMore: (s: Subject) => void;
  /** A friend code from a scanned QR (matchgolf://social?tab=friends&add=CODE). */
  addCode?: string;
}) {
  const paywall = usePaywall();
  const { limits, loading: subLoading } = useSubscription();
  const [mode, setMode] = useState<Mode>('name');
  const [value, setValue] = useState('');
  const [results, setResults] = useState<Person[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<{ text: string; ok: boolean } | null>(null);
  const searchSeq = useRef(0);

  // Filled in, not sent: the golfer taps Send.
  useEffect(() => { if (addCode) { setMode('code'); setValue(addCode.toUpperCase()); } }, [addCode]);

  // Debounced name search; only the latest answer counts.
  useEffect(() => {
    const n = ++searchSeq.current;
    if (mode !== 'name' || value.trim().length < 2) { setResults(null); return; }
    const t = setTimeout(() => {
      searchByName(supabase, userId, value).then((r) => { if (n === searchSeq.current) setResults(r); }, () => {});
    }, 350);
    return () => clearTimeout(t);
  }, [mode, value, userId]);

  const friends = (data?.friends ?? []).filter((f) => !blockedIds.has(f.id));
  const requests = (data?.requests ?? []).filter((r) => !blockedIds.has(r.id));
  const atLimit = friends.length >= limits.maxFriends;
  /** Free accounts stop at the friend limit. */
  const gate = () => { if (atLimit) paywall.open('Unlimited friends'); return atLimit; };

  const act = async (key: string, action: () => Promise<Result>, done?: string) => {
    setBusy(key); setMessage(null);
    const r = await action().catch((): Result => ({ success: false, error: 'Something went wrong. Try again.' }));
    await reload();
    setBusy(null);
    if (!r.success) setMessage({ text: r.error ?? 'Something went wrong. Try again.', ok: false });
    else if (done) setMessage({ text: done, ok: true });
    return r.success;
  };
  const sendTyped = async () => {
    if (!value.trim() || gate()) return;
    const ok = await act('send', () => (mode === 'code' ? sendRequestByCode : sendRequestByPhone)(supabase, userId, value), 'Friend request sent!');
    if (ok) setValue('');
  };

  return (
    <>
      {message && <Text tone={message.ok ? color.forest : color.loss} accessibilityLiveRegion="polite">{message.text}</Text>}

      {requests.length > 0 && (
        <>
          <SectionLabel>Friend requests</SectionLabel>
          {requests.map((r, n) => (
            <Card key={r.friendshipId}>
              <PersonRow name={r.fullName ?? 'A golfer'} sub={hcp(r.handicap)} onPress={() => openProfile(r.id)}
                right={<MoreButton testID={`request-more-${n}`} label={`More options for ${r.fullName ?? 'this golfer'}`}
                  onPress={() => onMore({ target: { targetType: 'profile', targetId: r.id, targetUserId: r.id }, name: r.fullName, noun: 'profile' })} />} />
              <View style={{ flexDirection: 'row', gap: 8, justifyContent: 'flex-end' }}>
                <Action testID={`request-decline-${n}`} label="Decline" tone="muted" disabled={busy !== null}
                  onPress={() => act(r.friendshipId, () => removeFriendship(supabase, r.friendshipId))} />
                <Action testID={`request-accept-${n}`} label="Accept" disabled={busy !== null || subLoading}
                  onPress={() => { if (!gate()) act(r.friendshipId, () => acceptRequest(supabase, userId, r), 'Friend added!'); }} />
              </View>
            </Card>
          ))}
        </>
      )}

      <SectionLabel>Add a friend</SectionLabel>
      <FriendQrActions onAdded={() => { reload(); }} />
      <Card style={{ gap: 10 }}>
        <Segmented<Mode> value={mode} onChange={(m) => { setMode(m); setValue(''); setMessage(null); }}
          options={[{ id: 'name', label: 'Name' }, { id: 'code', label: 'Code' }, { id: 'phone', label: 'Phone' }]} />
        <Field testID="friend-search" label={mode === 'name' ? 'Search by name' : mode === 'code' ? 'Friend code' : 'Phone number'}
          placeholder={mode === 'name' ? 'Search by name' : mode === 'code' ? 'Friend code' : 'Phone number'}
          value={value} onChangeText={setValue} autoCorrect={false}
          autoCapitalize={mode === 'code' ? 'characters' : mode === 'name' ? 'words' : 'none'}
          keyboardType={mode === 'phone' ? 'phone-pad' : 'default'} />
        {mode !== 'name' && <Button testID="friend-send" label="Send request" variant="forest" disabled={!value.trim() || subLoading} loading={busy === 'send'} onPress={sendTyped} />}
        {mode === 'name' && results && results.length === 0 && <Text variant="caption" muted>No golfers found.</Text>}
        {mode === 'name' && results?.filter((p) => !blockedIds.has(p.id)).map((p, n) => {
          const status = friends.some((f) => f.id === p.id) ? 'Friends' : data?.sentTo.includes(p.id) ? 'Requested' : null;
          return (
            <PersonRow key={p.id} name={p.fullName ?? 'A golfer'} sub={hcp(p.handicap)} onPress={() => openProfile(p.id)}
              right={status ? <Text variant="label">{status}</Text> : (
                <Action testID={`search-add-${n}`} label="Add" accessibilityLabel={`Add ${p.fullName ?? 'golfer'}`} disabled={busy !== null || subLoading}
                  onPress={() => { if (!gate()) act(p.id, () => sendRequest(supabase, userId, p.id), 'Friend request sent!'); }} />
              )} />
          );
        })}
      </Card>

      <FriendTools userId={userId} gate={gate} onAdded={() => { reload(); }} />

      <SectionLabel>{`Your friends · ${friends.length}${limits.maxFriends !== Infinity ? ` of ${limits.maxFriends}` : ''}`}</SectionLabel>
      {atLimit && !subLoading && <Button testID="friends-upgrade" label="Go Pro for unlimited friends" variant="lime" onPress={() => paywall.open('Unlimited friends')} />}
      {!data ? (failed ? <Notice title="Couldn't load your friends" body="Check your signal." onRetry={() => reload()} /> : <Notice title="Loading…" />)
        : friends.length === 0 ? <Notice title="Bring your foursome" body="Add friends to follow their rounds and settle up." />
          : (
            <Card>
              {friends.map((f, n) => (
                <PersonRow key={f.id} testID={`friend-${n}`} name={f.fullName ?? 'A golfer'} sub={hcp(f.handicap)} onPress={() => openProfile(f.id)} />
              ))}
            </Card>
          )}
    </>
  );
}
