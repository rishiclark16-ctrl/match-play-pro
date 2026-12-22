/**
 * Native equivalent of web components/profile/NotificationSettings.tsx.
 * Self-contained: reads/writes profiles.notification_preferences for the
 * signed-in user (same column send-push reads). Drop into the Profile screen:
 *   <NotificationSettings userId={user.id} />
 */
import { useCallback, useEffect, useState } from 'react';
import { Linking, Pressable, StyleSheet, Switch, View } from 'react-native';
import { Card, Text } from '../../ui';
import { color, radius, touch } from '../../theme/tokens';
import { supabase } from '../../supabase';
import { checkPushPermission, pushSupported, requestPushPermission, shouldPromptForPush, type PushPermission } from '../../services/push';
import { NOTIFICATION_OPTIONS, mergePreferences, type NotificationPreferences } from './preferences';

export function NotificationSettings({ userId }: { userId: string }) {
  const [permission, setPermission] = useState<PushPermission | null>(null);
  const [canPrompt, setCanPrompt] = useState(false);
  const [prefs, setPrefs] = useState<NotificationPreferences>(mergePreferences(null));
  const [saveError, setSaveError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    (async () => {
      const [perm, prompt, profile] = await Promise.all([
        checkPushPermission(),
        shouldPromptForPush(),
        supabase.from('profiles').select('notification_preferences').eq('id', userId).maybeSingle(),
      ]);
      if (!live) return;
      setPermission(perm);
      setCanPrompt(prompt);
      if (!profile.error) setPrefs(mergePreferences(profile.data?.notification_preferences));
    })().catch(() => {});
    return () => { live = false; };
  }, [userId]);

  const enable = useCallback(async () => {
    const r = await requestPushPermission(userId);
    setPermission(r.success ? 'granted' : await checkPushPermission());
    setCanPrompt(false);
  }, [userId]);

  const toggle = useCallback(async (key: keyof NotificationPreferences, value: boolean) => {
    const prev = prefs;
    const next = { ...prefs, [key]: value };
    setPrefs(next);
    setSaveError(null);
    const { error } = await supabase
      .from('profiles')
      .update({ notification_preferences: next as never })
      .eq('id', userId);
    if (error) { setPrefs(prev); setSaveError("Couldn't save. Check your connection."); }
  }, [prefs, userId]);

  if (!pushSupported() || permission === null) return null;
  const caption = permission === 'granted' ? 'Enabled' : permission === 'denied' ? 'Blocked in Settings' : 'Not enabled';

  return (
    <View style={{ gap: 8 }}>
      <Text variant="label" muted>Notifications</Text>
      <Card>
        <View style={styles.row}>
          <View style={styles.text}>
            <Text variant="body">Push notifications</Text>
            <Text variant="caption" muted>{caption}</Text>
          </View>
          {permission === 'granted' ? (
            <Text variant="caption" tone="forest">On</Text>
          ) : permission === 'denied' ? (
            <Pressable accessibilityRole="button" onPress={() => Linking.openSettings().catch(() => {})} style={styles.link}>
              <Text variant="caption" tone="forest">Open Settings</Text>
            </Pressable>
          ) : canPrompt ? (
            <Pressable accessibilityRole="button" onPress={enable} style={styles.button}>
              <Text variant="caption" style={{ color: color.surface }}>Enable</Text>
            </Pressable>
          ) : null}
        </View>
        {permission === 'granted' && NOTIFICATION_OPTIONS.map(({ key, label, desc }) => (
          <View key={key} style={[styles.row, styles.divider]}>
            <View style={styles.text}>
              <Text variant="body">{label}</Text>
              <Text variant="caption" muted>{desc}</Text>
            </View>
            <Switch value={prefs[key]} onValueChange={(v) => toggle(key, v)} accessibilityLabel={label}
              trackColor={{ true: color.forest }} />
          </View>
        ))}
        {saveError && <Text variant="caption" tone="loss">{saveError}</Text>}
      </Card>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', minHeight: touch.min, gap: 12, paddingVertical: 6 },
  divider: { borderTopWidth: 1, borderTopColor: color.hairline },
  text: { flex: 1, gap: 2 },
  link: { minHeight: touch.min, justifyContent: 'center', paddingHorizontal: 4 },
  button: { minHeight: touch.min, justifyContent: 'center', paddingHorizontal: 16, backgroundColor: color.ink, borderRadius: radius.button },
});
