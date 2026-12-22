import { View } from 'react-native';
import { Button, Sheet, Text } from '../../ui';
import { color, font, radius } from '../../theme/tokens';
import { confidenceCopy, toParLabel, type VoiceProposal } from './voiceModel';

/** Shows what was heard and the scores it means; nothing is saved until Save. */
export function VoiceConfirmSheet({ proposal, onSave, onRetry, onClose }: {
  proposal: VoiceProposal | null; onSave: () => void; onRetry: () => void; onClose: () => void;
}) {
  const p = proposal;
  const copy = p ? confidenceCopy(p.confidence) : null;
  const bg = copy?.tone === 'ok' ? color.limeTint : copy?.tone === 'check' ? color.muted : '#FDECEA';
  return (
    <Sheet visible={!!p} onClose={onClose} title={p ? `Hole ${p.hole} · ${copy!.title}` : ''}>
      {p ? (
        <View testID="voice-confirm" style={{ gap: 12 }}>
          <View style={{ backgroundColor: bg, borderRadius: radius.button, padding: 12 }}>
            <Text testID="voice-transcript">"{p.transcript}"</Text>
            {p.confidence !== 'high' && p.reason ? <Text variant="caption" muted>{p.reason}</Text> : null}
          </View>
          {p.lines.length ? p.lines.map(l => (
            <View key={l.playerId} testID={`voice-line-${l.playerId}`} style={{ flexDirection: 'row', alignItems: 'center', minHeight: 44 }}>
              <Text style={{ flex: 1, fontFamily: font.semibold, fontWeight: '600' }}>{l.name}</Text>
              <Text muted style={{ marginRight: 12 }}>{toParLabel(l.toPar)}</Text>
              <Text style={{ fontSize: 24, fontFamily: font.extrabold, fontWeight: '800' }}>{l.strokes}</Text>
            </View>
          )) : <Text muted>No scores heard. Say a name and a number, like "Sam 4, Jack 5".</Text>}
          {p.lines.length && p.missing.length ? <Text variant="caption" muted>No score for {p.missing.join(', ')}.</Text> : null}
          {p.lines.length ? <Button testID="voice-save" label={`Save ${p.lines.length} score${p.lines.length > 1 ? 's' : ''}`} onPress={onSave} /> : null}
          <Button testID="voice-retry" variant="muted" label="Say it again" onPress={onRetry} />
        </View>
      ) : null}
    </Sheet>
  );
}
