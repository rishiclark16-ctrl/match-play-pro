import { useState } from 'react';
import { useRouter } from 'expo-router';
import { KeyboardAvoidingView, Linking, Platform, Pressable, ScrollView, Share, StyleSheet, TextInput, View, type TextInputProps } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../../data';
import { supabase } from '../../supabase';
import { Button, Card, Chip, EmptyState, LoadingState, Text } from '../../ui';
import { color, font, radius, space, touch } from '../../theme/tokens';
import { NotificationSettings, unregisterDeviceToken } from '../push';
import { usePaywall, useSubscription } from '../subscription';
import { managementUrl, presentCodeRedemptionSheet, restorePurchases } from '../../services/purchases';
import { PURCHASE_PENDING_MESSAGE } from '../subscription/model';
import { useProfileForm } from './useProfileForm';
import { DeleteAccountDialog } from './DeleteAccountDialog';
import { AvatarPicker } from './AvatarPicker';
import { HomeCourseField } from './HomeCourseField';
import { TeePicker } from './TeePicker';

export function ProfileScreen() {
  const insets = useSafeAreaInsets();
  const { userId, signOut } = useAuth();
  const p = useProfileForm(userId);

  let body: React.ReactNode;
  if (p.loadError) body = <EmptyState title="Couldn't load your profile" body="Check your connection." actionLabel="Try again" onAction={p.reload} />;
  else if (!p.form || !userId) body = <LoadingState />;
  else body = (
    <>
      <AvatarPicker userId={userId} name={p.form.name} url={p.saved?.avatar_url ?? null} onSaved={p.setAvatar} />
      <Text variant="label">Your details</Text>
      <Card style={{ gap: 12 }}>
        <Field testID="profile-name" label="Name" value={p.form.name} error={p.errors.name}
          onChangeText={name => p.update({ name })} autoCapitalize="words" textContentType="name" maxLength={60} />
        <Field testID="profile-handicap" label="Handicap index" value={p.form.handicap} error={p.errors.handicap}
          onChangeText={handicap => p.update({ handicap })} keyboardType="numbers-and-punctuation" placeholder="e.g. 12.4" />
        <Field testID="profile-phone" label="Phone (so friends can find you)" value={p.form.phone} error={p.errors.phone}
          onChangeText={phone => p.update({ phone })} keyboardType="phone-pad" textContentType="telephoneNumber" />
        <Field testID="profile-email" label="Email (so friends can find you)" value={p.form.email} error={p.errors.email}
          onChangeText={email => p.update({ email })} keyboardType="email-address" textContentType="emailAddress"
          autoCapitalize="none" autoCorrect={false} placeholder="you@email.com" />
        <HomeCourseField name={p.form.homeCourseName} hasCourse={!!(p.form.homeCourseId || p.form.homeCourseName)}
          onSelect={(homeCourseId, homeCourseName) => p.update({ homeCourseId, homeCourseName })}
          onClear={() => p.update({ homeCourseId: null, homeCourseName: null })} />
        <View style={{ gap: 6 }}>
          <Text variant="label">Preferred tees</Text>
          <TeePicker value={p.form.teePreference} onChange={teePreference => p.update({ teePreference })} />
        </View>
        <Text variant="caption" muted testID="profile-save-status">
          {p.status === 'saving' ? 'Saving…' : p.status === 'saved' ? 'Saved' : p.status === 'error' ? "Couldn't save. Check your connection." : 'Changes save automatically'}
        </Text>
      </Card>
      <FriendCode code={p.saved?.friend_code ?? null} />
      <PlanCard />
      <NotificationSettings userId={userId} />
      <Account signOut={signOut} />
    </>
  );

  return (
    <KeyboardAvoidingView testID="profile-screen" behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: color.ground }}>
      <ScrollView keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive" automaticallyAdjustKeyboardInsets
        contentContainerStyle={{ padding: space.gutter, paddingTop: Math.max(insets.top, 20) + 8, gap: space.row, paddingBottom: 48 }}>
        <Text variant="title" accessibilityRole="header">Profile</Text>
        {body}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function Field({ label, error, testID, ...rest }: TextInputProps & { label: string; error?: string; testID: string }) {
  return (
    <View style={{ gap: 4 }}>
      <Text variant="label">{label}</Text>
      <TextInput testID={testID} accessibilityLabel={label} placeholderTextColor={color.dash} returnKeyType="done"
        style={[styles.input, error ? { borderColor: color.loss } : null]} {...rest} />
      {error ? <Text variant="caption" tone={color.loss}>{error}</Text> : null}
    </View>
  );
}

function FriendCode({ code }: { code: string | null }) {
  if (!code) return null;
  return (
    <Card style={styles.row}>
      <View style={{ flex: 1 }}>
        <Text variant="label">Friend code</Text>
        <Text variant="score" testID="profile-friend-code" selectable>{code}</Text>
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel="Share friend code" style={styles.link}
        onPress={() => { Share.share({ message: `Add me on MATCH Golf. My friend code is ${code}.` }).catch(() => {}); }}>
        <Text variant="label" tone={color.forest}>Share</Text>
      </Pressable>
    </Card>
  );
}

function PlanCard() {
  const { isPro, loading, refresh } = useSubscription();
  const paywall = usePaywall();
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const restore = async () => {
    setBusy(true); setMsg(null);
    const r = await restorePurchases();
    await refresh().catch(() => {});
    setBusy(false);
    setMsg(r.pending ? PURCHASE_PENDING_MESSAGE : r.success ? 'Purchases restored.' : r.error ?? 'Nothing to restore.');
  };
  const manage = async () => {
    const url = await managementUrl();
    await Linking.openURL(url ?? 'https://apps.apple.com/account/subscriptions').catch(() => setMsg("Couldn't open subscriptions."));
  };
  return (
    <View testID="plan-card" style={{ gap: 8, marginTop: 8 }}>
      <Text variant="label">Plan</Text>
      <Card style={{ gap: 10 }}>
        <View style={styles.row}>
          <Text variant="body" style={{ flex: 1 }}>{loading ? 'Checking…' : isPro ? 'MATCH Pro' : 'Free'}</Text>
          {isPro ? <Chip label="Pro" /> : null}
        </View>
        {isPro
          ? <Button label="Manage subscription" variant="muted" onPress={manage} />
          : <Button label="Upgrade" variant="forest" onPress={() => paywall.open('profile')} />}
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Button label="Restore purchases" variant="muted" onPress={restore} loading={busy} style={{ flex: 1 }} />
          <Button label="Redeem code" variant="muted" onPress={() => { presentCodeRedemptionSheet().then(ok => { if (!ok) setMsg("Couldn't open code redemption."); }); }} style={{ flex: 1 }} />
        </View>
        {msg ? <Text variant="caption" muted>{msg}</Text> : null}
      </Card>
    </View>
  );
}

function Account({ signOut }: { signOut: () => Promise<void> }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const doSignOut = async () => { await unregisterDeviceToken(); await signOut(); };
  const doDelete = async () => {
    setDeleting(true); setError(null);
    const { error: e } = await supabase.functions.invoke('delete-account');
    if (e) { setDeleting(false); setError("Couldn't delete your account. Check your connection and try again."); return; }
    // device_tokens rows cascade from profiles; clear the local token too.
    await unregisterDeviceToken().catch(() => {});
    await signOut();
  };
  return (
    <View style={{ gap: 8, marginTop: 8 }}>
      <MyGamesRow />
      <Text variant="label">Account</Text>
      <Card style={{ gap: 0 }}>
        {LEGAL_LINKS.map(([label, path, id]) => (
          <Pressable key={path} testID={id} accessibilityRole="link" accessibilityLabel={label} style={styles.linkRow}
            onPress={() => router.push(path as never)}>
            <Text variant="body" style={{ flex: 1 }}>{label}</Text><Text variant="body" muted>›</Text>
          </Pressable>
        ))}
      </Card>
      <Button label="Sign out" variant="muted" onPress={doSignOut} />
      <Pressable testID="delete-account" accessibilityRole="button" accessibilityLabel="Delete account" style={[styles.linkRow, { justifyContent: 'center' }]}
        onPress={() => setOpen(true)}>
        <Text variant="body" tone={color.loss}>Delete account</Text>
      </Pressable>
      <DeleteAccountDialog visible={open} deleting={deleting} error={error} onCancel={() => { setOpen(false); setError(null); }} onDelete={doDelete} />
    </View>
  );
}

const LEGAL_LINKS = [
  ['Help and support', '/support', 'link-support'],
  ['Privacy policy', '/privacy-policy', 'link-privacy'],
  ['Terms of service', '/terms-of-service', 'link-terms'],
] as const;

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  link: { minHeight: touch.min, minWidth: touch.min, justifyContent: 'center', alignItems: 'flex-end' },
  linkRow: { flexDirection: 'row', alignItems: 'center', minHeight: touch.min },
  input: { minHeight: touch.min, borderWidth: 1, borderColor: color.hairline, borderRadius: radius.button, paddingHorizontal: 12, fontFamily: font.semibold, fontSize: 16, color: color.ink, backgroundColor: color.ground },
});

/** AI Game Builder: the user's saved formats. */
function MyGamesRow() {
  const router = useRouter();
  return (
    <Card style={{ gap: 0 }}>
      <Pressable testID="profile-my-games" accessibilityRole="button" accessibilityLabel="My games" style={styles.linkRow}
        onPress={() => router.push('/my-formats' as never)}>
        <Text variant="body" style={{ flex: 1 }}>My games</Text><Text variant="body" muted>›</Text>
      </Pressable>
    </Card>
  );
}
