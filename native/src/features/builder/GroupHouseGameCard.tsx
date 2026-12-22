/** Group screen: the group's house game (edit) or a button to build one with the AI Game Builder. */
import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { Button, Card, Text } from '../../ui';
import { font } from '../../theme/tokens';
import { supabase } from '../../supabase';
import type { HouseGame } from '@/types/houseGame';
import { loadHouseGame } from './api';

export function GroupHouseGameCard({ groupId }: { groupId: string }) {
  const router = useRouter();
  const [game, setGame] = useState<HouseGame | null | undefined>(undefined);
  useFocusEffect(useCallback(() => {
    let live = true;
    loadHouseGame(supabase, groupId).then(g => { if (live) setGame(g); }).catch(() => { if (live) setGame(null); });
    return () => { live = false; };
  }, [groupId]));
  if (game === undefined) return null;
  return game ? (
    <Card testID="group-house-game" onPress={() => router.push(`/groups/${groupId}/house-game/edit` as never)} accessibilityLabel={`Edit house game ${game.name}`}>
      <Text style={{ fontFamily: font.bold }}>{game.name}</Text>
      <Text variant="caption" muted>{game.activePrimitives.length} rules · tap to edit</Text>
    </Card>
  ) : (
    <View>
      <Button testID="group-build-house-game" label="Build the group's house game" variant="forest"
        onPress={() => router.push(`/groups/${groupId}/house-game/new` as never)} />
    </View>
  );
}
