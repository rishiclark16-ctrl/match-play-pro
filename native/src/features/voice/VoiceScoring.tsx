/**
 * Voice scoring on the scorecard: record → speech-to-text → shared parser →
 * confirm sheet → setScore per player. Scorekeepers only (caller decides).
 */
import { useState } from 'react';
import { View } from 'react-native';
import { Text } from '../../ui';
import { color } from '../../theme/tokens';
import { useSpeech } from '../../services/speech';
import { MicButton } from './MicButton';
import { VoiceConfirmSheet } from './VoiceConfirmSheet';
import { proposeScores, scoreWrites, type VoicePlayer, type VoiceProposal } from './voiceModel';

export function VoiceScoring({ players, hole, par, setScore }: {
  players: VoicePlayer[]; hole: number; par: number;
  setScore: (playerId: string, hole: number, strokes: number | null) => void;
}) {
  const speech = useSpeech(players.map(p => p.name));
  const [proposal, setProposal] = useState<VoiceProposal | null>(null);

  const toggle = async () => {
    if (speech.phase === 'recording') {
      const t = await speech.stop();
      if (t) setProposal(proposeScores(t, players, hole, par));
    } else if (speech.phase === 'idle') {
      await speech.start();
    }
  };

  return (
    <View style={{ alignItems: 'flex-start', gap: 6, marginTop: 12 }}>
      <MicButton testID="voice-score-mic" wide phase={speech.phase} label="Say the scores" onPress={() => void toggle()} />
      {speech.error ? <Text variant="caption" tone={color.loss}>{speech.error}</Text> : null}
      <VoiceConfirmSheet proposal={proposal}
        onClose={() => setProposal(null)}
        onRetry={() => { setProposal(null); void speech.start(); }}
        onSave={() => { if (proposal) for (const [id, h, s] of scoreWrites(proposal)) setScore(id, h, s); setProposal(null); }} />
    </View>
  );
}
