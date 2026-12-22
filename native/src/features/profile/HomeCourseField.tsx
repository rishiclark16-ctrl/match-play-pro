/** Home course: shows the saved one, searches golf-course-lookup to set it (web HomeCourseSelector). */
import { useEffect, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { CourseCandidate } from '@/lib/roundPlan/courseMatch';
import { Card, ScreenHeader, Text } from '../../ui';
import { color, font, radius, space, touch } from '../../theme/tokens';
import { searchCoursesApi } from '../play/courseApi';
import { courseDisplayName } from './courseName';

interface Props {
  name: string | null;
  hasCourse: boolean;
  onSelect: (id: string, name: string) => void;
  onClear: () => void;
}

export function HomeCourseField({ name, hasCourse, onSelect, onClear }: Props) {
  const [open, setOpen] = useState(false);
  return (
    <View style={{ gap: 4 }}>
      <Text variant="label">Home course</Text>
      <View style={styles.row}>
        <Pressable testID="profile-home-course" accessibilityRole="button" accessibilityLabel={`Home course, ${name ?? 'none set'}. Change`}
          style={styles.current} onPress={() => setOpen(true)}>
          <Text variant="body" style={{ flex: 1 }} muted={!name}>{name ?? 'None set'}</Text>
          <Text variant="label" tone={color.forest}>{name ? 'Change' : 'Choose'}</Text>
        </Pressable>
        {hasCourse ? (
          <Pressable testID="profile-home-course-clear" accessibilityRole="button" accessibilityLabel="Clear home course" style={styles.clear} onPress={onClear}>
            <Text variant="label" tone={color.forest}>Clear</Text>
          </Pressable>
        ) : null}
      </View>
      {open ? <CourseSearch onClose={() => setOpen(false)} onPick={(id, n) => { setOpen(false); onSelect(id, n); }} /> : null}
    </View>
  );
}

function CourseSearch({ onClose, onPick }: { onClose: () => void; onPick: (id: string, name: string) => void }) {
  const insets = useSafeAreaInsets();
  const [query, setQuery] = useState('');
  const [state, setState] = useState<{ courses: CourseCandidate[]; busy: boolean; error: string | null; for: string }>(
    { courses: [], busy: false, error: null, for: '' });
  const q = query.trim();

  useEffect(() => {
    if (q.length < 3) { setState({ courses: [], busy: false, error: null, for: '' }); return; }
    let live = true;
    setState(s => ({ ...s, busy: true, error: null }));
    const t = setTimeout(() => {
      searchCoursesApi(q)
        .then(courses => { if (live) setState({ courses, busy: false, error: null, for: q }); })
        .catch(() => { if (live) setState({ courses: [], busy: false, error: "Couldn't search. Check your connection.", for: q }); });
    }, 300);
    return () => { live = false; clearTimeout(t); };
  }, [q]);

  return (
    <Modal visible animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: color.ground }}>
        <ScreenHeader title="Home course" right={
          <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={onClose} style={styles.clear}>
            <Text variant="label" tone={color.forest}>Close</Text>
          </Pressable>
        } />
        <View style={{ paddingHorizontal: space.gutter }}>
          <TextInput testID="profile-home-course-search" accessibilityLabel="Search golf courses" placeholder="Search golf courses"
            placeholderTextColor={color.mutedText} value={query} onChangeText={setQuery} autoFocus autoCorrect={false} returnKeyType="search" style={styles.input} />
        </View>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: space.gutter, gap: space.row, paddingBottom: Math.max(insets.bottom, 16) + 16 }}>
          {state.busy ? <ActivityIndicator color={color.forest} /> : null}
          {state.error ? <Text tone={color.loss}>{state.error}</Text> : null}
          {state.courses.map((c, i) => (
            <View key={c.id} testID={`profile-home-course-result-${i}`}>
              <Card onPress={() => onPick(String(c.id), courseDisplayName(c))} accessibilityLabel={`Choose ${courseDisplayName(c)}`}>
                <Text variant="body">{courseDisplayName(c)}</Text>
                {c.location?.city ? <Text variant="caption" muted>{[c.location.city, c.location.state].filter(Boolean).join(', ')}</Text> : null}
              </Card>
            </View>
          ))}
          {q.length < 3 ? <Text muted>Type at least 3 characters to search.</Text> : null}
          {!state.busy && !state.error && state.for === q && q.length >= 3 && !state.courses.length
            ? <Text muted>No courses found. Try a different search.</Text> : null}
        </ScrollView>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  current: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: touch.min },
  clear: { minHeight: touch.min, minWidth: touch.min, justifyContent: 'center', alignItems: 'flex-end' },
  input: { minHeight: 52, borderWidth: 1, borderColor: color.hairline, borderRadius: radius.button, paddingHorizontal: 12, fontFamily: font.semibold, fontSize: 16, color: color.ink, backgroundColor: color.surface },
});
