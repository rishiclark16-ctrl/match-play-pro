/** Create or edit a group (src/components/groups/CreateGroupSheet.tsx): name, description, friends and guests. */
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { supabase } from '../../supabase';
import { Button, Text } from '../../ui';
import { color, font } from '../../theme/tokens';
import { signedNumberKeyboard } from '../../ui/keyboards';
import { createGroup, type Group, type NewMember } from '../social/groups';
import type { Friend } from '../social/friends';
import { Action, Field, FormSheet, PersonRow } from '../social/parts';
import { updateGroup } from './manage';

interface Person { profileId?: string; guestName?: string; guestHandicap?: number | null; name: string }

export function GroupFormSheet({ userId, friends, group, onClose, onSaved }: {
  userId: string; friends: Friend[]; group?: Group; onClose: () => void; onSaved: (id: string) => void;
}) {
  const [name, setName] = useState(group?.name ?? '');
  const [description, setDescription] = useState(group?.description ?? '');
  // Everyone in the group except me (I'm always in).
  const [people, setPeople] = useState<Person[]>(() => (group?.members ?? []).filter((m) => m.profileId !== userId).map((m) =>
    m.profileId ? { profileId: m.profileId, name: m.name } : { guestName: m.name, guestHandicap: m.handicap, name: m.name }));
  const [guest, setGuest] = useState('');
  const [hcp, setHcp] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const addGuest = () => {
    const g = guest.trim();
    if (!g) return;
    const h = parseFloat(hcp);
    setPeople((x) => [...x, { guestName: g, guestHandicap: Number.isFinite(h) ? h : null, name: g }]);
    setGuest(''); setHcp('');
  };
  const save = async () => {
    setBusy(true); setError(null);
    const members: NewMember[] = [{ profileId: userId }, ...people.map(({ profileId, guestName, guestHandicap }) => ({ profileId, guestName, guestHandicap }))];
    const note = description.trim() || null;
    const r: { success: boolean; id?: string; error?: string } = group
      ? { ...(await updateGroup(supabase, userId, group.id, { name, description: note, members })), id: group.id }
      : await createGroup(supabase, userId, name, members, note);
    setBusy(false);
    if (r.success && r.id) onSaved(r.id); else setError(r.error ?? "Couldn't save the group.");
  };

  // Members who aren't (or are no longer) friends still need a way out.
  const others = people.filter((p) => !p.profileId || !friends.some((f) => f.id === p.profileId));

  return (
    <FormSheet visible onClose={onClose} title={group ? 'Edit group' : 'New group'}>
      <Field testID="group-name" label="Group name" placeholder="Group name" value={name} onChangeText={setName} maxLength={50} />
      <Field testID="group-description" label="Description (optional)" placeholder="Description (optional)" value={description} onChangeText={setDescription} maxLength={200} />
      <Text variant="caption" muted>You're in it. Add your regulars.</Text>
      {friends.map((f, n) => {
        const on = people.some((p) => p.profileId === f.id);
        return (
          <Pressable key={f.id} testID={`group-friend-${n}`} accessibilityRole="checkbox" accessibilityState={{ checked: on }}
            accessibilityLabel={f.fullName ?? 'A golfer'}
            onPress={() => setPeople((p) => (on ? p.filter((x) => x.profileId !== f.id) : [...p, { profileId: f.id, name: f.fullName ?? 'A golfer' }]))}
            style={[styles.pick, on && { backgroundColor: color.limeTint }]}>
            <Text style={{ flex: 1 }}>{f.fullName ?? 'A golfer'}</Text>
            <Text style={{ color: color.forest, fontFamily: font.bold }}>{on ? '✓' : ''}</Text>
          </Pressable>
        );
      })}
      {others.map((p, i) => (
        <PersonRow key={`${p.name}-${i}`} name={p.name} sub={p.profileId ? undefined : p.guestHandicap != null ? `Guest · HCP ${p.guestHandicap}` : 'Guest'}
          right={<Action testID={`group-remove-${i}`} label="Remove" tone="muted" accessibilityLabel={`Remove ${p.name}`} onPress={() => setPeople((x) => x.filter((y) => y !== p))} />} />
      ))}
      <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
        <Field testID="group-guest" label="Guest name" placeholder="Guest name" value={guest} onChangeText={setGuest} onSubmitEditing={addGuest} maxLength={50} style={{ flex: 1 }} />
        <Field testID="group-guest-hcp" label="Guest handicap" placeholder="HCP" value={hcp} onChangeText={setHcp} keyboardType={signedNumberKeyboard} maxLength={5} style={{ width: 70 }} />
        <Action testID="group-guest-add" label="Add" tone="muted" disabled={!guest.trim()} onPress={addGuest} />
      </View>
      {error && <Text accessibilityRole="alert" tone={color.loss}>{error}</Text>}
      <Button testID="group-create" label={group ? 'Save group' : 'Create group'} variant="forest" disabled={!name.trim() || people.length < 1} loading={busy} onPress={save} />
    </FormSheet>
  );
}
const styles = StyleSheet.create({ pick: { minHeight: 48, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, borderRadius: 14 } });
