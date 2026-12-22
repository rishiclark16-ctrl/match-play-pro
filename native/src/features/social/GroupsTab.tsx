import { useState } from 'react';
import { Button, Card, Text } from '../../ui';
import { font } from '../../theme/tokens';
import { usePaywall, useSubscription } from '../subscription';
import type { Group } from './groups';
import type { Friend } from './friends';
import { Notice } from './parts';
import { GroupFormSheet } from '../groups/GroupFormSheet';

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
        <Card key={g.id} testID={`group-${n}`} accessibilityLabel={`${g.name}, ${g.members.length} players: ${g.members.map((m) => m.name.split(' ')[0]).join(', ')}`} onPress={() => openGroup(g.id)}>
          <Text style={{ fontFamily: font.bold, fontSize: 17 }}>{g.name}</Text>
          <Text variant="caption" muted numberOfLines={1}>{g.members.map((m) => m.name.split(' ')[0]).join(', ') || 'No members'}</Text>
        </Card>
      ))}
      {creating && <GroupFormSheet userId={userId} friends={friends} onClose={() => setCreating(false)}
        onSaved={(id) => { setCreating(false); reload(); openGroup(id); }} />}
    </>
  );
}
