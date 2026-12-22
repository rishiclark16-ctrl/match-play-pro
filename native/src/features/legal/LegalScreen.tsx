import { Linking, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Card, ScreenHeader, Text } from '../../ui';
import { color, font, space, touch } from '../../theme/tokens';
import type { Block, LegalDoc } from './content';

/** A long-form legal page (Privacy Policy, Terms of Service). */
export function LegalScreen({ doc, testID, privacyLink }: { doc: LegalDoc; testID: string; privacyLink?: boolean }) {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  return (
    <View testID={testID} style={styles.page}>
      <ScreenHeader title={doc.title} back />
      <ScrollView contentContainerStyle={{ paddingHorizontal: space.gutter, paddingBottom: insets.bottom + 32, gap: space.section }}>
        <Text variant="caption" muted>Last updated {doc.updated}</Text>
        {doc.sections.map(s => (
          <Card key={s.title} style={[{ gap: 10 }, s.highlight && { backgroundColor: color.limeTint }]}>
            <Text variant="body" accessibilityRole="header" style={styles.h2}>{s.title}</Text>
            {s.blocks.map((b, i) => <BlockView key={i} block={b} />)}
          </Card>
        ))}
        {privacyLink ? (
          <Pressable accessibilityRole="link" style={styles.link} onPress={() => router.push('/privacy-policy')}>
            <Text variant="body" tone={color.forest} style={styles.under}>Read the Privacy Policy</Text>
          </Pressable>
        ) : null}
      </ScrollView>
    </View>
  );
}

function BlockView({ block: b }: { block: Block }) {
  if ('h' in b) return <Text variant="body" accessibilityRole="header">{b.h}</Text>;
  if ('list' in b) return (
    <View style={{ gap: 6 }}>
      {b.list.map((item, i) => (
        <View key={i} style={styles.item}>
          <Text style={[styles.copy, { color: color.forest }]}>•</Text>
          <Text style={[styles.copy, { flex: 1 }]}>
            {typeof item === 'string' ? item : <><Text style={styles.strong}>{item.strong}</Text>{item.text}</>}
          </Text>
        </View>
      ))}
    </View>
  );
  if ('email' in b) return (
    <View>
      <Text style={styles.copy}>{b.lead}</Text>
      <Pressable accessibilityRole="link" accessibilityLabel={`Email ${b.email}`} style={styles.link}
        onPress={() => Linking.openURL(`mailto:${b.email}`).catch(() => {})}>
        <Text variant="body" tone={color.forest} style={styles.under} selectable>{b.email}</Text>
      </Pressable>
    </View>
  );
  return <Text style={styles.copy}>{b.strongLead ? <Text style={styles.strong}>{b.strongLead} </Text> : null}{b.p}</Text>;
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: color.ground },
  h2: { fontFamily: font.extrabold, fontSize: 18 },
  item: { flexDirection: 'row', gap: 8 },
  copy: { fontFamily: font.regular, fontSize: 15, lineHeight: 23, color: color.mutedText },
  strong: { fontFamily: font.semibold, color: color.ink },
  link: { minHeight: touch.min, justifyContent: 'center' },
  under: { textDecorationLine: 'underline' },
});
