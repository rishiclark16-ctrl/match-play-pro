import { useEffect, useRef, useState } from 'react';
import { Keyboard, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, TextInput, View, type TextInputProps } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../../data';
import { Button, LoadingState, Text } from '../../ui';
import { color, font, radius, space, touch } from '../../theme/tokens';
import { loadOnboardingProfile, saveProfile } from './data';
import { HomeCoursePicker } from './HomeCoursePicker';
import { finishUpdate, handicapError, nameError, STEPS, TEE_OPTIONS, type Answers, type Step } from './model';
import { PhotoStep } from './PhotoStep';
import { seen } from './seen';
import { needsOnboarding } from './seenStore';

const TITLES: Record<Step, [string, string]> = {
  name: ["What's your name?", 'This is how friends find and recognize you. A first name is fine.'],
  photo: ['Add a profile photo', 'Your group sees this during rounds. You can always add one later.'],
  phone: ["What's your number?", "Friends can find you by phone number. This won't be shared publicly."],
  handicap: ["What's your handicap?", 'Used to calculate strokes per hole during rounds. You can update it anytime.'],
  tees: ['Which tees do you play?', 'Your default tee box. This is just a preference — you can change it per round.'],
  course: ['Where do you play?', 'Your home course. Shown on your profile and pre-filled when starting a round.'],
};
const TEE_COLORS: Record<string, string> = { Black: '#1A1A1A', Blue: '#2563EB', White: '#FFFFFF', Gold: '#EAB308', Red: '#EF4444' };

/** The first-run questions (port of web Onboarding). Only the name is required; shown once ever. */
export function OnboardingScreen() {
  const { userId } = useAuth();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const keyboardOpen = useKeyboardOpen();
  const [ready, setReady] = useState(false);
  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState<Answers>({ name: '', phone: '', handicap: '', tee: '', course: null });
  const [avatar, setAvatar] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const checked = useRef(false);

  // Pre-fill from the profile. Anyone who has already finished goes home.
  useEffect(() => {
    if (!userId || checked.current) return;
    checked.current = true;
    (async () => {
      const profile = await loadOnboardingProfile(userId);
      if (profile) {
        if (!needsOnboarding(profile, await seen.hasOnboardedOnDevice(userId))) { router.replace('/'); return; }
        setAnswers(a => ({
          name: a.name || (profile.full_name ?? ''),
          phone: profile.phone ?? '',
          handicap: profile.handicap == null ? '' : String(profile.handicap),
          tee: profile.tee_preference ?? '',
          course: profile.home_course_id && profile.home_course_name ? { id: profile.home_course_id, name: profile.home_course_name } : null,
        }));
        setAvatar(profile.avatar_url);
      }
      setReady(true);
    })().catch(() => setReady(true));
  }, [userId, router]);

  if (!userId || !ready) return <LoadingState />;

  const step = STEPS[index];
  const last = index === STEPS.length - 1;
  const set = (p: Partial<Answers>) => { setError(null); setAnswers(a => ({ ...a, ...p })); };
  const go = (i: number) => { setError(null); Keyboard.dismiss(); setIndex(i); };

  const finish = async (a: Answers) => {
    setSaving(true); setError(null);
    const ok = await saveProfile(userId, finishUpdate(a));
    if (!ok) { setSaving(false); setError('Failed to save profile. Please try again.'); return; }
    await seen.markOnboardedOnDevice(userId);
    router.replace({ pathname: '/', params: { tour: '1' } });
  };

  const next = () => {
    if (saving) return;
    if (step === 'name') {
      const e = nameError(answers.name);
      if (e) { setError(e); return; }
      // Once the name is in, onboarding counts as done: closing the app on a later step never brings it back.
      saveProfile(userId, finishUpdate({ ...answers, phone: '', handicap: '', tee: '', course: null }))
        .then(ok => { if (ok) return seen.markOnboardedOnDevice(userId); });
    }
    if (step === 'handicap') {
      const e = handicapError(answers.handicap);
      if (e) { setError(e); return; }
    }
    if (last) finish(answers); else go(index + 1);
  };
  /** Skipping throws away what was typed on this step. */
  const skip = () => {
    const cleared: Answers = {
      ...answers,
      ...(step === 'phone' ? { phone: '' } : step === 'handicap' ? { handicap: '' } : step === 'tees' ? { tee: '' } : step === 'course' ? { course: null } : {}),
    };
    setAnswers(cleared);
    if (last) finish(cleared); else go(index + 1);
  };

  const [title, body] = TITLES[step];
  return (
    <KeyboardAvoidingView testID="onboarding-screen" style={styles.page} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={[styles.header, { paddingTop: Math.max(insets.top, 20) + 4 }]}>
        <View style={styles.progress} accessibilityLabel={`Step ${index + 1} of ${STEPS.length}`} accessible>
          {STEPS.map((s, i) => <View key={s} style={[styles.segment, i <= index && { backgroundColor: color.forest }]} />)}
        </View>
        {step !== 'name' ? (
          <Pressable testID="onboarding-skip" accessibilityRole="button" style={styles.skip} onPress={skip} disabled={saving}>
            <Text variant="body" muted>{last ? 'Finish' : 'Skip'}</Text>
          </Pressable>
        ) : null}
      </View>

      <ScrollView key={step} style={{ flex: 1 }} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.body}>
        <View style={{ gap: 8, marginBottom: 12 }}>
          <Text variant="label" tone={color.forest}>Step {index + 1} of {STEPS.length}</Text>
          <Text variant="title" accessibilityRole="header">{title}</Text>
          <Text variant="body" muted>{body}</Text>
        </View>
        {step === 'name' ? (
          <Input testID="onboarding-name" label="Your name" placeholder="Your name" value={answers.name} onChangeText={name => set({ name })}
            autoFocus autoCapitalize="words" textContentType="name" autoComplete="name" maxLength={50} returnKeyType="next" onSubmitEditing={next} />
        ) : null}
        {step === 'photo' ? <PhotoStep userId={userId} preview={avatar} onPicked={setAvatar} /> : null}
        {step === 'phone' ? (
          <Input testID="onboarding-phone" label="Phone number" placeholder="(555) 123-4567" value={answers.phone} onChangeText={phone => set({ phone })}
            autoFocus keyboardType="phone-pad" textContentType="telephoneNumber" autoComplete="tel" />
        ) : null}
        {step === 'handicap' ? (
          <Input testID="onboarding-handicap" label="Handicap index" placeholder="0.0" value={answers.handicap} onChangeText={handicap => set({ handicap })}
            autoFocus keyboardType="numbers-and-punctuation" returnKeyType="next" onSubmitEditing={next} hint="Range: -5 to 54" />
        ) : null}
        {step === 'tees' ? (
          <View style={{ gap: 8 }} accessibilityRole="radiogroup">
            {TEE_OPTIONS.map(label => {
              const on = answers.tee === label;
              return (
                <Pressable key={label} testID={`onboarding-tee-${label.toLowerCase()}`} accessibilityRole="radio" accessibilityState={{ checked: on }}
                  accessibilityLabel={label} style={[styles.tee, on && { backgroundColor: color.forest, borderColor: color.forest }]} onPress={() => set({ tee: label })}>
                  <View style={[styles.dot, { backgroundColor: TEE_COLORS[label] }]} />
                  <Text variant="body" tone={on ? color.onForest : color.ink} style={{ flex: 1 }}>{label}</Text>
                  {on ? <Text variant="body" tone={color.lime}>✓</Text> : null}
                </Pressable>
              );
            })}
          </View>
        ) : null}
        {step === 'course' ? <HomeCoursePicker value={answers.course} onChange={course => set({ course })} /> : null}
        {error ? <Text testID="onboarding-error" variant="body" tone={color.loss} accessibilityLiveRegion="polite">{error}</Text> : null}
      </ScrollView>

      {/* Inside the KeyboardAvoidingView, so Next sits just above the keyboard. */}
      <View style={[styles.footer, { paddingBottom: keyboardOpen ? 12 : Math.max(insets.bottom, 12) }]}>
        {index > 0 ? (
          <Pressable testID="onboarding-back" accessibilityRole="button" accessibilityLabel="Back" style={styles.back} onPress={() => go(index - 1)} disabled={saving}>
            <Text style={{ fontSize: 26, lineHeight: 30 }}>‹</Text>
          </Pressable>
        ) : null}
        <Button testID="onboarding-next" label={last ? 'Start Playing!' : 'Next'} onPress={next} loading={saving}
          disabled={step === 'name' && !answers.name.trim()} style={{ flex: 1 }} />
      </View>
    </KeyboardAvoidingView>
  );
}

function Input({ label, hint, ...rest }: TextInputProps & { label: string; hint?: string }) {
  return (
    <View style={{ gap: 6 }}>
      <TextInput accessibilityLabel={label} placeholderTextColor={color.dash} style={styles.input} {...rest} />
      {hint ? <Text variant="caption" muted>{hint}</Text> : null}
    </View>
  );
}

function useKeyboardOpen() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const show = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow', () => setOpen(true));
    const hide = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide', () => setOpen(false));
    return () => { show.remove(); hide.remove(); };
  }, []);
  return open;
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: color.ground },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: space.gutter, paddingBottom: 8, gap: 16 },
  progress: { flex: 1, flexDirection: 'row', gap: 6, maxWidth: 220, minHeight: touch.min, alignItems: 'center' },
  segment: { flex: 1, height: 6, borderRadius: 3, backgroundColor: color.hairline },
  skip: { minHeight: touch.min, minWidth: touch.min, alignItems: 'flex-end', justifyContent: 'center' },
  body: { paddingHorizontal: space.gutter, paddingTop: 8, paddingBottom: 16, gap: 12 },
  input: { minHeight: 64, borderRadius: radius.card, borderWidth: 1, borderColor: color.hairline, backgroundColor: color.surface, paddingHorizontal: 20, fontFamily: font.extrabold, fontSize: 24, color: color.ink },
  tee: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, paddingHorizontal: 16, borderRadius: radius.card, borderWidth: 1, borderColor: color.hairline, backgroundColor: color.surface },
  dot: { width: 20, height: 20, borderRadius: 10, borderWidth: 1, borderColor: color.dash },
  footer: { flexDirection: 'row', gap: 8, paddingHorizontal: space.gutter, paddingTop: 12 },
  back: { width: touch.cta, height: touch.cta, borderRadius: radius.cta, backgroundColor: color.muted, alignItems: 'center', justifyContent: 'center' },
});
