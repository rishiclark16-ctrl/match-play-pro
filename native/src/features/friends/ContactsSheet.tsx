/** Who in your contacts is on MATCH, and invites for the rest (web ContactSyncSheet). */
import { useState } from 'react';
import { Linking, Share } from 'react-native';
import * as Contacts from 'expo-contacts/legacy';
import { supabase } from '../../supabase';
import { Button, Text } from '../../ui';
import { color } from '../../theme/tokens';
import { buildInviteText } from '@/lib/inviteFriends';
import { sendRequest } from '../social/friends';
import { Action, Field, FormSheet, PersonRow, SectionLabel } from '../social/parts';
import { matchContacts, toContacts, type Matched } from './contacts';

const STATUS: Record<string, string> = { friends: 'Friends', pending_sent: 'Requested', pending_received: 'Asked you' };
const SHOWN = 30;

export function ContactsSheet({ userId, gate, onClose, onAdded }: {
  userId: string;
  /** True (and the paywall opens) when the account can't add more friends. */
  gate: () => boolean;
  onClose: () => void; onAdded: () => void;
}) {
  const [result, setResult] = useState<Matched | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [denied, setDenied] = useState(false);
  const [sent, setSent] = useState<string[]>([]);
  const [filter, setFilter] = useState('');

  const sync = async () => {
    setBusy(true); setError(null); setDenied(false);
    try {
      const permission = await Contacts.requestPermissionsAsync();
      if (!permission.granted) { setDenied(true); return; }
      const { data } = await Contacts.getContactsAsync({ fields: [Contacts.Fields.Name, Contacts.Fields.Emails, Contacts.Fields.PhoneNumbers] });
      setResult(await matchContacts(supabase, userId, toContacts(data)));
    } catch {
      setError("Couldn't check your contacts. Try again.");
    } finally {
      setBusy(false);
    }
  };
  const add = async (profileId: string) => {
    if (gate()) return;
    setBusy(true); setError(null);
    const r = await sendRequest(supabase, userId, profileId);
    setBusy(false);
    if (r.success) { setSent((s) => [...s, profileId]); onAdded(); } else setError(r.error ?? 'Failed to send request');
  };
  const invite = async () => {
    const { data } = await supabase.from('profiles').select('friend_code, full_name').eq('id', userId).maybeSingle();
    const me = data as { friend_code?: string | null; full_name?: string | null } | null;
    Share.share({ message: buildInviteText(me?.full_name, me?.friend_code) }).catch(() => {});
  };
  const rest = (result?.unmatched ?? []).filter((c) => c.name.toLowerCase().includes(filter.trim().toLowerCase()));

  return (
    <FormSheet visible onClose={onClose} title="Contacts">
      {!result && (
        <>
          <Text muted>MATCH checks your contacts' emails and phone numbers against our server to find friends already on the app. They aren't stored.</Text>
          {denied && (
            <>
              <Text tone={color.loss}>Contacts access is off. Turn it on in Settings.</Text>
              <Button label="Open Settings" variant="muted" onPress={() => { Linking.openSettings().catch(() => {}); }} />
            </>
          )}
          <Button testID="contacts-sync" label="Check my contacts" variant="forest" loading={busy} onPress={sync} />
        </>
      )}
      {error && <Text tone={color.loss} accessibilityLiveRegion="polite">{error}</Text>}
      {result && (
        <>
          <SectionLabel>{`On MATCH · ${result.matched.length}`}</SectionLabel>
          {result.matched.length === 0 && <Text muted>Nobody in your contacts yet.</Text>}
          {result.matched.map((m, n) => {
            const status = sent.includes(m.profileId) ? 'Requested' : STATUS[m.status];
            return (
              <PersonRow key={m.profileId} name={m.profileName ?? m.name} sub={m.name}
                right={status ? <Text variant="label">{status}</Text>
                  : <Action testID={`contact-add-${n}`} label="Add" accessibilityLabel={`Add ${m.name}`} disabled={busy} onPress={() => add(m.profileId)} />} />
            );
          })}
          {result.unmatched.length > 0 && (
            <>
              <SectionLabel>{`Invite · ${result.unmatched.length}`}</SectionLabel>
              <Field label="Search contacts" placeholder="Search contacts" value={filter} onChangeText={setFilter} />
              {rest.slice(0, SHOWN).map((c) => (
                <PersonRow key={c.id} name={c.name} right={<Action label="Invite" tone="muted" accessibilityLabel={`Invite ${c.name}`} onPress={invite} />} />
              ))}
              {rest.length > SHOWN && <Text variant="caption" muted>{`${rest.length - SHOWN} more. Search to find them.`}</Text>}
            </>
          )}
        </>
      )}
    </FormSheet>
  );
}
