import { useState } from 'react';
import { Linking, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Constants from 'expo-constants';
import { Card, HeroCard, ScreenHeader, Text } from '../../ui';
import { color, space, touch } from '../../theme/tokens';
import { CONTACTS, FAQS, SUPPORT_EMAIL } from './content';

const open = (url: string) => { Linking.openURL(url).catch(() => {}); };

export function SupportScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const [expanded, setExpanded] = useState<string | null>(null);
  return (
    <View testID="support-screen" style={styles.page}>
      <ScreenHeader title="Support" back />
      <ScrollView contentContainerStyle={{ paddingHorizontal: space.gutter, paddingBottom: insets.bottom + 32, gap: space.section }}>
        <HeroCard>
          <View style={{ gap: 6 }}>
            <Text variant="title" tone={color.onForest} accessibilityRole="header">Need a hand?</Text>
            <Text variant="body" tone={color.onForestMuted}>Questions, bugs or ideas? Email the MATCH team.</Text>
            <Pressable accessibilityRole="link" accessibilityLabel="Email Support" style={styles.cta} onPress={() => open(`mailto:${SUPPORT_EMAIL}`)}>
              <Text variant="body" tone={color.forest}>Email Support · {SUPPORT_EMAIL}</Text>
            </Pressable>
          </View>
        </HeroCard>
        <Card style={{ gap: 0 }}>
          {CONTACTS.map(c => (
            <Row key={c.url} title={c.title} subtitle={c.subtitle} onPress={() => open(c.url)} />
          ))}
        </Card>
        <Text variant="label">FAQ</Text>
        <Card style={{ gap: 0 }}>
          {FAQS.map(f => {
            const isOpen = expanded === f.question;
            return (
              <View key={f.question}>
                <Pressable accessibilityRole="button" accessibilityState={{ expanded: isOpen }} style={styles.row}
                  onPress={() => setExpanded(isOpen ? null : f.question)}>
                  <Text variant="body" style={{ flex: 1 }}>{f.question}</Text>
                  <Text variant="body" muted>{isOpen ? '−' : '+'}</Text>
                </Pressable>
                {isOpen ? <Text variant="body" muted style={{ paddingBottom: 12 }}>{f.answer}</Text> : null}
              </View>
            );
          })}
        </Card>
        <Text variant="label">About</Text>
        <Card style={{ gap: 0 }}>
          <View style={styles.row}><Text variant="body" muted style={{ flex: 1 }}>Version</Text><Text variant="body">{Constants.expoConfig?.version ?? ''}</Text></View>
          <View style={styles.row}><Text variant="body" muted style={{ flex: 1 }}>Developer</Text><Text variant="body">MATCH Golf</Text></View>
        </Card>
        <Text variant="label">Legal</Text>
        <Card style={{ gap: 0 }}>
          <Row title="Privacy Policy" onPress={() => router.push('/privacy-policy')} />
          <Row title="Terms of Service" onPress={() => router.push('/terms-of-service')} />
        </Card>
      </ScrollView>
    </View>
  );
}

function Row({ title, subtitle, onPress }: { title: string; subtitle?: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="link" accessibilityLabel={title} style={styles.row} onPress={onPress}>
      <View style={{ flex: 1 }}>
        <Text variant="body">{title}</Text>
        {subtitle ? <Text variant="caption" muted>{subtitle}</Text> : null}
      </View>
      <Text variant="body" muted>›</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: color.ground },
  row: { flexDirection: 'row', alignItems: 'center', minHeight: touch.min + 8, gap: 12 },
  cta: { marginTop: 8, minHeight: touch.min + 4, borderRadius: 14, backgroundColor: color.lime, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 12 },
});
