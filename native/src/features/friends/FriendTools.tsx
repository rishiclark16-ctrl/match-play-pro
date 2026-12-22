/** Friends tab extras: my QR code and finding friends in contacts. */
import { useState } from 'react';
import { View } from 'react-native';
import { Button } from '../../ui';
import { ContactsSheet } from './ContactsSheet';
import { MyCodeSheet } from './MyCodeSheet';

export function FriendTools({ userId, gate, onAdded }: { userId: string; gate: () => boolean; onAdded: () => void }) {
  const [open, setOpen] = useState<'code' | 'contacts' | null>(null);
  return (
    <View style={{ flexDirection: 'row', gap: 8 }}>
      <Button testID="friends-contacts" label="From contacts" variant="muted" style={{ flex: 1 }} onPress={() => setOpen('contacts')} />
      <Button testID="friends-my-code" label="My QR code" variant="muted" style={{ flex: 1 }} onPress={() => setOpen('code')} />
      {open === 'code' && <MyCodeSheet userId={userId} onClose={() => setOpen(null)} />}
      {open === 'contacts' && <ContactsSheet userId={userId} gate={gate} onClose={() => setOpen(null)} onAdded={onAdded} />}
    </View>
  );
}
