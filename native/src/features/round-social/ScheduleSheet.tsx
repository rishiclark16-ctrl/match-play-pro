/** Pick a course, a tee time and friends. Mounted only while open, so it starts clean. */
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { supabase } from '../../supabase';
import { Button, Chip, Text } from '../../ui';
import { color, radius, touch } from '../../theme/tokens';
import type { CourseCandidate } from '@/lib/roundPlan/courseMatch';
import type { CourseDetails } from '@/lib/roundPlan/buildDraft';
import { getCourseDetailsApi, searchCoursesApi } from '../play/courseApi';
import { Field, FormSheet } from '../social/parts';
import { HOURS, MINUTES, hourLabel, scheduleRound, teeAt, teeDays, type Invitee } from './schedule';

const courseName = (c: CourseCandidate) => c.course_name || c.club_name || 'Course';

export function ScheduleSheet({ me, friends, onClose, onScheduled }: {
  me: string; friends: Invitee[]; onClose: () => void; onScheduled: () => void;
}) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<CourseCandidate[] | null>(null);
  const [course, setCourse] = useState<CourseCandidate | null>(null);
  const [details, setDetails] = useState<CourseDetails | null>(null);
  const [days] = useState(() => teeDays());
  const [day, setDay] = useState(1); // tomorrow
  const [hour, setHour] = useState(8);
  const [minute, setMinute] = useState(0);
  const [invited, setInvited] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (course || query.trim().length < 3) { setResults(null); return; }
    let cancelled = false;
    const t = setTimeout(() => {
      searchCoursesApi(query).then(
        (r) => { if (!cancelled) setResults(r); },
        () => { if (!cancelled) setError("Couldn't search courses. Check your signal."); },
      );
    }, 300);
    return () => { cancelled = true; clearTimeout(t); };
  }, [query, course]);

  const pick = (c: CourseCandidate) => {
    setCourse(c); setResults(null); setError(null);
    getCourseDetailsApi(c.id).then(setDetails, () => {}); // without a card: 18 par 4s
  };

  const submit = async () => {
    if (!course) return;
    setBusy(true); setError(null);
    const { data } = await supabase.from('profiles').select('full_name, handicap').eq('id', me).maybeSingle();
    const profile = data as { full_name: string | null; handicap: number | null } | null;
    const r = await scheduleRound(supabase, {
      courseName: courseName(course), courseId: course.id, details, teeTime: teeAt(days[day], hour, minute),
      me: { id: me, name: profile?.full_name || 'You', handicap: profile?.handicap ?? null },
      friends: friends.filter((f) => invited.includes(f.id)),
    });
    setBusy(false);
    if (r.success) { onScheduled(); onClose(); } else setError(r.error ?? null);
  };

  return (
    <FormSheet visible onClose={onClose} title="Schedule a round">
      <Text variant="label">Course</Text>
      {course ? (
        <View style={styles.picked}>
          <Text style={{ flex: 1 }} numberOfLines={2}>{courseName(course)}</Text>
          <Pressable accessibilityRole="button" accessibilityLabel="Change course" onPress={() => { setCourse(null); setDetails(null); }} style={styles.tap}>
            <Text allowFontScaling={false} style={{ color: color.mutedText, fontSize: 18 }}>✕</Text>
          </Pressable>
        </View>
      ) : (
        <Field testID="schedule-course" label="Search golf courses" placeholder="Search golf courses" value={query} onChangeText={setQuery} />
      )}
      {results?.slice(0, 5).map((c, i) => (
        <Pressable key={c.id} testID={`schedule-result-${i}`} accessibilityRole="button" accessibilityLabel={courseName(c)} onPress={() => pick(c)} style={styles.row}>
          <Text numberOfLines={1} style={{ flex: 1 }}>{courseName(c)}</Text>
        </Pressable>
      ))}
      {results && !results.length ? <Text variant="caption" muted>No courses found</Text> : null}

      <Text variant="label">Tee time</Text>
      <Row>{days.map((d, i) => <Chip key={i} active={day === i} onPress={() => setDay(i)}
        label={d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })} />)}</Row>
      <Row>{HOURS.map((h) => <Chip key={h} label={hourLabel(h)} active={hour === h} onPress={() => setHour(h)} />)}</Row>
      <Row>{MINUTES.map((m) => <Chip key={m} label={`:${String(m).padStart(2, '0')}`} active={minute === m} onPress={() => setMinute(m)} />)}</Row>

      <Text variant="label">Invite friends</Text>
      {friends.length ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {friends.map((f) => (
            <Chip key={f.id} label={f.name} active={invited.includes(f.id)}
              onPress={() => setInvited((x) => (x.includes(f.id) ? x.filter((i) => i !== f.id) : [...x, f.id]))} />
          ))}
        </View>
      ) : <Text variant="caption" muted>Add friends first to invite them.</Text>}

      {error ? <Text accessibilityRole="alert" tone={color.loss}>{error}</Text> : null}
      <Button testID="schedule-submit" label="Schedule round" disabled={!course} loading={busy} onPress={submit} />
    </FormSheet>
  );
}

function Row({ children }: { children: React.ReactNode }) {
  return <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 8 }}>{children}</ScrollView>;
}

const styles = StyleSheet.create({
  picked: { flexDirection: 'row', alignItems: 'center', minHeight: 48, borderRadius: radius.button, borderWidth: 1, borderColor: color.forest, backgroundColor: color.surface, paddingLeft: 14 },
  tap: { width: touch.min, height: touch.min, alignItems: 'center', justifyContent: 'center' },
  row: { minHeight: touch.min, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, borderRadius: radius.button, backgroundColor: color.muted },
});
