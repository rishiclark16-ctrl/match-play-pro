/** Edit or delete a group (the web app has no "leave": only the owner sees a group). */
import { useState } from 'react';
import { Alert } from 'react-native';
import { useRouter } from 'expo-router';
import { supabase } from '../../supabase';
import { Button, Text } from '../../ui';
import { color } from '../../theme/tokens';
import { loadFriends } from '../social/friends';
import type { Group } from '../social/groups';
import { useLoad } from '../social/hooks';
import { GroupFormSheet } from './GroupFormSheet';
import { deleteGroup } from './manage';

export function GroupActions({ group, userId, onChanged }: { group: Group; userId: string; onChanged: () => void }) {
  const router = useRouter();
  const friends = useLoad(userId, () => loadFriends(supabase, userId));
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const remove = async () => {
    setBusy(true); setError(null);
    const r = await deleteGroup(supabase, group.id);
    setBusy(false);
    if (!r.success) return setError(r.error ?? "Couldn't delete the group.");
    if (router.canGoBack()) router.back(); else router.replace('/social' as never);
  };

  return (
    <>
      <Button testID="group-edit" label="Edit group" variant="muted" onPress={() => setEditing(true)} />
      <Button testID="group-delete" label="Delete group" variant="muted" loading={busy}
        onPress={() => Alert.alert(`Delete ${group.name}?`, 'The group and its tab are removed for good.', [
          { text: 'Cancel', style: 'cancel' }, { text: 'Delete', style: 'destructive', onPress: remove },
        ])} />
      {error && <Text accessibilityRole="alert" tone={color.loss}>{error}</Text>}
      {editing && <GroupFormSheet userId={userId} group={group} friends={friends.data?.friends ?? []} onClose={() => setEditing(false)}
        onSaved={() => { setEditing(false); onChanged(); }} />}
    </>
  );
}
