import { useState } from 'react';
import { Pressable, View, StyleSheet } from 'react-native';
import { supabase } from '../../supabase';
import { Button, Card, Text } from '../../ui';
import { color, font } from '../../theme/tokens';
import { usePaywall, useSubscription } from '../subscription';
import { createGroup, type Group, type NewMember } from './groups';
import type { Friend } from './friends';
import { Action, Field, FormSheet, Notice, PersonRow } from './parts';

export function GroupsTab({ groups, failed, reload, userId, friends, openGroup }: {
  groups: Group[] | null; failed: boolean; reload: () => void; userId: string; friends: Friend[]; openGroup: (id: string) => void;
}) {
  const paywall = usePaywall();
  const { limits, loading: subLoading } = useSubscription();
  const [creating, setCreating] = useState(false);

  if (!groups) return failed
    ? <Notice title="Couldn't load your groups" body="Check your signal." onRetry={reload} />
    : <Notice title="Loading…" />;
  return (
    <>
      <Button testID="group-new" label="New group" variant="forest" disabled={subLoading}
        onPress={() => (groups.length >= limits.maxGroups ? paywall.open('Unlimited groups') : setCreating(true))} />
      {groups.length === 0 && <Notice title="No groups yet" body="Save your regular foursome and keep a running tab." />}
      {groups.map((g, n) => (
        <Card key={g.id} testID={`group-${n}`} accessibilityLabel={`${g.name}, ${g.members.length} players`} onPress={() => openGroup(g.id)}>
          <Text style={{ fontFamily: font.bold, fontSize: 17 }}>{g.name}</Text>
          <Text variant="caption" muted numberOfLines={1}>{g.members.map((m) => m.name.split(' ')[0]).join(', ') || 'No members'}</Text>
        </Card>
      ))}
      {creating && <CreateGroup userId={userId} friends={friends} onClose={() => setCreating(false)}
        onCreated={(id) => { setCreating(false); reload(); openGroup(id); }} />}
    </>
  );
}

function CreateGroup({ userId, friends, onClose, onCreated }: { userId: string; friends: Friend[]; onClose: () => void; onCreated: (id: string) => void }) {
  const [name, setName] = useState('');
  const [picked, setPicked] = useState<string[]>([]);
  const [guests, setGuests] = useState<string[]>([]);
  const [guest, setGuest] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const addGuest = () => { const g = guest.trim(); if (g) { setGuests((x) => [...x, g]); setGuest(''); } };
  const save = async () => {
    setBusy(true); setError(null);
    const members: NewMember[] = [{ profileId: userId }, ...picked.map((profileId) => ({ profileId })), ...guests.map((guestName) => ({ guestName }))];
    const r = await createGroup(supabase, userId, name, members);
    setBusy(false);
    if (r.success && r.id) onCreated(r.id); else setError(r.error ?? "Couldn't create the group.");
  };

  return (
    <FormSheet visible onClose={onClose} title="New group">
      <Field testID="group-name" label="Group name" placeholder="Group name" value={name} onChangeText={setName} maxLength={50} />
      <Text variant="caption" muted>You're in it. Add your regulars.</Text>
      {friends.map((f, n) => {
        const on = picked.includes(f.id);
        return (
          <Pressable key={f.id} testID={`group-friend-${n}`} accessibilityRole="checkbox" accessibilityState={{ checked: on }}
            accessibilityLabel={f.fullName ?? 'A golfer'}
            onPress={() => setPicked((p) => (on ? p.filter((x) => x !== f.id) : [...p, f.id]))} style={[styles.pick, on && { backgroundColor: color.limeTint }]}>
            <Text style={{ flex: 1 }}>{f.fullName ?? 'A golfer'}</Text>
            <Text style={{ color: color.forest, fontFamily: font.bold }}>{on ? '✓' : ''}</Text>
          </Pressable>
        );
      })}
      {guests.map((g, i) => (
        <PersonRow key={`${g}-${i}`} name={g} sub="Guest" right={<Action label="Remove" tone="muted" accessibilityLabel={`Remove ${g}`} onPress={() => setGuests((x) => x.filter((_, j) => j !== i))} />} />
      ))}
      <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
        <Field testID="group-guest" label="Guest name" placeholder="Guest without an account" value={guest} onChangeText={setGuest} onSubmitEditing={addGuest} maxLength={50} style={{ flex: 1 }} />
        <Action label="Add" tone="muted" disabled={!guest.trim()} onPress={addGuest} />
      </View>
      {error && <Text tone={color.loss}>{error}</Text>}
      <Button testID="group-create" label="Create group" variant="forest" disabled={!name.trim()} loading={busy} onPress={save} />
    </FormSheet>
  );
}
const styles = StyleSheet.create({ pick: { minHeight: 48, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, borderRadius: 14 } });
