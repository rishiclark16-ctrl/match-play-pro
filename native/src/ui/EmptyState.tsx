import { View } from 'react-native';
import { Text } from './Text';
import { Button } from './Button';

export function EmptyState({ title, body, actionLabel, onAction }: { title: string; body?: string; actionLabel?: string; onAction?: () => void }) {
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32, gap: 8 }}>
      <Text variant="title" accessibilityRole="header" style={{ textAlign: 'center' }}>{title}</Text>
      {body ? <Text variant="body" muted style={{ textAlign: 'center', fontFamily: 'Sora_400Regular' }}>{body}</Text> : null}
      {actionLabel && onAction ? <Button label={actionLabel} variant="forest" onPress={onAction} style={{ marginTop: 12, alignSelf: 'stretch' }} /> : null}
    </View>
  );
}
