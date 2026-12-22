/** Friends tab extra: finding friends in contacts. (Scan and my code are in features/qr.) */
import { useState } from 'react';
import { View } from 'react-native';
import { Button } from '../../ui';
import { ContactsSheet } from './ContactsSheet';

export function FriendTools({ userId, gate, onAdded }: { userId: string; gate: () => boolean; onAdded: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <View>
      <Button testID="friends-contacts" label="From contacts" variant="muted" onPress={() => setOpen(true)} />
      {open && <ContactsSheet userId={userId} gate={gate} onClose={() => setOpen(false)} onAdded={onAdded} />}
    </View>
  );
}
