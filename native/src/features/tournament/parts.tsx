import { Pressable, TextInput, View, StyleSheet, type TextInputProps } from 'react-native';
import { Chip, Text } from '../../ui';
import { color, font, radius, space, touch } from '../../theme/tokens';
import type { MyRound } from '../../data/tournament';

export function Field({ label, style, ...input }: TextInputProps & { label: string }) {
  return (
    <View style={{ gap: space.row }}>
      <Text variant="body">{label}</Text>
      <TextInput accessibilityLabel={label} placeholderTextColor={color.mutedText} returnKeyType="done"
        style={[styles.input, style]} {...input} />
    </View>
  );
}

export function ChipRow<T extends string | number>({ options, value, onChange }: { options: { id: T; label: string }[]; value: T; onChange: (id: T) => void }) {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.row }}>
      {options.map(o => <Chip key={o.id} label={o.label} active={o.id === value} onPress={() => onChange(o.id)} />)}
    </View>
  );
}

export function RoundPicker({ rounds, selected, onSelect }: { rounds: MyRound[] | null; selected: string | null; onSelect: (id: string) => void }) {
  if (rounds === null) return <Text variant="caption" muted>Loading your rounds…</Text>;
  if (!rounds.length) return <Text variant="caption" muted>Set up your group's round first, then add it here.</Text>;
  return (
    <View style={{ gap: space.row }} accessibilityRole="radiogroup" accessibilityLabel="Your round">
      {rounds.map((r, i) => {
        const on = r.id === selected;
        const date = r.created_at ? new Date(r.created_at).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }) : '';
        return (
          <Pressable key={r.id} testID={`tournament-round-${i}`} accessibilityRole="radio" accessibilityState={{ checked: on }}
            accessibilityLabel={`${r.course_name} ${date}`} onPress={() => onSelect(r.id)}
            style={[styles.round, on && { borderColor: color.forest, backgroundColor: color.limeTint }]}>
            <Text variant="body">{r.course_name}</Text>
            {date ? <Text variant="caption" muted>{date}</Text> : null}
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  input: {
    minHeight: 48, borderRadius: radius.button, borderWidth: 1, borderColor: color.hairline,
    backgroundColor: color.surface, paddingHorizontal: 14, fontSize: 16, fontFamily: font.semibold, color: color.ink,
  },
  round: {
    minHeight: touch.min + 12, borderRadius: radius.button, borderWidth: 1, borderColor: color.hairline,
    backgroundColor: color.surface, paddingHorizontal: 14, paddingVertical: 10, justifyContent: 'center',
  },
});
