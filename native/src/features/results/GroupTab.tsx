/**
 * "Add to group tab" under the settle-up (web AddToGroupTab): hidden with no groups or
 * nothing to settle. Not Pro-gated, the same as web.
 */
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { useAuth } from '../../data';
import { supabase } from '../../supabase';
import { color, touch } from '../../theme/tokens';
import { Button, Card, Sheet, Text } from '../../ui';
import { addRoundToTab, loadTabGroups, type TabClient, type TabGroup } from './tabLedger';
import type { NetSettlement } from './engineBits';
import type { Player } from '../../engine';

const client = supabase as unknown as TabClient;

export function GroupTab({ roundId, courseName, settlements, players }: {
  roundId: string; courseName: string; settlements: NetSettlement[]; players: Player[];
}) {
  const { userId } = useAuth();
  const [groups, setGroups] = useState<TabGroup[]>([]);
  const [picking, setPicking] = useState(false);
  const [adding, setAdding] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    if (!userId || roundId === 'demo') { setGroups([]); return; }
    loadTabGroups(client, userId).then(g => { if (live) setGroups(g); });
    return () => { live = false; };
  }, [userId, roundId]);

  if (!groups.length || !settlements.length) return null;

  const add = async (groupId: string) => {
    setPicking(false); setAdding(true); setError(null);
    const r = await addRoundToTab(client, { roundId, groupId, courseName, settlements, players });
    setAdding(false);
    Haptics.notificationAsync(r.ok ? Haptics.NotificationFeedbackType.Success : Haptics.NotificationFeedbackType.Error).catch(() => {});
    if (r.ok === false) setError(r.error);
    else setDone(r.message);
  };

  if (done) {
    return <Card><Text testID="tab-added" tone={color.forest}>{done}</Text></Card>;
  }
  return (
    <View style={{ gap: 8 }}>
      <Button label="Add to group tab" variant="muted" loading={adding}
        onPress={() => (groups.length === 1 ? add(groups[0].id) : setPicking(true))} />
      {error && <Text accessibilityRole="alert" tone={color.loss}>{error}</Text>}
      <Sheet visible={picking} onClose={() => setPicking(false)} title="Add to which group?">
        <ScrollView style={{ maxHeight: 360 }}>
          {groups.map(g => (
            <Pressable key={g.id} accessibilityRole="button" accessibilityLabel={`${g.name}, ${g.members} members`} onPress={() => add(g.id)}
              style={({ pressed }) => [{ minHeight: touch.min + 8, flexDirection: 'row', alignItems: 'center', gap: 12 }, pressed && { opacity: 0.6 }]}>
              <Text style={{ flex: 1 }} numberOfLines={1}>{g.name}</Text>
              <Text variant="caption" muted>{`${g.members} members`}</Text>
            </Pressable>
          ))}
        </ScrollView>
      </Sheet>
    </View>
  );
}
