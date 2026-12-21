import { useState } from 'react';
import { Modal, TextInput, View, StyleSheet, KeyboardAvoidingView, Platform } from 'react-native';
import { Button, Text } from '../../ui';
import { color, font, radius, touch } from '../../theme/tokens';
import { canDelete, DELETE_WORD } from './model';

interface Props { visible: boolean; deleting: boolean; error: string | null; onCancel: () => void; onDelete: () => void }

/** "Type DELETE to confirm" dialog, like web DeleteAccountDialog. Parent owns the delete call. */
export function DeleteAccountDialog({ visible, deleting, error, onCancel, onDelete }: Props) {
  const [typed, setTyped] = useState('');
  const close = () => { setTyped(''); onCancel(); };
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={close}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.backdrop}>
        <View style={styles.card} accessibilityViewIsModal testID="delete-account-dialog">
          <Text variant="title" accessibilityRole="header">Delete account?</Text>
          <Text variant="caption" tone={color.loss}>This cannot be undone</Text>
          <Text variant="body" muted style={{ fontSize: 14 }}>
            Permanently deletes your account, rounds, scores, friends, and all data. Active subscriptions must be cancelled separately through the App Store.
          </Text>
          <Text variant="label">Type {DELETE_WORD} to confirm</Text>
          <TextInput testID="delete-confirm-input" value={typed} onChangeText={setTyped} placeholder={DELETE_WORD}
            autoCapitalize="characters" autoCorrect={false} autoFocus accessibilityLabel={`Type ${DELETE_WORD} to confirm`}
            placeholderTextColor={color.dash} style={styles.input} />
          {error ? <Text variant="caption" tone={color.loss}>{error}</Text> : null}
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Button label="Cancel" variant="muted" onPress={close} disabled={deleting} style={{ flex: 1 }} />
            <Button label="Delete forever" variant="forest" onPress={onDelete} loading={deleting}
              disabled={!canDelete(typed)} style={{ flex: 1, backgroundColor: color.loss }} />
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(15,31,23,0.5)', justifyContent: 'center', padding: 16 },
  card: { backgroundColor: color.surface, borderRadius: radius.hero, padding: 24, gap: 12 },
  input: { minHeight: touch.min, borderWidth: 1, borderColor: color.hairline, borderRadius: radius.button, textAlign: 'center', fontFamily: font.bold, fontSize: 16, letterSpacing: 2, color: color.ink },
});
