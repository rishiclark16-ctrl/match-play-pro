import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, TextInput, View } from 'react-native';
import type { CourseCandidate } from '@/lib/roundPlan/courseMatch';
import { Card, Text } from '../../ui';
import { color, font, radius, touch } from '../../theme/tokens';
import { searchCoursesApi } from '../play/courseApi';
import { courseLabel } from './model';

/** Search golf-course-lookup and pick a home course. */
export function HomeCoursePicker({ value, onChange }: {
  value: { id: string; name: string } | null;
  onChange: (v: { id: string; name: string } | null) => void;
}) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<CourseCandidate[] | null>(null);
  const [state, setState] = useState<'idle' | 'searching' | 'error'>('idle');

  useEffect(() => {
    const q = query.trim();
    if (q.length < 3) { setResults(null); setState('idle'); return; }
    let live = true;
    const t = setTimeout(() => {
      setState('searching');
      searchCoursesApi(q)
        .then(r => { if (live) { setResults(r.slice(0, 6)); setState('idle'); } })
        .catch(() => { if (live) { setResults(null); setState('error'); } });
    }, 300);
    return () => { live = false; clearTimeout(t); };
  }, [query]);

  if (value) {
    return (
      <Card style={styles.row}>
        <Text variant="body" style={{ flex: 1 }} testID="onboarding-course-selected">{value.name}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Clear home course" style={styles.clear} onPress={() => onChange(null)}>
          <Text variant="label" tone={color.forest}>Clear</Text>
        </Pressable>
      </Card>
    );
  }
  return (
    <View style={{ gap: 8 }}>
      <TextInput testID="onboarding-course-input" accessibilityLabel="Search home course" placeholder="Course name" placeholderTextColor={color.mutedText}
        value={query} onChangeText={setQuery} autoCorrect={false} returnKeyType="search" style={styles.input} />
      {state === 'searching' ? <ActivityIndicator color={color.forest} /> : null}
      {state === 'error' ? <Text variant="caption" tone={color.loss}>Course search isn't answering. You can skip this and add it later.</Text> : null}
      {results && !results.length && state === 'idle' ? <Text variant="caption" muted>No courses found.</Text> : null}
      {results?.map((c, i) => (
        <Pressable key={String(c.id)} testID={`onboarding-course-${i}`} accessibilityRole="button" style={styles.result}
          onPress={() => { onChange({ id: String(c.id), name: courseLabel(c) }); setQuery(''); }}>
          <Text variant="body">{courseLabel(c)}</Text>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  clear: { minWidth: touch.min, minHeight: touch.min, alignItems: 'center', justifyContent: 'center' },
  input: { minHeight: touch.min + 12, borderWidth: 1, borderColor: color.hairline, borderRadius: radius.button, paddingHorizontal: 16, backgroundColor: color.surface, fontFamily: font.semibold, fontSize: 18, color: color.ink },
  result: { minHeight: touch.min + 4, justifyContent: 'center', borderRadius: radius.button, borderWidth: 1, borderColor: color.hairline, backgroundColor: color.surface, paddingHorizontal: 16, paddingVertical: 8 },
});
